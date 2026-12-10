"""Later client message flow: deterministic comparison -> Scope Guard (semantic cases) -> Evidence Lock
-> code severity -> finding cards -> user action -> audit. Findings never modify decisions."""
from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..engine.privacy import mask_text
from ..engine.scope import ConfirmedValue, dedupe, deterministic_findings, explanation, heuristic_new_findings, severity
from ..errors import AppError
from ..llm.client import LLMRefused, LLMUnavailable, get_provider
from ..llm.scope import propose_scope_findings
from ..llm.structured import LLMOutputInvalid
from ..models import Exclusion, Message, Project, ScopeFinding, User
from ..registry.decisions import DECISIONS_BY_ID
from ..registry.question_bank import SCOPE_CONFIRM_TEMPLATE
from .analysis import add_custom_question, names_for, validate_text
from .common import audit, decisions_for, display_value, now, record_brief_version, regenerate_questions, set_decision


def _exclusions(db: Session, project: Project) -> list[Exclusion]:
    return list(db.scalars(select(Exclusion).where(Exclusion.project_id == project.id, Exclusion.deleted.is_(False))).all())


def _match_exclusion(quote: str, excl: list[Exclusion]) -> Exclusion | None:
    for e in excl:
        words = [w for w in re.findall(r"[a-z]+", e.text.lower()) if len(w) >= 3][:2]
        if any(re.search(rf"\b{re.escape(w)}s?\b", quote, re.IGNORECASE) for w in words):
            return e
    return None


def scope_check(db: Session, user: User, project: Project, text: str) -> dict:
    if project.analysis_status != "done":
        raise AppError(409, "NOT_ANALYSED", "Analyse the original request first.")
    text = validate_text(text)
    masked = mask_text(text, names=names_for(project))
    msg = Message(project_id=project.id, kind="later", raw_text=text, masked_text=masked.masked, mask_map=masked.mapping)
    db.add(msg)
    db.flush()
    audit(db, project, user, "user", "later_message_received", "Later client message saved for scope check.", {"message_id": msg.id})

    ds = decisions_for(db, project)
    by_key = {d.key: d for d in ds}
    confirmed = [d for d in ds if d.status == "confirmed" and not d.removed]
    excl = _exclusions(db, project)
    cvs = [ConfirmedValue(d.key, d.label, DECISIONS_BY_ID[d.key].value_kind if d.key in DECISIONS_BY_ID else "text",
                          display_value(d) or "") for d in confirmed]

    # 1) Deterministic comparison first.
    findings = deterministic_findings(masked.masked, cvs, [(e.id, e.text) for e in excl])

    # 2) Semantic cases via Scope Guard (or rules-only heuristic).
    semantic = {"status": "ai", "reason": None}
    provider = get_provider()
    if provider is not None:
        try:
            ai, stats = propose_scope_findings(
                provider, message_masked=masked.masked,
                confirmed=[{"decision_id": d.key, "label": d.label, "value": display_value(d)} for d in confirmed],
                exclusions=[e.text for e in excl], known_ids=set(by_key))
            semantic["verification"] = stats
            findings.extend(ai)
        except (LLMUnavailable, LLMRefused, LLMOutputInvalid) as exc:
            semantic = {"status": "unavailable", "reason": str(exc)}
            audit(db, project, None, "ai", "scope_guard_failed", "Semantic scope analysis unavailable; deterministic findings only.",
                  {"error": str(exc)})
    else:
        semantic = {"status": "rules_only", "reason": "No AI provider configured; keyword heuristic used."}
        confirmed_text = " ".join(cv.text for cv in cvs)
        findings.extend(heuristic_new_findings(masked.masked, confirmed_text))

    # 3) Normalise kinds against stored state (engine, not model, decides).
    for f in findings:
        if f["kind"] == "excluded" and not f.get("exclusion_id"):
            e = _match_exclusion(f["quote"], excl)
            if e:
                f["exclusion_id"] = e.id
            else:
                f["kind"] = "new"
        if f["kind"] in ("changed", "contradiction"):
            d = by_key.get(f["decision_id"] or "")
            if d is None or d.status != "confirmed":
                f["kind"] = "new"  # nothing confirmed to change
        if f["kind"] == "new" and f.get("decision_id") is None:
            f["decision_id"] = None

    existing = {f.quote for f in db.scalars(select(ScopeFinding).where(ScopeFinding.project_id == project.id)).all()}
    kept = dedupe(findings, existing_quotes=existing, confirmed_values=[cv.text for cv in cvs])

    out = []
    excl_by_id = {e.id: e for e in excl}
    for f in kept:
        sev, hedged = severity(f["kind"], f.get("decision_id"), f["quote"])
        d = by_key.get(f.get("decision_id") or "")
        if f["kind"] == "excluded":
            brief_value = f"Not included: {excl_by_id[f['exclusion_id']].text}" if f.get("exclusion_id") in excl_by_id else None
        else:
            brief_value = display_value(d) if d is not None and d.status == "confirmed" else None  # always from the stored brief
        row = ScopeFinding(project_id=project.id, message_id=msg.id, kind=f["kind"], decision_key=f.get("decision_id"),
                           quote=f["quote"], quote_start=f["start"], quote_end=f["end"], brief_value=brief_value,
                           exclusion_id=f.get("exclusion_id"), severity=sev, hedged=hedged,
                           explanation=explanation(f["kind"]), source=f["source"])
        db.add(row)
        out.append(row)
        audit(db, project, None, "ai" if f["source"] == "ai" else "system", "scope_finding",
              f"Scope finding ({f['kind']}, {sev}): \"{f['quote']}\"",
              {"kind": f["kind"], "decision_id": f.get("decision_id"), "severity": sev, "brief_value": brief_value, "source": f["source"]})
    db.flush()
    return {"message_id": msg.id, "semantic": semantic, "finding_ids": [r.id for r in out]}


def finding_action(db: Session, user: User, project: Project, finding_id: int, *, action: str, confirm: bool,
                   decision_id: str | None, value: str | None) -> dict:
    f = db.get(ScopeFinding, finding_id)
    if f is None or f.project_id != project.id:
        raise AppError(404, "NOT_FOUND", "Finding not found.")
    if f.status in ("added", "ignored"):
        raise AppError(409, "ALREADY_RESOLVED", f"This finding was already {f.status}.")
    result: dict = {}
    if action == "ask":
        text = SCOPE_CONFIRM_TEMPLATE.format(quote=f.quote)
        q = add_custom_question(db, user, project, text, closes=[f.decision_key] if f.decision_key else [], source="scope")
        f.status = "asked"
        result["question_id"] = q.id
        audit(db, project, user, "user", "scope_ask", f"Added a confirmation question for \"{f.quote}\".", {"finding_id": f.id})
    elif action == "add":
        if not confirm:
            raise AppError(400, "CONFIRMATION_REQUIRED", "Confirm before adding this to the brief.")
        key = decision_id or f.decision_key
        if not key:
            raise AppError(400, "DECISION_REQUIRED", "Choose which brief item this updates.")
        if not value or not value.strip():
            raise AppError(400, "VALUE_REQUIRED", "Enter the new brief value.")
        d = next((x for x in decisions_for(db, project) if x.key == key), None)
        if d is None:
            raise AppError(404, "NOT_FOUND", "Decision not found.")
        before = display_value(d)
        set_decision(db, d, user=user, actor="user", reason=f"Scope change approved by you (finding #{f.id})",
                     status="confirmed", value=value.strip(), origin="scope",
                     explanation=f"Updated from a scope finding you approved: \"{f.quote}\".")
        f.status = "added"
        record_brief_version(db, project, user, "Scope change approved")
        regenerate_questions(db, project)
        audit(db, project, user, "user", "scope_added", f"{d.label} updated from scope finding: \"{before}\" -> \"{value.strip()}\".",
              {"finding_id": f.id, "decision_id": key, "before": before, "after": value.strip()})
    elif action == "ignore":
        f.status = "ignored"
        audit(db, project, user, "user", "scope_ignored", f"Ignored scope finding: \"{f.quote}\".", {"finding_id": f.id})
    else:
        raise AppError(400, "INVALID_ACTION", "Action must be ask, add or ignore.")
    f.action_by, f.action_at = user.id, now()
    return result


# ------------------------------------------------------------------ exclusions (Not Included list)

def add_exclusion(db: Session, user: User, project: Project, text: str, source: str = "user") -> Exclusion:
    t = text.strip()
    if not t:
        raise AppError(400, "EMPTY_INPUT", "Exclusion text is empty.")
    if any(e.text.lower() == t.lower() for e in _exclusions(db, project)):
        raise AppError(409, "DUPLICATE", "That exclusion is already on the list.")
    e = Exclusion(project_id=project.id, text=t[:300], source=source if source in ("user", "suggested_default") else "user")
    db.add(e)
    db.flush()
    audit(db, project, user, "user", "exclusion_added", f"Not Included: added \"{e.text}\".", {"exclusion_id": e.id})
    record_brief_version(db, project, user, "Exclusions changed")
    return e


def edit_exclusion(db: Session, user: User, project: Project, exclusion_id: int, text: str | None, delete: bool) -> None:
    e = db.get(Exclusion, exclusion_id)
    if e is None or e.project_id != project.id or e.deleted:
        raise AppError(404, "NOT_FOUND", "Exclusion not found.")
    if delete:
        e.deleted = True
        audit(db, project, user, "user", "exclusion_deleted", f"Not Included: removed \"{e.text}\".", {"exclusion_id": e.id})
    else:
        t = (text or "").strip()
        if not t:
            raise AppError(400, "EMPTY_INPUT", "Exclusion text is empty.")
        old, e.text = e.text, t[:300]
        e.source = "user"
        audit(db, project, user, "user", "exclusion_edited", f"Not Included: \"{old}\" -> \"{e.text}\".", {"exclusion_id": e.id})
    record_brief_version(db, project, user, "Exclusions changed")
