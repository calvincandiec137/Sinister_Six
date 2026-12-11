from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..auth import current_user
from ..db import get_db
from ..models import User
from ..ratelimit import ai_rate_limit
from ..schemas.api import ExclusionCreate, ExclusionPatch, FindingAction, ScopeCheckRequest, ScopeCheckResponse, Workspace
from ..services.common import get_project, workspace
from ..services.scope import add_exclusion, edit_exclusion, finding_action, scope_check

router = APIRouter(prefix="/api", tags=["Agent 4 — Scope Guard"])


@router.post("/scope-check", response_model=ScopeCheckResponse,
             summary="Check a later client message against the confirmed brief")
def check(req: ScopeCheckRequest, db: Session = Depends(get_db), user: User = Depends(ai_rate_limit)):
    project = get_project(db, user, req.project_id)
    result = scope_check(db, user, project, req.text)
    db.commit()
    return {**result, "workspace": workspace(db, project)}


@router.post("/projects/{project_id}/findings/{finding_id}/action", response_model=Workspace,
             summary="Ask client / add to brief (requires confirm=true) / ignore a scope finding")
def act(project_id: int, finding_id: int, req: FindingAction, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    finding_action(db, user, project, finding_id, action=req.action, confirm=req.confirm, decision_id=req.decision_id, value=req.value)
    db.commit()
    return workspace(db, project)


@router.post("/projects/{project_id}/exclusions", response_model=Workspace, status_code=201, summary="Add a Not Included item")
def create_exclusion(project_id: int, req: ExclusionCreate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    add_exclusion(db, user, project, req.text, req.source)
    db.commit()
    return workspace(db, project)


@router.patch("/projects/{project_id}/exclusions/{exclusion_id}", response_model=Workspace, summary="Edit a Not Included item")
def patch_exclusion(project_id: int, exclusion_id: int, req: ExclusionPatch, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    edit_exclusion(db, user, project, exclusion_id, req.text, delete=False)
    db.commit()
    return workspace(db, project)


@router.delete("/projects/{project_id}/exclusions/{exclusion_id}", response_model=Workspace, summary="Delete a Not Included item")
def delete_exclusion(project_id: int, exclusion_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    edit_exclusion(db, user, project, exclusion_id, None, delete=True)
    db.commit()
    return workspace(db, project)
