"""Proposal Builder API. Every response is the full, server-computed proposal state."""
from __future__ import annotations

import re
from datetime import date
from decimal import Decimal
from typing import Any, Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from pydantic import Field
from sqlalchemy.orm import Session

from ..auth import current_user
from ..db import get_db
from ..models import User
from ..proposal.pdf import render
from ..schemas.api import Req
from ..services import proposals as svc
from ..services.common import get_project

router = APIRouter(prefix="/api/projects", tags=["Proposal builder"])


class SourceIn(Req):
    decision_id: str = Field(max_length=60)
    label: str | None = Field(default=None, max_length=200)
    quote: str | None = Field(default=None, max_length=2000)


class FeatureIn(Req):
    key: str | None = Field(default=None, max_length=60)
    name: str = Field(default="", max_length=200)
    quantity: int | None = Field(default=None, ge=0, le=500)
    complexity: Literal["low", "medium", "high"] = "medium"
    source: SourceIn | None = None
    custom_hours: Decimal | None = None


class FeaturesPut(Req):
    items: list[FeatureIn] = Field(max_length=100)


class GenerateIn(Req):
    replace_customisations: bool = False


class SettingsPatch(Req):
    hourly_rate: Decimal | None = None
    hours_per_day: Decimal | None = None
    workdays: list[int] | None = Field(default=None, max_length=7)
    start_date: date | None = None
    deadline_date: date | None = None


class TaskIn(Req):
    component: str = Field(max_length=120)
    name: str = Field(max_length=200)
    hours: Decimal


class TaskPatch(Req):
    name: str | None = Field(default=None, max_length=200)
    component: str | None = Field(default=None, max_length=120)
    hours: Decimal | None = None


class ComponentIn(Req):
    name: str = Field(max_length=120)


class ComponentRename(Req):
    old: str = Field(max_length=120)
    new: str = Field(max_length=120)


def _state(db: Session, project) -> dict[str, Any]:
    db.commit()
    return svc.proposal_state(db, project)


@router.get("/{project_id}/proposal", summary="Proposal state: approval, suggestions, breakdown, totals, changes")
def get_state(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return svc.proposal_state(db, get_project(db, user, project_id))


@router.post("/{project_id}/brief/approve", summary="Approve the brief at its current state (must be ready to quote)")
def approve(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.approve_brief(db, user, p)
    return _state(db, p)


@router.put("/{project_id}/proposal/features", summary="Confirm the feature checklist")
def put_features(project_id: int, req: FeaturesPut, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.confirm_features(db, user, p, [i.model_dump() for i in req.items])
    return _state(db, p)


@router.post("/{project_id}/proposal/generate", summary="Generate or regenerate the work breakdown")
def generate(project_id: int, req: GenerateIn | None = None, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.generate(db, user, p, replace_customisations=bool(req and req.replace_customisations))
    return _state(db, p)


@router.patch("/{project_id}/proposal", summary="Update hourly rate and schedule")
def patch_settings(project_id: int, req: SettingsPatch, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.update_settings(db, user, p, req.model_dump(exclude_unset=True))
    return _state(db, p)


@router.post("/{project_id}/proposal/tasks", status_code=201, summary="Add a task manually")
def post_task(project_id: int, req: TaskIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.add_task(db, user, p, req.component, req.name, req.hours)
    return _state(db, p)


@router.patch("/{project_id}/proposal/tasks/{task_id}", summary="Edit a task (marks it manually edited)")
def patch_task(project_id: int, task_id: int, req: TaskPatch, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.edit_task(db, user, p, task_id, req.model_dump(exclude_unset=True))
    return _state(db, p)


@router.delete("/{project_id}/proposal/tasks/{task_id}", summary="Delete a task (it stays deleted on regeneration)")
def remove_task(project_id: int, task_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.delete_task(db, user, p, task_id)
    return _state(db, p)


@router.post("/{project_id}/proposal/components", status_code=201, summary="Add a component")
def post_component(project_id: int, req: ComponentIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.add_component(db, user, p, req.name)
    return _state(db, p)


@router.patch("/{project_id}/proposal/components", summary="Rename a component")
def patch_component(project_id: int, req: ComponentRename, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.rename_component(db, user, p, req.old, req.new)
    return _state(db, p)


@router.delete("/{project_id}/proposal/components", summary="Delete a component and its tasks")
def remove_component(project_id: int, name: str = Query(max_length=120), db: Session = Depends(get_db),
                     user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    svc.delete_component(db, user, p, name)
    return _state(db, p)


@router.get("/{project_id}/proposal/pdf", summary="Download the proposal as PDF (from saved data)",
            response_class=Response, responses={200: {"content": {"application/pdf": {}}}})
def pdf(project_id: int, acknowledge_changes: bool = False, db: Session = Depends(get_db), user: User = Depends(current_user)):
    p = get_project(db, user, project_id)
    ctx = svc.export_context(db, user, p, acknowledge_changes=acknowledge_changes)
    data = render(ctx)
    db.commit()
    slug = re.sub(r"[^a-z0-9]+", "-", p.name.lower()).strip("-") or "project"
    return Response(content=data, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="proposal-{slug}-r{ctx["revision"]}.pdf"'})
