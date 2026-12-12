from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Body, Depends
from sqlalchemy.orm import Session

from ..auth import current_user
from ..db import get_db
from ..engine.policy import checkMessage
from ..errors import AppError
from ..models import User
from ..ratelimit import ai_rate_limit
from ..schemas.api import PolicyAgentDraftRequest, PolicyAgentDraftResponse, PolicyTestRequest
from ..services.policy import (
    get_policy, import_legacy_history, policy_history, restore_policy, save_policy, validate_policy,
)
from ..services.policy_agent import run_policy_agent

router = APIRouter(prefix="/api", tags=["Policy & guardrails"])


def _policy_out(row) -> dict[str, Any]:
    return {"policy": row.policy, "legacy_daily_cap": row.legacy_daily_cap}


@router.get("/policy", summary="Current account policy")
def read_policy(db: Session = Depends(get_db), user: User = Depends(current_user)):
    row = get_policy(db, user)
    db.commit()
    return _policy_out(row)


@router.put("/policy", summary="Save a validated policy and create a version")
def write_policy(
    payload: dict[str, Any] = Body(...),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    incoming = payload.get("policy", payload)
    if not isinstance(incoming, dict):
        raise AppError(400, "INVALID_POLICY", "Policy must be a JSON object.")
    row = save_policy(db, user, incoming)
    db.commit()
    return _policy_out(row)


@router.get("/policy/history", summary="Version history for the account policy")
def read_policy_history(db: Session = Depends(get_db), user: User = Depends(current_user)):
    versions = policy_history(db, user)
    db.commit()
    return {
        "versions": [
            {"version": v.version, "summary": v.summary, "created_at": v.created_at.isoformat(),
             "policy": v.policy, "legacy_daily_cap": v.legacy_daily_cap}
            for v in versions
        ]
    }


@router.post("/policy/history/import", summary="Import browser-stored v1-v3 policy history")
def import_policy_history(
    payload: dict[str, Any] = Body(...),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    versions = payload.get("versions")
    if not isinstance(versions, list):
        raise AppError(400, "INVALID_POLICY_HISTORY", "versions must be a list.")
    imported = import_legacy_history(db, user, versions)
    db.commit()
    return {"imported_versions": imported}


@router.post("/policy/restore", summary="Restore an earlier policy as a new version")
def restore_policy_version(
    payload: dict[str, Any] = Body(...),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    try:
        version = int(payload["version"])
    except (KeyError, TypeError, ValueError):
        raise AppError(400, "INVALID_POLICY_VERSION", "version must be an integer.")
    row = restore_policy(db, user, version)
    db.commit()
    return _policy_out(row)


@router.post("/policy/test", summary="Test a draft message with the same guardrails as the agent")
def test_policy(
    req: PolicyTestRequest,
    db: Session = Depends(get_db),
    user: User = Depends(ai_rate_limit),
):
    if req.policy is None:
        policy, _ = validate_policy(get_policy(db, user).policy)
    else:
        policy, _ = validate_policy(req.policy)
    verdict = checkMessage(req.message, policy, {"thread": req.thread, "channel": req.channel})
    db.commit()
    return verdict


@router.post("/agent/draft", response_model=PolicyAgentDraftResponse,
             summary="Extract a brief and draft policy-controlled clarification questions")
def create_policy_agent_draft(
    req: PolicyAgentDraftRequest,
    db: Session = Depends(get_db),
    user: User = Depends(ai_rate_limit),
):
    thread = [item.model_dump(by_alias=True) for item in req.thread]
    response = run_policy_agent(
        db, user, channel=req.channel,
        client=req.client.model_dump(),
        thread=thread,
        messages_sent_today=req.messages_sent_today,
        followups_sent=req.followups_sent,
        last_client_reply_at=req.last_client_reply_at,
        last_outbound_at=req.last_outbound_at,
        run_at=req.now,
    )
    db.commit()
    return response
