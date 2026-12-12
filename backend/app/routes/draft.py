from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..auth import current_user
from ..db import get_db
from ..errors import not_found
from ..models import Approval, Project, User
from ..ratelimit import ai_rate_limit
from ..schemas.api import ApprovalDecision, ApprovalOut, ApprovalSubmit, DraftRequest, DraftResponse
from ..services.common import get_project, ser_approval
from ..services.drafts import create_draft, decide_approval, submit_for_approval
from ..services.gmail_send import send_approved_gmail

router = APIRouter(prefix="/api", tags=["Agent 3 — Drafter & approvals"])


@router.post("/draft", response_model=DraftResponse, status_code=201,
             summary="Generate client-message wrappers around the selected questions (never sends)")
def draft(req: DraftRequest, db: Session = Depends(get_db), user: User = Depends(ai_rate_limit)):
    project = get_project(db, user, req.project_id)
    out = create_draft(db, user, project, channel=req.channel, question_ids=req.question_ids, use_template=req.use_template)
    db.commit()
    return out


@router.post("/projects/{project_id}/approval", response_model=ApprovalOut, status_code=201,
             summary="Submit a final draft to the internal approval queue")
def submit(project_id: int, req: ApprovalSubmit, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    out = submit_for_approval(db, user, project, draft_id=req.draft_id, tone=req.tone, final_text=req.final_text, edited=req.edited)
    db.commit()
    return out


@router.get("/approvals", response_model=list[ApprovalOut], summary="Approval queue across your projects")
def queue(status: str | None = None, db: Session = Depends(get_db), user: User = Depends(current_user)):
    q = select(Approval, Project).join(Project, Project.id == Approval.project_id).where(Project.owner_id == user.id)
    if status:
        q = q.where(Approval.status == status)
    return [ser_approval(a, p) for a, p in db.execute(q.order_by(Approval.id.desc())).all()]


@router.post("/approvals/{approval_id}", response_model=ApprovalOut,
             summary="Approve, reject, or mark an approved message as sent manually")
def decide(approval_id: int, req: ApprovalDecision, db: Session = Depends(get_db), user: User = Depends(current_user)):
    a = db.get(Approval, approval_id)
    if a is None:
        raise not_found("Approval")
    project = get_project(db, user, a.project_id)
    out = decide_approval(db, user, a, project, req.action)
    db.commit()
    return out


@router.post("/approvals/{approval_id}/send-gmail", summary="Send an approved Gmail draft to its client")
def send_gmail(approval_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    approval = db.get(Approval, approval_id)
    if approval is None:
        raise not_found("Approval")
    project = get_project(db, user, approval.project_id)
    return send_approved_gmail(db, user, approval, project)
