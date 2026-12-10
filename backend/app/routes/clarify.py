from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..auth import current_user
from ..db import get_db
from ..models import User
from ..ratelimit import ai_rate_limit
from ..schemas.api import ClarifyRequest, ClarifyResponse, ProposalsApply, Workspace
from ..services.common import get_project, workspace
from ..services.replies import apply_proposals, process_reply, reject_proposal

router = APIRouter(prefix="/api", tags=["Agent 2 — Reply Matcher"])


@router.post("/clarify", response_model=ClarifyResponse,
             summary="Match a client reply to open decisions (returns proposals for review, never applies them)")
def clarify(req: ClarifyRequest, db: Session = Depends(get_db), user: User = Depends(ai_rate_limit)):
    project = get_project(db, user, req.project_id)
    result = process_reply(db, user, project, req.reply_text, mode=req.mode)
    db.commit()
    return {**result, "workspace": workspace(db, project)}


@router.post("/projects/{project_id}/proposals/apply", response_model=Workspace,
             summary="Apply reviewed reply proposals to the brief")
def apply(project_id: int, req: ProposalsApply, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    apply_proposals(db, user, project, req.proposal_ids)
    db.commit()
    return workspace(db, project)


@router.post("/projects/{project_id}/proposals/{proposal_id}/reject", response_model=Workspace,
             summary="Reject a proposed update")
def reject(project_id: int, proposal_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    reject_proposal(db, user, project, proposal_id)
    db.commit()
    return workspace(db, project)
