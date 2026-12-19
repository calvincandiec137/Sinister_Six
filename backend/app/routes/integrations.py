from __future__ import annotations

import base64
import json
from datetime import datetime, timedelta, timezone
from email.utils import parseaddr
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import RedirectResponse, Response
from google.auth.transport.requests import Request as GoogleAuthRequest
from google.oauth2 import id_token
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import current_user
from ..config import get_settings
from ..db import get_db
from ..errors import AppError
from ..gmail_crypto import encrypt_secret
from ..models import GmailConnection, GmailMessage, GmailOAuthState, InboxNotification, User, utcnow
from ..ratelimit import ai_rate_limit
from ..schemas.api import GmailGoogleApproval, GmailReplyRequest, Workspace
from ..services.gmail import (
    OAUTH_SCOPES, connection_for_user, connection_out, list_messages, list_notifications,
    mark_notification_read, new_oauth_state, sync_history_notification, sync_inbox,
)
from ..services.gmail_send import resolve_google_send, send_reply
from ..services.analysis import create_project, run_analysis
from ..services.common import get_project, workspace

router = APIRouter(prefix="/api/integrations/gmail", tags=["Gmail integration"])
webhook_router = APIRouter(prefix="/api/webhooks/gmail", tags=["Provider webhooks"])


def _require_oauth_config() -> None:
    if not get_settings().gmail_configured:
        raise AppError(503, "GMAIL_NOT_CONFIGURED", "Add Gmail OAuth credentials and a token encryption key to backend/.env.")


@router.get("/status", summary="Gmail connection status; never returns credentials")
def gmail_status(db: Session = Depends(get_db), user: User = Depends(current_user)):
    return connection_out(connection_for_user(db, user))


@router.post("/connect", summary="Begin Google OAuth consent")
def gmail_connect(db: Session = Depends(get_db), user: User = Depends(current_user)):
    _require_oauth_config()
    settings = get_settings()
    raw_state, state_hash = new_oauth_state()
    db.add(GmailOAuthState(owner_id=user.id, state_hash=state_hash, expires_at=utcnow() + timedelta(minutes=10)))
    db.commit()
    params = {
        "client_id": settings.gmail_client_id,
        "redirect_uri": settings.gmail_redirect_uri,
        "response_type": "code",
        "scope": " ".join(OAUTH_SCOPES),
        "state": raw_state,
        "access_type": "offline",
        "prompt": "consent",
        "include_granted_scopes": "true",
    }
    return {"authorization_url": "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode(params)}


def _callback_redirect(status: str) -> RedirectResponse:
    # Vercel environment URLs are commonly configured with a trailing slash.
    # Trim it before appending the route so OAuth never returns to //security.
    frontend_url = get_settings().frontend_url.strip().rstrip("/")
    return RedirectResponse(f"{frontend_url}/security?gmail={status}", status_code=303)


@router.get("/callback", include_in_schema=False)
def gmail_callback(code: str | None = None, state: str | None = None, error: str | None = None,
                   db: Session = Depends(get_db)):
    if error:
        return _callback_redirect("denied")
    if not code or not state:
        return _callback_redirect("error")
    import hashlib
    state_hash = hashlib.sha256(state.encode("utf-8")).hexdigest()
    row = db.scalar(select(GmailOAuthState).where(GmailOAuthState.state_hash == state_hash))
    if row is None:
        return _callback_redirect("invalid_state")
    expiry = row.expires_at
    if expiry.tzinfo is None:
        expiry = expiry.replace(tzinfo=timezone.utc)
    owner_id = row.owner_id
    db.delete(row)
    db.commit()  # one-use state, including failed token exchanges
    if expiry <= utcnow():
        return _callback_redirect("expired")
    settings = get_settings()
    try:
        token_response = httpx.post("https://oauth2.googleapis.com/token", data={
            "code": code,
            "client_id": settings.gmail_client_id,
            "client_secret": settings.gmail_client_secret,
            "redirect_uri": settings.gmail_redirect_uri,
            "grant_type": "authorization_code",
        }, timeout=20)
        if token_response.status_code >= 400:
            return _callback_redirect("error")
        token_data = token_response.json()
        access_token = token_data.get("access_token")
        if not access_token:
            return _callback_redirect("error")
        profile_response = httpx.get("https://openidconnect.googleapis.com/v1/userinfo",
                                     headers={"Authorization": f"Bearer {access_token}"}, timeout=15)
        if profile_response.status_code >= 400:
            return _callback_redirect("error")
        email = str(profile_response.json().get("email") or "").strip().lower()
        if not email:
            return _callback_redirect("error")
    except (httpx.HTTPError, ValueError):
        return _callback_redirect("error")
    connection = db.scalar(select(GmailConnection).where(GmailConnection.owner_id == owner_id))
    refresh_token = token_data.get("refresh_token")
    if not refresh_token and connection and connection.refresh_token_ciphertext:
        from ..gmail_crypto import decrypt_secret
        refresh_token = decrypt_secret(connection.refresh_token_ciphertext)
    if not refresh_token:
        return _callback_redirect("error")
    scopes = str(token_data.get("scope") or " ".join(OAUTH_SCOPES)).split()
    if connection is None:
        connection = GmailConnection(owner_id=owner_id, account_email=email, access_token_ciphertext="",
                                     refresh_token_ciphertext="")
        db.add(connection)
    connection.account_email = email
    connection.status = "connected"
    connection.scopes = scopes
    connection.access_token_ciphertext = encrypt_secret(access_token)
    connection.refresh_token_ciphertext = encrypt_secret(refresh_token)
    connection.token_expires_at = utcnow() + timedelta(seconds=int(token_data.get("expires_in", 3600)))
    db.commit()
    return _callback_redirect("connected")


@router.post("/disconnect", summary="Disconnect Gmail and erase stored OAuth credentials")
def gmail_disconnect(db: Session = Depends(get_db), user: User = Depends(current_user)):
    connection = connection_for_user(db, user)
    if connection is not None:
        connection.status = "disconnected"
        connection.access_token_ciphertext = ""
        connection.refresh_token_ciphertext = ""
        connection.scopes = []
        db.commit()
    return connection_out(connection)


@router.post("/sync", summary="Sync the most recent messages from Gmail into the website Inbox")
def gmail_sync(db: Session = Depends(get_db), user: User = Depends(current_user)):
    connection = connection_for_user(db, user)
    if connection is None or connection.status == "disconnected":
        raise AppError(409, "GMAIL_NOT_CONNECTED", "Connect Gmail before syncing messages.")
    return sync_inbox(db, user, connection)


@router.get("/messages", summary="List synced Gmail messages")
def gmail_messages(limit: int = Query(default=50, ge=1, le=100), db: Session = Depends(get_db), user: User = Depends(current_user)):
    return list_messages(db, user, limit=limit)


@router.get("/notifications", summary="List persistent Gmail notifications")
def gmail_notifications(unread: bool = True, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return list_notifications(db, user, unread=unread)


@router.post("/notifications/{notification_id}/read", summary="Mark a Gmail notification as read")
def gmail_notification_read(notification_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    mark_notification_read(db, user, notification_id)
    return {"ok": True}


@router.post("/messages/{message_id}/client-request", response_model=Workspace, status_code=201,
             summary="Create a BriefReady client request from a synced Gmail message")
def gmail_client_request(message_id: int, db: Session = Depends(get_db), user: User = Depends(ai_rate_limit)):
    message = db.scalar(select(GmailMessage).where(GmailMessage.id == message_id,
                                                    GmailMessage.owner_id == user.id,
                                                    GmailMessage.direction == "inbound"))
    if message is None:
        raise AppError(404, "NOT_FOUND", "Inbound Gmail message not found.")
    if message.project_id is not None:
        project = get_project(db, user, message.project_id)
        if project.client and not project.client.contact_email:
            project.client.contact_email = parseaddr(message.sender)[1] or None
            db.commit()
        return workspace(db, project)
    body = (message.body_text or message.snippet or "").strip()
    sender_name, sender_email = parseaddr(message.sender)
    client_name = (sender_name or sender_email or message.sender or "Gmail client").strip()[:120]
    project = create_project(db, user, client_name=client_name, business="",
                             project_name=(message.subject or f"Request from {client_name}")[:200],
                             channel="gmail", thread_subject=(message.subject or None)[:300] if message.subject else None, text=body)
    if project.client and sender_email:
        project.client.contact_email = sender_email[:255]
    message.project_id = project.id
    db.commit()  # Keep a stable source-to-request link if analysis needs a retry.
    run_analysis(db, user, project)
    db.commit()
    return workspace(db, project)


@router.post("/messages/{message_id}/reply", summary="Send the reviewed reply to the sender of an inbound Gmail message")
def gmail_reply(message_id: int, req: GmailReplyRequest, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if not req.body.strip():
        raise AppError(422, "EMPTY_REPLY", "Write a reply before sending.")
    return send_reply(db, user, message_id, body=req.body, request_id=req.request_id)


@router.post("/sends/{send_id}/google-approval", summary="Continue a Gmail MCP send after the user reviews Google's one-time approval")
def gmail_google_approval(send_id: int, req: GmailGoogleApproval, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return resolve_google_send(db, user, send_id, req.choice)


@webhook_router.post("/pubsub", include_in_schema=False)
async def gmail_pubsub_push(request: Request, db: Session = Depends(get_db)):
    settings = get_settings()
    if not settings.gmail_pubsub_topic or not settings.gmail_pubsub_audience or not settings.gmail_pubsub_service_account:
        raise AppError(503, "GMAIL_PUSH_NOT_CONFIGURED", "Gmail push notification authentication is not configured.")
    authz = request.headers.get("authorization", "")
    if not authz.lower().startswith("bearer "):
        raise AppError(401, "INVALID_WEBHOOK_AUTH", "Google Pub/Sub authentication is required.")
    try:
        claims = id_token.verify_oauth2_token(authz.split(" ", 1)[1].strip(), GoogleAuthRequest(),
                                               audience=settings.gmail_pubsub_audience)
    except Exception:
        raise AppError(401, "INVALID_WEBHOOK_AUTH", "Google Pub/Sub token could not be verified.")
    if claims.get("email") != settings.gmail_pubsub_service_account or not claims.get("email_verified"):
        raise AppError(403, "INVALID_WEBHOOK_IDENTITY", "This Pub/Sub service account is not authorized.")
    if int(request.headers.get("content-length", "0") or 0) > 256_000:
        raise AppError(413, "WEBHOOK_TOO_LARGE", "Pub/Sub payload is too large.")
    try:
        payload = await request.json()
        encoded = payload.get("message", {}).get("data", "")
        decoded = base64.urlsafe_b64decode(encoded + "=" * (-len(encoded) % 4))
        event = json.loads(decoded)
        email = str(event.get("emailAddress") or "").strip().lower()
        history_id = str(event.get("historyId") or "")
    except (ValueError, TypeError, AttributeError, json.JSONDecodeError):
        raise AppError(400, "INVALID_PUBSUB_PAYLOAD", "Pub/Sub Gmail event could not be parsed.")
    if not email or not history_id:
        return Response(status_code=204)
    connection = db.scalar(select(GmailConnection).where(GmailConnection.account_email == email,
                                                          GmailConnection.status == "connected"))
    if connection is not None:
        sync_history_notification(db, connection, history_id)
    return Response(status_code=204)
