"""Shared service helpers: access control, audit, decision updates with history, brief versions,
question rounds and serialisation. Callers own the transaction (commit once per request)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..engine.missing import compute_readiness, generate_questions, is_open, missing_information
from ..errors import not_found
from ..models import (
    Approval, AuditEvent, BriefVersion, Decision, DecisionHistory, Exclusion, Message, Project,
    Question, QuestionRound, ReplyProposal, ScopeFinding, User,
)
from ..registry.templates import TEMPLATES_BY_ID

MAX_QUESTIONS = 5


def now() -> datetime:
    return datetime.now(timezone.utc)


# ------------------------------------------------------------------ access

def get_project(db: Session, user: User, project_id: int) -> Project:
    p = db.get(Project, project_id)
    if p is None or p.owner_id != user.id:  # other users' projects look identical to missing ones
        raise not_found("Project")
    return p


# ------------------------------------------------------------------ audit

def audit(db: Session, project: Project | None, user: User | None, actor: str, event_type: str,
          summary: str, data: dict[str, Any] | None = None) -> AuditEvent:
    ev = AuditEvent(project_id=project.id if project else None, user_id=user.id if user else None,
                    actor=actor, event_type=event_type, summary=summary, data=data or {})
    db.add(ev)
    return ev


# ------------------------------------------------------------------ decisions

def decisions_for(db: Session, project: Project) -> list[Decision]:
    rows = db.scalars(select(Decision).where(Decision.project_id == project.id).order_by(Decision.id)).all()
    return list(rows)


def display_value(d: Decision) -> str | None:
    if d.value:
        return d.value
    if d.status == "confirmed" and d.quote:
        return d.quote
    return None


def set_decision(db: Session, d: Decision, *, user: User | None, actor: str, reason: str,
                 status: str | None = None, value: str | None = ..., quote: str | None = ...,
                 quote_start: int | None = None, quote_end: int | None = None,
                 source_message_id: int | None = ..., origin: str | None = None,
                 flags: list | None = None, explanation: str | None = None) -> bool:
    """Apply a change and write DecisionHistory. Returns True if anything changed."""
    before_status, before_value = d.status, display_value(d)
    changed = False
    if status is not None and status != d.status:
        d.status, changed = status, True
        d.applicable = status != "not_applicable"
    if value is not ...:
        if value != d.value:
            d.value, changed = value, True
    if quote is not ...:
        if quote != d.quote:
            changed = True
        d.quote, d.quote_start, d.quote_end = quote, quote_start, quote_end
    if source_message_id is not ...:
        d.source_message_id = source_message_id
    if origin is not None:
        d.origin = origin
    if flags is not None:
        d.flags = flags
    if explanation is not None:
        d.reason = explanation
    if not changed:
        return False
    d.version += 1
    d.updated_at = now()
    if d.status == "confirmed":
        d.confirmed_at = now()
    db.add(DecisionHistory(project_id=d.project_id, decision_id=d.id, version=d.version,
                           status_before=before_status, status_after=d.status,
                           value_before=before_value, value_after=display_value(d),
                           actor=actor, user_id=user.id if user else None, reason=reason))
    return True


# ------------------------------------------------------------------ brief versions

def brief_snapshot(db: Session, project: Project) -> dict[str, Any]:
    ds = decisions_for(db, project)
    excl = db.scalars(select(Exclusion).where(Exclusion.project_id == project.id, Exclusion.deleted.is_(False))).all()
    return {
        "project_type": project.project_type,
        "decisions": [
            {"decision_id": d.key, "label": d.label, "status": d.status, "value": display_value(d),
             "quote": d.quote, "version": d.version, "removed": d.removed}
            for d in ds
        ],
        "exclusions": [e.text for e in excl],
    }


def record_brief_version(db: Session, project: Project, user: User | None, reason: str) -> int:
    db.flush()
    project.brief_version += 1
    db.add(BriefVersion(project_id=project.id, version=project.brief_version, reason=reason,
                        snapshot=brief_snapshot(db, project), user_id=user.id if user else None))
    return project.brief_version


# ------------------------------------------------------------------ question rounds

def latest_round(db: Session, project: Project, status: str | None = None) -> QuestionRound | None:
    q = select(QuestionRound).where(QuestionRound.project_id == project.id)
    if status:
        q = q.where(QuestionRound.status == status)
    else:
        q = q.where(QuestionRound.status != "superseded")
    return db.scalars(q.order_by(QuestionRound.id.desc()).limit(1)).first()


def _owner_policy(db: Session, owner_id: int) -> dict[str, Any]:
    from ..engine.policy import DEFAULT_POLICY
    from ..models import PolicySettings
    row = db.scalar(select(PolicySettings).where(PolicySettings.owner_id == owner_id))
    return row.policy if row is not None and isinstance(row.policy, dict) else DEFAULT_POLICY


def regenerate_questions(db: Session, project: Project, *, force: bool = False) -> QuestionRound | None:
    """Create a fresh draft round from the current open items. An existing draft round is replaced
    only if it has no user edits (or force=True); sent rounds are never touched."""
    db.flush()
    current = latest_round(db, project)
    if current and current.status == "draft":
        has_edits = any(q.edited or q.source in ("scope", "custom") for q in current.questions)
        if has_edits and not force:
            return current
        current.status = "superseded"
    cands = generate_questions(decisions_for(db, project), max_questions=MAX_QUESTIONS, policy=_owner_policy(db, project.owner_id))
    rnd = QuestionRound(project_id=project.id, status="draft")
    db.add(rnd)
    db.flush()
    for i, c in enumerate(cands, start=1):
        db.add(Question(round_id=rnd.id, project_id=project.id, bank_id=c.bank_id, position=i, text=c.text,
                        original_text=c.text, closes=c.closes, options=c.options, selected=True,
                        source=c.source, score=c.score))
    db.flush()
    db.refresh(rnd)
    return rnd


# ------------------------------------------------------------------ serialisation

def ser_decision(d: Decision) -> dict[str, Any]:
    gate_state = "passing" if d.status in ("confirmed", "not_applicable") else ("warning" if d.gate == "neither" else "blocking")
    return {
        "decision_id": d.key, "kind": d.kind, "source": d.source, "label": d.label,
        "description": d.description, "category": d.category, "status": d.status,
        "current_value": display_value(d), "user_value": d.value, "quote": d.quote,
        "start": d.quote_start, "end": d.quote_end, "source_message_id": d.source_message_id,
        "reason": d.reason, "flags": d.flags or [], "origin": d.origin, "edited": d.origin == "edit",
        "gate": d.gate, "gate_state": gate_state, "weight": d.weight, "priority": d.priority,
        "blocking": d.blocking, "applicable": d.status != "not_applicable", "removed": d.removed,
        "suggested_question": d.suggested_question, "version": d.version,
        "updated_at": d.updated_at.isoformat() if d.updated_at else None,
        "confirmed_at": d.confirmed_at.isoformat() if d.confirmed_at else None,
    }


def ser_round(rnd: QuestionRound | None, open_keys: set[str]) -> dict[str, Any] | None:
    if rnd is None:
        return None
    return {
        "id": rnd.id, "status": rnd.status, "created_at": rnd.created_at.isoformat(),
        "sent_at": rnd.sent_at.isoformat() if rnd.sent_at else None,
        "questions": [
            {"id": q.id, "n": q.position, "text": q.text, "original_text": q.original_text, "closes": q.closes,
             "options": q.options, "selected": q.selected, "edited": q.edited, "source": q.source, "score": q.score,
             "stale": bool(q.closes) and not any(k in open_keys for k in q.closes) and q.source != "scope"}
            for q in rnd.questions
        ],
    }


def ser_message(m: Message) -> dict[str, Any]:
    return {"id": m.id, "kind": m.kind, "masked_text": m.masked_text, "raw_text": m.raw_text,
            "mask_map": m.mask_map or {}, "created_at": m.created_at.isoformat()}


def ser_finding(f: ScopeFinding) -> dict[str, Any]:
    return {"id": f.id, "message_id": f.message_id, "kind": f.kind, "decision_id": f.decision_key, "quote": f.quote,
            "start": f.quote_start, "end": f.quote_end, "brief_value": f.brief_value, "severity": f.severity,
            "hedged": f.hedged, "explanation": f.explanation, "source": f.source, "status": f.status,
            "exclusion_id": f.exclusion_id, "created_at": f.created_at.isoformat(),
            "action_at": f.action_at.isoformat() if f.action_at else None}


def ser_proposal(p: ReplyProposal) -> dict[str, Any]:
    return {"id": p.id, "message_id": p.message_id, "decision_id": p.decision_key, "quote": p.quote,
            "start": p.quote_start, "end": p.quote_end, "proposed_status": p.proposed_status,
            "reason": p.reason, "question_n": p.question_n, "state": p.state, "source": p.source,
            "created_at": p.created_at.isoformat()}


def ser_approval(a: Approval, project: Project | None = None) -> dict[str, Any]:
    out = {"id": a.id, "project_id": a.project_id, "draft_id": a.draft_id, "channel": a.channel, "subject": a.subject,
           "tone": a.tone, "final_text": a.final_text, "edited": a.edited, "policy": a.policy, "status": a.status,
           "created_at": a.created_at.isoformat(), "decided_at": a.decided_at.isoformat() if a.decided_at else None}
    if project is not None:
        out["project_name"] = project.name
        out["client_name"] = project.client.name if project.client else None
        out["recipient"] = project.client.contact_email if project.client else None
    return out


def project_status_label(db: Session, project: Project, readiness, pending_proposals: int) -> str:
    if project.analysis_status == "failed":
        return "Analysis failed"
    if project.analysis_status != "done":
        return "Not analysed"
    if pending_proposals:
        return "Reply to review"
    sent = latest_round(db, project, "sent")
    latest = latest_round(db, project)
    if readiness.ready_to_build:
        return "Ready to build"
    if readiness.ready_to_quote:
        return "Ready to quote"
    if sent is not None and latest is not None and latest.id == sent.id:
        return "Waiting for reply"
    return "Questions ready"


def workspace(db: Session, project: Project) -> dict[str, Any]:
    db.flush()
    ds = decisions_for(db, project)
    readiness = compute_readiness(ds)
    open_keys = {d.key for d in ds if is_open(d)}
    msgs = db.scalars(select(Message).where(Message.project_id == project.id).order_by(Message.id)).all()
    proposals = db.scalars(select(ReplyProposal).where(ReplyProposal.project_id == project.id).order_by(ReplyProposal.id)).all()
    findings = db.scalars(select(ScopeFinding).where(ScopeFinding.project_id == project.id).order_by(ScopeFinding.id.desc())).all()
    excl = db.scalars(select(Exclusion).where(Exclusion.project_id == project.id, Exclusion.deleted.is_(False)).order_by(Exclusion.id)).all()
    approvals = db.scalars(select(Approval).where(Approval.project_id == project.id).order_by(Approval.id.desc())).all()
    pending = sum(1 for p in proposals if p.state == "pending")
    tpl = TEMPLATES_BY_ID.get(project.project_type or "")
    sugg = TEMPLATES_BY_ID.get(project.suggested_project_type or "")
    return {
        "project": {
            "id": project.id, "name": project.name, "channel": project.channel,
            "thread_subject": project.thread_subject, "signature": project.signature,
            "project_type": project.project_type, "project_type_label": tpl.label if tpl else None,
            "suggested_project_type": project.suggested_project_type,
            "suggested_project_type_label": sugg.label if sugg else None,
            "status_label": project_status_label(db, project, readiness, pending),
            "brief_version": project.brief_version,
            "created_at": project.created_at.isoformat(), "updated_at": project.updated_at.isoformat(),
        },
        "client": {"id": project.client.id, "name": project.client.name, "business": project.client.business,
                   "contact_email": project.client.contact_email},
        "analysis": {
            "status": project.analysis_status, "mode": project.analysis_mode, "error": project.analysis_error,
            "injection_suspected": project.injection_suspected, "vague_terms": project.vague_terms or [],
            "verification": project.verification or {},
        },
        "messages": [ser_message(m) for m in msgs],
        "decisions": [ser_decision(d) for d in ds if not d.removed],
        "readiness": {"ready_to_quote": readiness.ready_to_quote, "ready_to_build": readiness.ready_to_build,
                      "blocking_quote_ids": readiness.blocking_quote_ids, "blocking_build_ids": readiness.blocking_build_ids,
                      "counts": readiness.counts},
        "missing": missing_information(ds),
        "question_round": ser_round(latest_round(db, project), open_keys),
        "proposals": [ser_proposal(p) for p in proposals],
        "findings": [ser_finding(f) for f in findings],
        "exclusions": [{"id": e.id, "text": e.text, "source": e.source} for e in excl],
        "approvals": [ser_approval(a, project) for a in approvals],
    }
