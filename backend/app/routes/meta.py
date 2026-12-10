from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..auth import current_user
from ..db import get_db
from ..llm.client import provider_status
from ..models import User
from ..registry.copy import FALLBACK_COPY_STATUS, SUGGESTED_DEFAULT_EXCLUSIONS
from ..registry.decisions import DECISIONS
from ..registry.templates import TEMPLATES
from ..services.brief import dashboard

router = APIRouter(prefix="/api", tags=["Meta"])


@router.get("/health", summary="Liveness, database and AI-mode check")
def health(db: Session = Depends(get_db)) -> dict[str, Any]:
    db.execute(text("SELECT 1"))
    return {"ok": True, "database": "ok", "ai": provider_status()}


@router.get("/registry", summary="Canonical decisions, project templates and suggested exclusions")
def registry(_user: User = Depends(current_user)) -> dict[str, Any]:
    return {
        "decisions": [{"id": d.id, "label": d.label, "description": d.description, "gate": d.gate, "weight": d.weight}
                      for d in DECISIONS],
        "project_types": [{"id": t.id, "label": t.label, "items": [i.label for i in t.items]} for t in TEMPLATES],
        "suggested_exclusions": list(SUGGESTED_DEFAULT_EXCLUSIONS),
        "suggested_exclusions_status": FALLBACK_COPY_STATUS,
    }


@router.get("/dashboard", summary="Projects, pending clarifications, approvals and recent findings")
def get_dashboard(db: Session = Depends(get_db), user: User = Depends(current_user)) -> dict[str, Any]:
    return dashboard(db, user)


@router.get("/me", summary="Current user")
def me(user: User = Depends(current_user)) -> dict[str, Any]:
    return {"id": user.id, "display_name": user.display_name}
