"""Gmail OAuth lifecycle, MCP mailbox sync, and inbox serialization."""
from __future__ import annotations

import hashlib
import re
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..errors import AppError
from ..gmail_crypto import decrypt_secret, encrypt_secret
from ..gmail_mcp import call_tool
from ..models import GmailConnection, GmailMessage, InboxNotification, User, utcnow

OAUTH_SCOPES = [
    "openid",
    "email",
    "https://www.googleapis.com/auth/gmail.readonly",
    "https://www.googleapis.com/auth/gmail.compose",
    "https://www.googleapis.com/auth/gmail.modify",
]

# Gmail applies this subject filter server-side. The local check enforces the same
# rule so unrelated messages are never stored.
WORK_QUERY = "subject:BriefReady"
WORK_KEYWORDS = re.compile(r"\bbriefready\b", re.I)


def is_client_work_message(message: dict[str, Any]) -> bool:
    subject = str(message.get("subject") or "")
    return bool(WORK_KEYWORDS.search(subject))


def settings_for_connection() -> dict[str, Any]:
    settings = get_settings()
    return {"configured": settings.gmail_configured, "provider": "Google Gmail MCP"}


def _google_request(method: str, url: str, *, access_token: str, **kwargs: Any) -> httpx.Response:
    try:
        response = httpx.request(method, url, headers={"Authorization": f"Bearer {access_token}"}, timeout=25, **kwargs)
    except httpx.HTTPError:
        raise AppError(502, "GOOGLE_UNAVAILABLE", "Could not reach Google. Try again shortly.")
    if response.status_code == 401:
        raise AppError(503, "GMAIL_REAUTH_REQUIRED", "Google rejected this connection. Reconnect Gmail.")
    if response.status_code >= 400:
        raise AppError(502, "GOOGLE_API_ERROR", f"Google returned HTTP {response.status_code}.")
    return response


def refresh_access_token(db: Session, connection: GmailConnection) -> str:
    settings = get_settings()
    refresh_token = decrypt_secret(connection.refresh_token_ciphertext)
    try:
        response = httpx.post(
            "https://oauth2.googleapis.com/token",
            data={"client_id": settings.gmail_client_id, "client_secret": settings.gmail_client_secret,
                  "refresh_token": refresh_token, "grant_type": "refresh_token"},
            timeout=20,
        )
    except httpx.HTTPError:
        raise AppError(502, "GOOGLE_UNAVAILABLE", "Could not refresh Gmail access. Try again shortly.")
    if response.status_code >= 400:
        connection.status = "needs_reauth"
        db.commit()
        raise AppError(401, "GMAIL_REAUTH_REQUIRED", "Gmail authorization expired or was revoked. Reconnect Gmail.")
    data = response.json()
    token = data.get("access_token")
    if not token:
        raise AppError(502, "GOOGLE_TOKEN_RESPONSE", "Google did not return an access token.")
    connection.access_token_ciphertext = encrypt_secret(token)
    connection.token_expires_at = utcnow() + timedelta(seconds=int(data.get("expires_in", 3600)))
    connection.status = "connected"
    db.commit()
    return token


def access_token(db: Session, connection: GmailConnection) -> str:
    if connection.status != "connected":
        raise AppError(409, "GMAIL_NOT_CONNECTED", "Reconnect Gmail before using the inbox.")
    expiry = connection.token_expires_at
    if expiry is not None:
        if expiry.tzinfo is None:
            expiry = expiry.replace(tzinfo=timezone.utc)
        if expiry <= utcnow() + timedelta(seconds=60):
            return refresh_access_token(db, connection)
    return decrypt_secret(connection.access_token_ciphertext)


def connection_for_user(db: Session, user: User) -> GmailConnection | None:
    return db.scalar(select(GmailConnection).where(GmailConnection.owner_id == user.id))


def connection_out(connection: GmailConnection | None) -> dict[str, Any]:
    settings = get_settings()
    if connection is None or connection.status == "disconnected":
        return {"configured": settings.gmail_configured, "connected": False, "status": "disconnected", "account_email": None,
                "last_sync_at": None, "mcp_endpoint": settings.gmail_mcp_url,
                "push_notifications_enabled": bool(settings.gmail_pubsub_topic and settings.gmail_pubsub_audience and settings.gmail_pubsub_service_account)}
    return {"configured": settings.gmail_configured, "connected": connection.status == "connected", "status": connection.status,
            "account_email": connection.account_email, "last_sync_at": connection.last_sync_at.isoformat() if connection.last_sync_at else None,
            "mcp_endpoint": settings.gmail_mcp_url,
            "push_notifications_enabled": bool(settings.gmail_pubsub_topic and settings.gmail_pubsub_audience and settings.gmail_pubsub_service_account)}


def _mapping(value: Any) -> dict[str, Any]:
    if isinstance(value, dict):
        return value
    if isinstance(value, list):
        for item in value:
            found = _mapping(item)
            if found:
                return found
    return {}


def _threads(value: Any) -> list[dict[str, Any]]:
    data = _mapping(value)
    rows = data.get("threads")
    if isinstance(rows, list):
        return [x for x in rows if isinstance(x, dict)]
    # Some MCP deployments return a text content block with JSON embedded.
    for key in ("result", "data", "content"):
        nested = data.get(key)
        if isinstance(nested, str):
            import json
            try:
                return _threads(json.loads(nested))
            except ValueError:
                pass
        if nested is not None:
            found = _threads(nested)
            if found:
                return found
    return []


def _mcp_messages(value: Any) -> list[dict[str, Any]]:
    data = _mapping(value)
    rows = data.get("messages")
    if isinstance(rows, list):
        return [x for x in rows if isinstance(x, dict)]
    message = data.get("message")
    if isinstance(message, dict):
        return [message]
    return [data] if data.get("id") else []


def _matching_work_messages(token: str) -> tuple[list[str], int]:
    # Gmail's messages.list query returns individual matching message IDs. Do not
    # search/fetch whole threads: that can pull unrelated messages into the app.
    message_ids: list[str] = []
    count = 0
    page_token: str | None = None
    while True:
        params: dict[str, Any] = {"q": f"in:inbox newer_than:14d -in:sent {WORK_QUERY}", "maxResults": 500}
        if page_token:
            params["pageToken"] = page_token
        response = _google_request("GET", "https://gmail.googleapis.com/gmail/v1/users/me/messages",
                                   access_token=token, params=params)
        data = response.json()
        page_rows = data.get("messages", []) if isinstance(data.get("messages"), list) else []
        message_ids.extend(str(row.get("id")) for row in page_rows
                           if isinstance(row, dict) and row.get("id"))
        count += len(page_rows)
        page_token = str(data.get("nextPageToken") or "") or None
        if not page_token:
            break
    return list(dict.fromkeys(message_ids)), count


def _parse_date(message: dict[str, Any]) -> datetime | None:
    value = message.get("date")
    if isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
            return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)
        except ValueError:
            pass
    value = message.get("internalDate")
    if value is not None:
        try:
            return datetime.fromtimestamp(int(value) / 1000, tz=timezone.utc)
        except (ValueError, TypeError, OSError):
            pass
    return None


def sync_inbox(db: Session, user: User, connection: GmailConnection) -> dict[str, Any]:
    token = access_token(db, connection)
    ensure_watch(db, connection, token)
    message_ids, matched_count = _matching_work_messages(token)
    counts = sync_message_ids(db, user, connection, message_ids)
    connection.last_sync_at = utcnow()
    db.commit()
    return {"threads_checked": matched_count,
            "messages_checked": len(message_ids), **counts,
            "filter_keywords": ["subject:BriefReady"],
            "filter_scope": "inbox, last 14 days; only messages with BriefReady in the subject line are saved",
            "last_sync_at": connection.last_sync_at.isoformat()}


def ensure_watch(db: Session, connection: GmailConnection, token: str | None = None) -> None:
    settings = get_settings()
    if not settings.gmail_pubsub_topic:
        return
    expiry = connection.watch_expires_at
    if expiry is not None and expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    if expiry and expiry > utcnow() + timedelta(days=1):
        return
    token = token or access_token(db, connection)
    response = _google_request("POST", "https://gmail.googleapis.com/gmail/v1/users/me/watch", access_token=token,
                               json={"topicName": settings.gmail_pubsub_topic, "labelIds": ["INBOX"],
                                     "labelFilterBehavior": "INCLUDE"})
    data = response.json()
    if not connection.history_id:
        connection.history_id = str(data.get("historyId") or "") or None
    expiration = data.get("expiration")
    if expiration:
        connection.watch_expires_at = datetime.fromtimestamp(int(expiration) / 1000, tz=timezone.utc)
    db.commit()


def sync_message_ids(db: Session, user: User, connection: GmailConnection, message_ids: list[str]) -> dict[str, int]:
    token = access_token(db, connection)
    inserted = updated = 0
    for provider_id in dict.fromkeys(x for x in message_ids if x):
        if not provider_id:
            continue
        full_message = call_tool(token, "get_message", {"messageId": provider_id, "messageFormat": "PLAIN_TEXT"})
        if isinstance(full_message, dict) and full_message.get("_mcp_input_required"):
            raise AppError(409, "GMAIL_USER_APPROVAL_REQUIRED", "Google requires an additional approval before BriefReady can read this content.")
        item = next(iter(_mcp_messages(full_message)), None)
        if item is None or not is_client_work_message(item):
            continue
        provider_id = str(item.get("id") or provider_id)
        thread_id = str(item.get("threadId") or "")
        if not thread_id:
            continue
        labels = item.get("labelIds") if isinstance(item.get("labelIds"), list) else []
        outbound = "SENT" in labels
        existing = db.scalar(select(GmailMessage).where(
            GmailMessage.connection_id == connection.id,
            GmailMessage.provider_message_id == provider_id,
        ))
        sender = str(item.get("sender") or "")[:500]
        recipients = item.get("toRecipients") if isinstance(item.get("toRecipients"), list) else []
        body = str(item.get("plaintextBody") or "")[:100_000]
        subject = str(item.get("subject") or "")[:1000]
        snippet = str(item.get("snippet") or body[:300])[:2000]
        is_new = existing is None
        if existing is None:
            existing = GmailMessage(owner_id=user.id, connection_id=connection.id,
                                    provider_message_id=provider_id, thread_id=thread_id)
            db.add(existing)
        existing.direction = "outbound" if outbound else "inbound"
        existing.sender = sender
        existing.recipients = recipients[:20]
        existing.subject = subject
        existing.snippet = snippet
        existing.body_text = body
        existing.received_at = _parse_date(item)
        existing.is_unread = "UNREAD" in labels
        existing.labels = [str(label) for label in labels[:30]]
        existing.gmail_url = str(item.get("viewUrl"))[:2000] if item.get("viewUrl") else None
        if is_new:
            inserted += 1
            if not outbound:
                db.flush()
                db.add(InboxNotification(owner_id=user.id, gmail_message_id=existing.id,
                                         title=f"New email from {sender or 'unknown sender'}", preview=snippet[:500]))
        else:
            updated += 1
    db.commit()
    return {"messages_added": inserted, "messages_updated": updated}


def sync_history_notification(db: Session, connection: GmailConnection, incoming_history_id: str) -> dict[str, int]:
    token = access_token(db, connection)
    if not connection.history_id:
        ensure_watch(db, connection, token)
        user = db.get(User, connection.owner_id)
        return sync_inbox(db, user, connection) if user else {"messages_added": 0, "messages_updated": 0}
    params: dict[str, Any] = {"startHistoryId": connection.history_id, "historyTypes": "messageAdded", "labelId": "INBOX", "maxResults": 100}
    newest = connection.history_id
    try:
        while True:
            response = _google_request("GET", "https://gmail.googleapis.com/gmail/v1/users/me/history", access_token=token, params=params)
            data = response.json()
            newest = str(data.get("historyId") or newest)
            page_token = data.get("nextPageToken")
            if not page_token:
                break
            params["pageToken"] = page_token
    except AppError as exc:
        if exc.status == 502 and "HTTP 404" in exc.message:
            connection.history_id = None
            connection.watch_expires_at = None
            db.commit()
            user = db.get(User, connection.owner_id)
            return sync_inbox(db, user, connection) if user else {"messages_added": 0, "messages_updated": 0}
        raise
    # Use Gmail's server-side message search even for push notifications; the
    # history feed may contain unrelated message IDs.
    message_ids, _matched_count = _matching_work_messages(token)
    user = db.get(User, connection.owner_id)
    counts = sync_message_ids(db, user, connection, message_ids) if user and message_ids else {"messages_added": 0, "messages_updated": 0}
    connection.history_id = newest or incoming_history_id
    connection.last_sync_at = utcnow()
    db.commit()
    return counts


def _normalize_subject(subject: str | None) -> str:
    value = (subject or "").strip()
    while True:
        updated = re.sub(r"^(?:re|fwd?)\s*:\s*", "", value, flags=re.I).strip()
        if updated == value:
            break
        value = updated
    return value.casefold()


def _message_matches_project(
    row: GmailMessage,
    *,
    project_id: int,
    contact_email: str | None,
    thread_subject: str | None,
) -> bool:
    if row.project_id == project_id:
        return True
    email = (contact_email or "").strip().casefold()
    subj = _normalize_subject(thread_subject)
    if not email and not subj:
        return False
    participants = " ".join([row.sender or "", *(str(r) for r in (row.recipients or []))])
    email_ok = bool(email) and email in participants.casefold()
    subj_ok = bool(subj) and _normalize_subject(row.subject) == subj
    if email and subj:
        return email_ok and subj_ok
    return email_ok or subj_ok


def _user_project_filters(db: Session, user: User) -> list[tuple[int, str | None, str | None]]:
    from ..models import Client, Project

    return list(db.execute(
        select(Project.id, Client.contact_email, Project.thread_subject)
        .join(Client, Client.id == Project.client_id)
        .where(Project.owner_id == user.id)
    ).all())


def _message_matches_any_project(row: GmailMessage, project_rows: list[tuple[int, str | None, str | None]]) -> bool:
    return any(
        _message_matches_project(
            row,
            project_id=pid,
            contact_email=email,
            thread_subject=subj,
        )
        for pid, email, subj in project_rows
    )


def list_messages(db: Session, user: User, *, limit: int = 50) -> list[dict[str, Any]]:
    project_rows = _user_project_filters(db, user)
    if not project_rows:
        return []
    rows = db.scalars(select(GmailMessage).where(GmailMessage.owner_id == user.id)
                      .order_by(GmailMessage.received_at.desc(), GmailMessage.id.desc())).all()
    matched = [row for row in rows if _message_matches_any_project(row, project_rows)]
    return [message_out(row) for row in matched[:limit]]


def message_out(row: GmailMessage) -> dict[str, Any]:
    return {"id": row.id, "provider_message_id": row.provider_message_id, "thread_id": row.thread_id,
            "project_id": row.project_id,
            "direction": row.direction, "sender": row.sender, "recipients": row.recipients, "subject": row.subject,
            "snippet": row.snippet, "body_text": row.body_text, "received_at": row.received_at.isoformat() if row.received_at else None,
            "is_unread": row.is_unread, "labels": row.labels, "gmail_url": row.gmail_url}


def list_notifications(db: Session, user: User, *, unread: bool) -> dict[str, Any]:
    project_rows = _user_project_filters(db, user)
    if not project_rows:
        return {"unread_count": 0, "items": []}
    rows = db.execute(
        select(InboxNotification, GmailMessage)
        .join(GmailMessage, GmailMessage.id == InboxNotification.gmail_message_id)
        .where(InboxNotification.owner_id == user.id)
        .order_by(InboxNotification.created_at.desc())
    ).all()
    matched = [(notif, msg) for notif, msg in rows if _message_matches_any_project(msg, project_rows)]
    unread_count = sum(1 for notif, _ in matched if notif.read_at is None)
    visible = [notif for notif, _ in matched if (not unread or notif.read_at is None)][:100]
    return {"unread_count": unread_count, "items": [
        {"id": row.id, "gmail_message_id": row.gmail_message_id, "title": row.title, "preview": row.preview,
         "created_at": row.created_at.isoformat(), "read": row.read_at is not None}
        for row in visible
    ]}


def mark_notification_read(db: Session, user: User, notification_id: int) -> None:
    notification = db.scalar(select(InboxNotification).where(InboxNotification.id == notification_id,
                                                              InboxNotification.owner_id == user.id))
    if notification is None:
        raise AppError(404, "NOT_FOUND", "Notification not found.")
    notification.read_at = notification.read_at or utcnow()
    db.commit()


def new_oauth_state() -> tuple[str, str]:
    raw = secrets.token_urlsafe(48)
    return raw, hashlib.sha256(raw.encode("utf-8")).hexdigest()
