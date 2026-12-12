"""Explicitly initiated Gmail replies and resumable Google MCP approval prompts."""
from __future__ import annotations

from email.utils import parseaddr
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..errors import AppError
from ..gmail_crypto import decrypt_secret, encrypt_secret
from ..gmail_mcp import call_tool
from ..models import Approval, Draft, GmailConnection, GmailMessage, GmailSend, Message, Project, QuestionRound, User, utcnow
from .gmail import access_token, _mapping, connection_for_user


def _reply_args(source: GmailMessage, recipient: str, body: str) -> dict[str, Any]:
    subject = source.subject.strip()
    if subject and not subject.lower().startswith("re:"):
        subject = f"Re: {subject}"
    return {"to": [recipient], "subject": subject, "body": body,
            "replyThreadId": source.thread_id, "includeSignature": False}


def _send_args(row: GmailSend, source: GmailMessage | None) -> dict[str, Any]:
    if source is not None:
        return _reply_args(source, row.recipient, row.body_text)
    return {"to": [row.recipient], "subject": row.subject, "body": row.body_text,
            "includeSignature": False}


def _mark_approval_sent(db: Session, row: GmailSend, user: User) -> None:
    approval = db.get(Approval, row.approval_id) if row.approval_id else None
    if approval is None or approval.status != "approved":
        return
    project = db.get(Project, approval.project_id)
    approval.status = "sent"
    approval.decided_by, approval.decided_at = user.id, utcnow()
    db.add(Message(project_id=approval.project_id, kind="outbound", raw_text=approval.final_text,
                   masked_text=approval.final_text, mask_map={}))
    draft = db.get(Draft, approval.draft_id) if approval.draft_id else None
    round_ = db.get(QuestionRound, draft.round_id) if draft and draft.round_id else None
    if round_ is not None and round_.status == "draft":
        round_.status, round_.sent_at = "sent", utcnow()
    if project is not None:
        from .common import audit
        audit(db, project, user, "user", "gmail_approval_sent", "Approved Gmail message sent from BriefReady.",
              {"approval_id": approval.id, "gmail_send_id": row.id})


def _send_out(row: GmailSend, *, prompt: dict[str, Any] | None = None) -> dict[str, Any]:
    result = {"id": row.id, "status": row.status, "recipient": row.recipient, "subject": row.subject,
              "body": row.body_text, "provider_message_id": row.provider_message_id,
              "provider_thread_id": row.provider_thread_id, "error_code": row.error_code,
              "requires_google_approval": prompt is not None}
    if prompt is not None:
        result["google_approval"] = prompt
    return result


def _prompt_from(result: dict[str, Any]) -> tuple[str | None, dict[str, Any]]:
    request_state = result.get("requestState")
    requests = result.get("inputRequests") if isinstance(result.get("inputRequests"), dict) else {}
    form = requests.get("approval_choice", {}).get("params", {}) if isinstance(requests.get("approval_choice"), dict) else {}
    schema = (form.get("requestedSchema") or {}).get("properties", {}).get("approval_choice", {})
    values, labels = schema.get("enum", []), schema.get("enumNames", [])
    options = [{"value": v, "label": labels[i] if i < len(labels) else v}
               for i, v in enumerate(values) if v in ("ALLOW_ONCE", "DENY_ONCE")]
    return request_state, {"message": form.get("message", "Google requires approval for this email action."),
                           "question": schema.get("title", "Allow Gmail MCP to send this message?"),
                           "options": options}


def _complete(db: Session, row: GmailSend, connection: GmailConnection, result: Any) -> dict[str, Any]:
    if isinstance(result, dict) and result.get("_mcp_input_required"):
        request = result["_mcp_input_required"]
        request_state, prompt = _prompt_from(request)
        row.provider_request_state = encrypt_secret(request_state) if request_state else None
        # Google continuation state can contain opaque provider data; keep it
        # encrypted separately and persist only the UI-safe prompt schema.
        row.elicitation = {"inputRequests": request.get("inputRequests", {})}
        row.status = "awaiting_google_approval"
        db.commit()
        return _send_out(row, prompt=prompt)
    data = _mapping(result)
    if data.get("isError"):
        row.status = "failed"
        row.error_code = "GOOGLE_SEND_REJECTED"
        db.commit()
        return _send_out(row)
    message = data.get("message") if isinstance(data.get("message"), dict) else data
    row.provider_message_id = str(message.get("id") or "") or None
    source = db.get(GmailMessage, row.source_message_id) if row.source_message_id else None
    row.provider_thread_id = str(message.get("threadId") or (source.thread_id if source else "")) or None
    row.status = "sent"
    row.error_code = None
    owner = db.get(User, row.owner_id)
    if row.approval_id is not None and owner is not None:
        _mark_approval_sent(db, row, owner)
    if row.provider_message_id and db.scalar(select(GmailMessage.id).where(
        GmailMessage.connection_id == connection.id, GmailMessage.provider_message_id == row.provider_message_id
    )) is None:
        approval = db.get(Approval, row.approval_id) if row.approval_id else None
        db.add(GmailMessage(owner_id=row.owner_id, connection_id=connection.id,
                            provider_message_id=row.provider_message_id, thread_id=row.provider_thread_id or "",
                            project_id=approval.project_id if approval else (source.project_id if source else None),
                            direction="outbound", sender=connection.account_email, recipients=[row.recipient],
                            subject=row.subject, snippet=row.body_text[:300], body_text=row.body_text,
                            received_at=utcnow(), is_unread=False, labels=["SENT"],
                            gmail_url=message.get("viewUrl")))
    db.commit()
    return _send_out(row)


def send_reply(db: Session, user: User, message_id: int, *, body: str, request_id: str) -> dict[str, Any]:
    row = db.scalar(select(GmailSend).where(GmailSend.owner_id == user.id, GmailSend.idempotency_key == request_id))
    if row is not None:
        prompt = None
        if row.status == "awaiting_google_approval" and row.elicitation:
            _state, prompt = _prompt_from(row.elicitation)
        return _send_out(row, prompt=prompt)
    source = db.scalar(select(GmailMessage).where(GmailMessage.id == message_id,
        GmailMessage.owner_id == user.id, GmailMessage.direction == "inbound"))
    if source is None:
        raise AppError(404, "NOT_FOUND", "Inbound Gmail message not found.")
    connection = db.get(GmailConnection, source.connection_id)
    if connection is None or connection.owner_id != user.id or connection.status != "connected":
        raise AppError(409, "GMAIL_NOT_CONNECTED", "Reconnect Gmail before replying.")
    recipient = parseaddr(source.sender)[1].strip().lower()
    if not recipient or "@" not in recipient:
        raise AppError(422, "INVALID_REPLY_RECIPIENT", "This email does not have a valid reply address.")
    subject = source.subject.strip()
    if subject and not subject.lower().startswith("re:"):
        subject = f"Re: {subject}"
    row = GmailSend(owner_id=user.id, connection_id=connection.id, source_message_id=source.id,
                    idempotency_key=request_id, recipient=recipient, subject=subject[:1000],
                    body_text=body, status="sending")
    db.add(row)
    db.commit()
    try:
        result = call_tool(access_token(db, connection), "send_message", _reply_args(source, recipient, body))
    except AppError as exc:
        row.status = "unknown" if exc.status >= 500 else "failed"
        row.error_code = exc.code[:80]
        db.commit()
        return _send_out(row)
    return _complete(db, row, connection, result)


def send_approved_gmail(db: Session, user: User, approval: Approval, project: Project) -> dict[str, Any]:
    if approval.status != "approved":
        raise AppError(409, "INVALID_STATE", "Approve this Gmail message before sending it.")
    if approval.channel != "gmail":
        raise AppError(400, "INVALID_CHANNEL", "This approval is not a Gmail message.")
    key = f"approval-{approval.id}"
    existing = db.scalar(select(GmailSend).where(GmailSend.owner_id == user.id,
                                                GmailSend.idempotency_key == key))
    if existing is not None:
        prompt = None
        if existing.status == "awaiting_google_approval" and existing.elicitation:
            _state, prompt = _prompt_from(existing.elicitation)
        return _send_out(existing, prompt=prompt)
    source = db.scalar(select(GmailMessage).where(GmailMessage.owner_id == user.id,
        GmailMessage.project_id == project.id, GmailMessage.direction == "inbound")
        .order_by(GmailMessage.received_at.desc(), GmailMessage.id.desc()))
    connection = connection_for_user(db, user)
    if connection is None or connection.status != "connected":
        raise AppError(409, "GMAIL_NOT_CONNECTED", "Connect Gmail before sending this approved message.")
    source_recipient = parseaddr(source.sender)[1].strip().lower() if source else ""
    recipient = (project.client.contact_email or "").strip().lower() or source_recipient
    if not recipient or "@" not in recipient:
        raise AppError(422, "GMAIL_RECIPIENT_REQUIRED", "Add the client's email address in project settings before sending.")
    subject = (approval.subject or project.thread_subject or "").strip()
    if source is not None and subject and not subject.lower().startswith("re:"):
        subject = f"Re: {subject}"
    row = GmailSend(owner_id=user.id, connection_id=connection.id,
        source_message_id=source.id if source else None, approval_id=approval.id,
        idempotency_key=key, recipient=recipient, subject=subject[:1000],
        body_text=approval.final_text, status="sending")
    db.add(row)
    db.commit()
    try:
        result = call_tool(access_token(db, connection), "send_message", _send_args(row, source))
    except AppError as exc:
        row.status = "unknown" if exc.status >= 500 else "failed"
        row.error_code = exc.code[:80]
        db.commit()
        return _send_out(row)
    return _complete(db, row, connection, result)


def resolve_google_send(db: Session, user: User, send_id: int, choice: str) -> dict[str, Any]:
    row = db.scalar(select(GmailSend).where(GmailSend.id == send_id, GmailSend.owner_id == user.id))
    if row is None:
        raise AppError(404, "NOT_FOUND", "Gmail send request not found.")
    if row.status != "awaiting_google_approval" or not row.elicitation:
        raise AppError(409, "INVALID_STATE", "This send is not waiting for Google's approval.")
    _state, prompt = _prompt_from(row.elicitation)
    allowed = {option["value"] for option in prompt["options"]}
    if choice not in allowed:
        raise AppError(422, "INVALID_GOOGLE_CHOICE", "That option was not offered by Google.")
    if choice == "DENY_ONCE":
        row.status = "failed"
        row.error_code = "GOOGLE_ACTION_DENIED"
        row.provider_request_state = None
        db.commit()
        return _send_out(row)
    source = db.get(GmailMessage, row.source_message_id) if row.source_message_id else None
    connection = db.get(GmailConnection, row.connection_id)
    if connection is None or connection.status != "connected":
        raise AppError(409, "GMAIL_NOT_CONNECTED", "The Gmail connection is no longer available.")
    response = {"approval_choice": {"action": "accept", "content": {"approval_choice": choice}}}
    try:
        result = call_tool(access_token(db, connection), "send_message", _send_args(row, source),
                           request_state=decrypt_secret(row.provider_request_state) if row.provider_request_state else None,
                           input_responses=response)
    except AppError as exc:
        row.status = "unknown" if exc.status >= 500 else "failed"
        row.error_code = exc.code[:80]
        row.provider_request_state = None
        row.elicitation = None
        db.commit()
        return _send_out(row)
    row.provider_request_state = None
    row.elicitation = None
    return _complete(db, row, connection, result)
