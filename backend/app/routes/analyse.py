from __future__ import annotations

from email.utils import parseaddr

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import AppError
from ..models import GmailMessage, User
from ..ratelimit import ai_rate_limit
from ..schemas.api import AnalyseRequest, Workspace
from ..services.analysis import create_project, run_analysis
from ..services.common import get_project, workspace

router = APIRouter(prefix="/api", tags=["Agent 1 — Extractor"])


@router.post("/analyse", response_model=Workspace, status_code=201,
             summary="Analyse an original client request (creates the project, or retries a failed analysis)")
def analyse(req: AnalyseRequest, db: Session = Depends(get_db), user: User = Depends(ai_rate_limit)):
    if req.project_id is not None:
        project = get_project(db, user, req.project_id)
    else:
        source_mail = None
        if req.gmail_message_id is not None:
            source_mail = db.scalar(select(GmailMessage).where(
                GmailMessage.id == req.gmail_message_id,
                GmailMessage.owner_id == user.id,
                GmailMessage.direction == "inbound",
            ))
            if source_mail is None:
                raise AppError(404, "NOT_FOUND", "Synced Gmail message not found.")
            if source_mail.project_id is not None:
                return workspace(db, get_project(db, user, source_mail.project_id))
            if req.channel != "gmail":
                raise AppError(422, "INVALID_CHANNEL", "A Gmail message must start a Gmail project.")
        source_name, source_email = parseaddr(source_mail.sender) if source_mail else ("", "")
        source_text = (source_mail.body_text or source_mail.snippet) if source_mail else None
        request_text = req.text if req.text is not None else source_text
        if request_text is None:
            raise AppError(400, "EMPTY_INPUT", "Message is empty. Paste a client message first.")
        project = create_project(db, user, client_name=(req.client_name if req.client_name != "Client" else source_name) or "Client", business=req.business,
                                 project_name=req.project_name, channel=req.channel,
                                 thread_subject=req.thread_subject or (source_mail.subject[:300] if source_mail else None), text=request_text,
                                 contact_email=req.contact_email or source_email or None)
        if source_mail is not None:
            source_mail.project_id = project.id
        db.commit()  # the original request is persisted even if analysis fails next
    run_analysis(db, user, project, mode=req.mode)
    db.commit()
    return workspace(db, project)
