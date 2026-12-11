from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ..db import get_db
from ..errors import AppError
from ..models import User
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
        if req.text is None:
            raise AppError(400, "EMPTY_INPUT", "Message is empty. Paste a client message first.")
        project = create_project(db, user, client_name=req.client_name, business=req.business,
                                 project_name=req.project_name, channel=req.channel,
                                 thread_subject=req.thread_subject, text=req.text)
        db.commit()  # the original request is persisted even if analysis fails next
    run_analysis(db, user, project, mode=req.mode)
    db.commit()
    return workspace(db, project)
