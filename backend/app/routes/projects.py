from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..auth import current_user
from ..db import get_db
from ..engine.missing import missing_information
from ..models import User
from ..schemas.api import (
    BriefOut, CustomQuestion, DecisionsPatch, MissingItemOut, ProjectDeleteOut, ProjectPatch, QuestionsPut,
    QuoteOut, QuoteRequest, RequirementCreate, TimelineEvent, Workspace,
)
from ..services.analysis import add_custom_question, add_requirement, set_project_type, update_decisions, update_questions
from ..services.brief import compose_brief, compose_quote, delete_project, timeline
from ..services.common import audit, decisions_for, get_project, regenerate_questions, workspace

router = APIRouter(prefix="/api/projects", tags=["Projects, brief & requirements"])


@router.get("/{project_id}", response_model=Workspace, summary="Full project workspace")
def get_ws(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return workspace(db, get_project(db, user, project_id))


@router.patch("/{project_id}", response_model=Workspace, summary="Update project settings / confirm project type")
def patch_project(project_id: int, req: ProjectPatch, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    changes = {}
    for field in ("name", "channel", "thread_subject", "signature"):
        val = getattr(req, field)
        if val is not None and val != getattr(project, field):
            setattr(project, field, val.strip() if isinstance(val, str) and field != "signature" else val)
            changes[field] = val if field != "signature" else "(updated)"
    if req.contact_email is not None and req.contact_email.strip() != (project.client.contact_email or ""):
        project.client.contact_email = req.contact_email.strip()[:255] or None
        changes["contact_email"] = "(updated)"
    if changes:
        audit(db, project, user, "user", "project_updated", "Project settings updated.", changes)
    if req.clear_project_type:
        set_project_type(db, user, project, None)
    elif req.project_type is not None:
        set_project_type(db, user, project, req.project_type)
    db.commit()
    return workspace(db, project)


@router.get("/{project_id}/brief", response_model=BriefOut, summary="Current brief (confirmed information only)")
def brief(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return compose_brief(db, get_project(db, user, project_id))


@router.get("/{project_id}/missing", response_model=list[MissingItemOut], summary="Dynamic missing-information checklist")
def missing(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return missing_information(decisions_for(db, get_project(db, user, project_id)))


@router.patch("/{project_id}/decisions", response_model=Workspace, summary="Update reviewed decisions / requirement items")
def patch_decisions(project_id: int, req: DecisionsPatch, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    update_decisions(db, user, project, [u.model_dump() for u in req.updates])
    db.commit()
    return workspace(db, project)


@router.post("/{project_id}/requirements", response_model=Workspace, status_code=201, summary="Add a custom requirement")
def create_requirement(project_id: int, req: RequirementCreate, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    add_requirement(db, user, project, label=req.label, description=req.description, priority=req.priority,
                    category=req.category, suggested_question=req.suggested_question, blocking=req.blocking)
    db.commit()
    return workspace(db, project)


@router.put("/{project_id}/questions", response_model=Workspace, summary="Edit, select and reorder draft questions")
def put_questions(project_id: int, req: QuestionsPut, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    update_questions(db, user, project, [q.model_dump() for q in req.questions])
    db.commit()
    return workspace(db, project)


@router.post("/{project_id}/questions", response_model=Workspace, status_code=201, summary="Add your own question")
def post_question(project_id: int, req: CustomQuestion, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    add_custom_question(db, user, project, req.text.strip())
    audit(db, project, user, "user", "question_added", "Custom question added.", {})
    db.commit()
    return workspace(db, project)


@router.post("/{project_id}/questions/regenerate", response_model=Workspace, summary="Regenerate questions from open items")
def regen(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    regenerate_questions(db, project, force=True)
    audit(db, project, user, "user", "questions_regenerated", "Questions regenerated from open items.", {})
    db.commit()
    return workspace(db, project)


@router.get("/{project_id}/timeline", response_model=list[TimelineEvent], summary="Chronological project history")
def get_timeline(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return timeline(db, get_project(db, user, project_id))


@router.post("/{project_id}/quote", response_model=QuoteOut, summary="Generate a client-ready quote and scope proposal")
def generate_quote(
    project_id: int,
    req: QuoteRequest | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    project = get_project(db, user, project_id)
    body = req or QuoteRequest()
    return compose_quote(
        db,
        user,
        project,
        quoted_amount=body.quoted_amount,
        validity_days=body.validity_days,
        payment_terms=body.payment_terms,
        notes=body.notes,
    )


@router.delete("/{project_id}", response_model=ProjectDeleteOut, summary="Delete a project permanently")
def remove_project(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    project = get_project(db, user, project_id)
    pid = delete_project(db, project)
    return {"deleted": True, "project_id": pid}
