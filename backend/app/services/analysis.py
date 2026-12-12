"""Initial request flow: Extractor -> Evidence validation -> classification -> Missing Information
Engine -> draft brief -> prioritised questions. Plus requirement/decision review and questions."""
from __future__ import annotations

import re
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..engine.classify import classify
from ..engine.evidence import find_vague_terms, injection_suspected, verify_vague_terms
from ..engine.missing import canonical_item_defs, template_item_defs, template_not_applicable
from ..engine.privacy import mask_text
from ..engine.rules_extract import propose_items_rules
from ..errors import AppError
from ..llm.analyse import propose_items
from ..llm.project_type import propose_project_type
from ..llm.client import LLMRefused, LLMUnavailable, get_provider
from ..llm.structured import LLMOutputInvalid
from ..models import Client, Decision, Message, Project, Question, User
from ..registry.templates import TEMPLATES_BY_ID, suggest_project_type
from .common import (
    audit, decisions_for, get_project, latest_round, record_brief_version, regenerate_questions, set_decision,
)

STATUSES = {"missing", "unclear", "confirmed", "not_applicable"}


def validate_text(text: str, what: str = "Message") -> str:
    t = (text or "").strip()
    if not t:
        raise AppError(400, "EMPTY_INPUT", f"{what} is empty. Paste a client message first.")
    limit = get_settings().max_input_chars
    if len(t) > limit:
        raise AppError(400, "INPUT_TOO_LONG", f"{what} is over {limit} characters. Shorten it and try again.")
    if len(t.split()) < 3:
        raise AppError(400, "NOT_A_REQUEST", f"{what} has fewer than 3 words. Add more detail to analyse.")
    return t


def names_for(project: Project) -> list[str]:
    name = (project.client.name or "").strip()
    parts = [name] + ([name.split()[0]] if name else [])
    return [p for p in parts if p]


def create_project(db: Session, user: User, *, client_name: str, business: str, project_name: str | None,
                   channel: str, thread_subject: str | None, text: str, contact_email: str | None = None) -> Project:
    text = validate_text(text)
    client = Client(owner_id=user.id, name=client_name.strip() or "Client", business=business.strip(),
                    contact_email=(contact_email or "").strip()[:255] or None)
    db.add(client)
    db.flush()
    project = Project(owner_id=user.id, client_id=client.id,
                      name=(project_name or "").strip() or f"{client.name} {business or 'project'}".strip(),
                      channel=channel, thread_subject=(thread_subject or None))
    project.client = client
    db.add(project)
    db.flush()
    masked = mask_text(text, names=names_for(project))
    msg = Message(project_id=project.id, kind="request", raw_text=text, masked_text=masked.masked, mask_map=masked.mapping)
    db.add(msg)
    for spec in canonical_item_defs():
        db.add(Decision(project_id=project.id, **spec))
    db.flush()
    audit(db, project, user, "user", "request_received", "Original client request saved.",
          {"message_id": msg.id, "masked_counts": masked.counts})
    return project


def request_message(db: Session, project: Project) -> Message:
    msg = db.scalars(select(Message).where(Message.project_id == project.id, Message.kind == "request")).first()
    if msg is None:
        raise AppError(400, "NO_REQUEST", "This project has no original request.")
    return msg


def run_analysis(db: Session, user: User, project: Project, *, mode: str = "auto") -> None:
    if project.analysis_status == "done":
        raise AppError(409, "ALREADY_ANALYSED", "This request was already analysed. Edit decisions instead.")
    msg = request_message(db, project)
    masked = msg.masked_text
    provider = None if mode == "rules_only" else get_provider()

    verification = {"quotes_proposed": 0, "quotes_verified": 0, "quotes_failed": 0, "repaired": False}
    if provider is not None:
        try:
            prop = propose_items(provider, masked)
        except (LLMUnavailable, LLMRefused, LLMOutputInvalid) as exc:
            project.analysis_status, project.analysis_mode = "failed", "ai"
            project.analysis_error = str(exc) or type(exc).__name__
            audit(db, project, user, "ai", "analysis_failed", "AI analysis failed. Original text preserved; no decisions were created.",
                  {"error": project.analysis_error})
            db.commit()
            raise AppError(503, "AI_UNAVAILABLE",
                           f"AI analysis failed: {project.analysis_error} Your message was saved. "
                           "Retry, or run rules-only analysis.",
                           details={"project_id": project.id, "reason": project.analysis_error})
        items, vague_raw, analysis_mode = prop.items, prop.vague_terms, "ai"
        verification.update(quotes_proposed=prop.proposed, quotes_verified=len(prop.items),
                            quotes_failed=len(prop.failed), repaired=prop.repaired)
        vague_spans, _ = verify_vague_terms(vague_raw, masked)
    else:
        items = []
        for it in propose_items_rules(masked):
            start = masked.find(it["quote"])
            items.append({**it, "start": start, "end": start + len(it["quote"])})
        vague_spans = find_vague_terms(masked)
        analysis_mode = "rules_only"
        verification.update(quotes_proposed=len(items), quotes_verified=len(items))

    by_key = {d.key: d for d in decisions_for(db, project)}
    for it in items:
        d = by_key.get(it["decision_id"])
        if d is None or d.kind != "canonical" or d.origin == "edit":
            continue
        c = classify(d.key, d.label, it["quote"], it["start"])
        # Model/rule evidence can make a decision Confirmed only through code classification.
        set_decision(db, d, user=None, actor="system", reason=f"Extracted from request ({analysis_mode})",
                     status=c.status, quote=it["quote"], quote_start=it["start"], quote_end=it["end"],
                     source_message_id=msg.id, origin="request", flags=c.flags, explanation=c.reason)

    project.analysis_status, project.analysis_mode, project.analysis_error = "done", analysis_mode, None
    project.injection_suspected = injection_suspected(masked)
    project.vague_terms = [{"text": s.text, "start": s.start, "end": s.end} for s in vague_spans]
    project.verification = verification
    # Project-type SUGGESTION (user confirms before any template loads). AI first when available;
    # on AI uncertainty or failure the keyword rule is used and the source is recorded.
    suggested, type_quote, type_source = None, None, "rule"
    if provider is not None:
        try:
            suggested, type_quote = propose_project_type(provider, masked)
            type_source = "ai" if suggested else "rule"
        except (LLMUnavailable, LLMRefused, LLMOutputInvalid) as exc:
            type_source = "rule_fallback"
            audit(db, project, None, "ai", "project_type_ai_failed",
                  "AI project-type suggestion unavailable; keyword suggestion used.", {"error": str(exc)})
    if suggested is None:
        suggested = suggest_project_type(masked)
    project.suggested_project_type = suggested
    verification.update(project_type_source=type_source if suggested else None, project_type_quote=type_quote)
    project.verification = dict(verification)
    project.status = "active"

    record_brief_version(db, project, user, "Initial analysis")
    regenerate_questions(db, project, force=True)
    audit(db, project, user, "ai" if analysis_mode == "ai" else "system", "analysis_completed",
          f"Request analysed ({'AI' if analysis_mode == 'ai' else 'rules only'}): {len(items)} decisions with evidence.",
          {"mode": analysis_mode, "verification": verification, "extracted": [i["decision_id"] for i in items],
           "injection_suspected": project.injection_suspected})


# ------------------------------------------------------------------ project type (templates)

def set_project_type(db: Session, user: User, project: Project, project_type: str | None) -> None:
    if project_type is not None and project_type not in TEMPLATES_BY_ID:
        raise AppError(400, "UNKNOWN_PROJECT_TYPE", "Unknown project type.")
    if project_type == project.project_type:
        return
    old = project.project_type
    project.project_type = project_type
    ds = {d.key: d for d in decisions_for(db, project)}
    wanted = {spec["key"]: spec for spec in template_item_defs(project_type)}
    # Retire untouched items of the previous template; keep anything the user/reply resolved.
    for d in ds.values():
        if d.kind == "template" and d.key not in wanted and not d.removed:
            if d.status in ("missing",) and d.origin == "none":
                d.removed = True
    for key, spec in wanted.items():
        if key in ds:
            ds[key].removed = False
        else:
            db.add(Decision(project_id=project.id, **spec))
    for key in template_not_applicable(project_type):
        d = ds.get(key)
        if d and d.status == "missing":
            set_decision(db, d, user=user, actor="system", reason=f"Not applicable for {TEMPLATES_BY_ID[project_type].label}",
                         status="not_applicable", explanation="Not applicable for this project type (template default).")
    db.flush()
    audit(db, project, user, "user", "project_type_set",
          f"Project type set to {TEMPLATES_BY_ID[project_type].label if project_type else 'none'}.",
          {"from": old, "to": project_type})
    record_brief_version(db, project, user, "Project type changed")
    regenerate_questions(db, project)


# ------------------------------------------------------------------ decision review

def update_decisions(db: Session, user: User, project: Project, updates: list[dict[str, Any]]) -> None:
    by_key = {d.key: d for d in decisions_for(db, project)}
    changed_any = False
    for u in updates:
        d = by_key.get(u["decision_id"])
        if d is None:
            raise AppError(404, "NOT_FOUND", f"Decision '{u['decision_id']}' not found.")
        status = u.get("status")
        if status is not None and status not in STATUSES:
            raise AppError(400, "INVALID_STATUS", f"Invalid status '{status}'.")
        value = u.get("value")
        if value is not None:
            value = value.strip() or None
        for f in ("label", "description", "suggested_question", "priority"):
            if u.get(f) is not None and d.kind != "canonical":
                setattr(d, f, u[f])
        if u.get("removed") is not None:
            if d.kind == "canonical":
                raise AppError(400, "CANNOT_REMOVE", "Canonical decisions cannot be removed. Mark them Not Applicable instead.")
            d.removed = bool(u["removed"])
            audit(db, project, user, "user", "requirement_removed" if d.removed else "requirement_restored",
                  f"{d.label} {'removed from' if d.removed else 'restored to'} the checklist.", {"decision_id": d.key})
            changed_any = True
        if status is None and value is None:
            continue
        target = status or ("confirmed" if value else d.status)
        if target == "confirmed" and not (value or d.value or d.quote):
            raise AppError(400, "VALUE_REQUIRED", f"Add a value before confirming {d.label}.")
        kwargs: dict[str, Any] = {}
        if value is not None:
            kwargs["value"] = value
        reason = {"confirmed": "Confirmed by you.", "not_applicable": "Marked Not Applicable by you.",
                  "missing": "Reopened by you.", "unclear": "Marked Unclear by you."}[target]
        if value:
            reason = "Edited by you."
        changed = set_decision(db, d, user=user, actor="user", reason=reason, status=target,
                               origin="edit" if value else d.origin, explanation=reason, **kwargs)
        if changed:
            changed_any = True
            audit(db, project, user, "user", "decision_updated", f"{d.label}: {target.replace('_', ' ')}"
                  + (f' — "{value}"' if value else ""), {"decision_id": d.key, "status": target, "value": value, "version": d.version})
    if changed_any:
        record_brief_version(db, project, user, "Decisions reviewed")
        regenerate_questions(db, project)


def add_requirement(db: Session, user: User, project: Project, *, label: str, description: str, priority: str,
                    category: str, suggested_question: str | None, blocking: bool) -> Decision:
    if priority not in ("critical", "important", "optional"):
        raise AppError(400, "INVALID_PRIORITY", "Priority must be critical, important or optional.")
    base = re.sub(r"[^a-z0-9]+", "_", label.lower()).strip("_")[:40] or "item"
    existing = {d.key for d in decisions_for(db, project)}
    key, n = f"custom_{base}", 2
    while key in existing:
        key, n = f"custom_{base}_{n}", n + 1
    gate = ("quote" if priority == "critical" else "build") if blocking else "neither"
    d = Decision(project_id=project.id, key=key, kind="custom", source="user_added", label=label.strip(),
                 description=description.strip(), category=category.strip() or "Custom", gate=gate,
                 weight={"critical": 3, "important": 2, "optional": 1}[priority], priority=priority,
                 blocking=blocking, suggested_question=(suggested_question or "").strip() or None)
    db.add(d)
    db.flush()
    audit(db, project, user, "user", "requirement_added", f"Custom requirement added: {d.label}.", {"decision_id": key})
    regenerate_questions(db, project)
    return d


# ------------------------------------------------------------------ questions

def update_questions(db: Session, user: User, project: Project, items: list[dict[str, Any]]) -> None:
    rnd = latest_round(db, project)
    if rnd is None or rnd.status != "draft":
        raise AppError(409, "ROUND_NOT_EDITABLE", "These questions were already sent. Regenerate to start a new round.")
    by_id = {q.id: q for q in rnd.questions}
    for pos, it in enumerate(items, start=1):
        q = by_id.get(it["id"])
        if q is None:
            raise AppError(404, "NOT_FOUND", "Question not found in the current round.")
        q.position = pos
        if it.get("selected") is not None:
            q.selected = bool(it["selected"])
        if it.get("text") is not None:
            text = it["text"].strip()
            if not text:
                raise AppError(400, "EMPTY_QUESTION", "Question text cannot be empty.")
            q.text = text
            q.edited = text != q.original_text
    db.flush()
    audit(db, project, user, "user", "questions_updated", "Clarification questions edited.",
          {"round_id": rnd.id, "selected": [q.id for q in rnd.questions if q.selected]})


def add_custom_question(db: Session, user: User, project: Project, text: str, closes: list[str] | None = None, source: str = "custom") -> Question:
    rnd = latest_round(db, project)
    if rnd is None or rnd.status != "draft":
        rnd = regenerate_questions(db, project, force=True)
        assert rnd is not None
        for q in list(rnd.questions):  # a fresh round for this ask only keeps generated questions unselected
            q.selected = source != "scope"
    pos = max((q.position for q in rnd.questions), default=0) + 1
    q = Question(round_id=rnd.id, project_id=project.id, position=pos, text=text, original_text=text,
                 closes=closes or [], options=[], selected=True, source=source, edited=False)
    db.add(q)
    db.flush()
    return q
