"""Client reply flow: Reply Matcher -> Evidence validation -> open-decision matching -> new scope
-> PROPOSED updates (never applied automatically) -> user review -> Missing Information recalculates.
No separate Scope Guard model call is made for a reply: Reply Matcher returns new_scope directly."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..engine.classify import classify
from ..engine.missing import is_open
from ..engine.privacy import mask_text
from ..engine.reply import MatchResult, RoundQuestion, match_rules, numbered_segments
from ..engine.scope import dedupe, explanation, severity
from ..errors import AppError
from ..llm.clarify import propose_matches
from ..llm.client import LLMRefused, LLMUnavailable, get_provider
from ..llm.structured import LLMOutputInvalid
from ..models import Message, Project, ReplyProposal, ScopeFinding, User
from .analysis import names_for, request_message, validate_text
from .common import audit, decisions_for, display_value, latest_round, now, record_brief_version, regenerate_questions, set_decision


def _round_questions(db: Session, project: Project) -> list[RoundQuestion]:
    rnd = latest_round(db, project, "sent") or latest_round(db, project)
    if rnd is None:
        return []
    # Numbering is the persisted order of the questions that were selected (as sent).
    selected = [q for q in rnd.questions if q.selected]
    return [RoundQuestion(n=i, closes=list(q.closes), text=q.text) for i, q in enumerate(selected, start=1)]


def _cross_check_numbering(res: MatchResult, reply: str, rqs: list[RoundQuestion]) -> None:
    """If an AI match quote sits inside numbered answer n, it must belong to a decision that
    question n closes. Otherwise it is moved to unresolved (never forced into a decision)."""
    segs = numbered_segments(reply)
    by_n = {q.n: q for q in rqs}
    if not segs:
        return
    keep = []
    for m in res.matches:
        seg_n = next((n for n, s in segs if s.start <= m["start"] and m["end"] <= s.end), None)
        if seg_n is not None:
            m["question_n"] = seg_n
            q = by_n.get(seg_n)
            if q is not None and q.closes and m["decision_id"] not in q.closes:
                res.unresolved.append({**m, "reason": f"Answer {seg_n} belongs to a different question."})
                continue
        keep.append(m)
    res.matches = keep


def process_reply(db: Session, user: User, project: Project, reply_text: str, *, mode: str = "auto") -> dict:
    if project.analysis_status != "done":
        raise AppError(409, "NOT_ANALYSED", "Analyse the original request first.")
    text = validate_text(reply_text, "Reply")
    masked = mask_text(text, names=names_for(project))
    msg = Message(project_id=project.id, kind="reply", raw_text=text, masked_text=masked.masked, mask_map=masked.mapping)
    db.add(msg)
    db.flush()
    audit(db, project, user, "user", "reply_received", "Client reply saved.", {"message_id": msg.id})

    ds = decisions_for(db, project)
    open_items = [(d.key, d.label) for d in ds if is_open(d)]
    open_keys = {k for k, _ in open_items}
    rqs = _round_questions(db, project)
    provider = None if mode == "rules_only" else get_provider()
    stats = {"proposed": 0, "failed": 0, "repaired": False}
    if provider is not None:
        try:
            res, stats = propose_matches(provider, original_masked=request_message(db, project).masked_text,
                                         reply_masked=masked.masked, open_items=open_items, round_questions=rqs)
        except (LLMUnavailable, LLMRefused, LLMOutputInvalid) as exc:
            audit(db, project, user, "ai", "reply_match_failed",
                  "AI reply matching failed. Reply preserved; decisions left unresolved.", {"error": str(exc), "message_id": msg.id})
            db.commit()
            raise AppError(503, "AI_UNAVAILABLE",
                           f"AI reply matching failed: {exc} The reply was saved and no decisions changed. "
                           "Retry, or use rules-only matching.",
                           details={"message_id": msg.id, "reason": str(exc)})
        _cross_check_numbering(res, masked.masked, rqs)
        source, mode_used = "ai", "ai"
    else:
        res = match_rules(masked.masked, open_keys, rqs)
        source, mode_used = "rule", "rules_only"

    labels = {d.key: d.label for d in ds}
    created = []
    for m in res.matches:
        c = classify(m["decision_id"], labels.get(m["decision_id"], m["decision_id"]), m["quote"], m["start"])
        p = ReplyProposal(project_id=project.id, message_id=msg.id, decision_key=m["decision_id"], quote=m["quote"],
                          quote_start=m["start"], quote_end=m["end"], proposed_status=c.status, reason=c.reason,
                          question_n=m.get("question_n"), state="pending", source=source)
        db.add(p)
        created.append(p)
    for u in res.unresolved:
        db.add(ReplyProposal(project_id=project.id, message_id=msg.id, decision_key=u["decision_id"], quote=u.get("quote"),
                             quote_start=u.get("start"), quote_end=u.get("end"), proposed_status="unclear",
                             reason=u["reason"], question_n=u.get("question_n"), state="unresolved", source=source))

    # New scope from the reply becomes Scope findings (low severity when hedged), never decisions.
    existing = {f.quote for f in db.scalars(select(ScopeFinding).where(ScopeFinding.project_id == project.id)).all()}
    confirmed_values = [display_value(d) or "" for d in ds if d.status == "confirmed"]
    scope_items = [{"kind": "new", "decision_id": None, "quote": s["quote"], "start": s["start"], "end": s["end"],
                    "source": "reply", "text": s.get("text")} for s in res.new_scope]
    for s in dedupe(scope_items, existing_quotes=existing, confirmed_values=confirmed_values):
        sev, hedged = severity("new", None, s["quote"])
        f = ScopeFinding(project_id=project.id, message_id=msg.id, kind="new", decision_key=None, quote=s["quote"],
                         quote_start=s["start"], quote_end=s["end"], brief_value=None, severity=sev, hedged=hedged,
                         explanation=explanation("new"), source="reply")
        db.add(f)
        audit(db, project, None, "ai" if source == "ai" else "system", "scope_finding",
              f"New scope in reply ({sev}): \"{s['quote']}\"", {"kind": "new", "severity": sev})
    db.flush()
    matched_keys = {m["decision_id"] for m in res.matches} | {u["decision_id"] for u in res.unresolved}
    audit(db, project, None, "ai" if source == "ai" else "system", "reply_matched",
          f"Reply matched ({'AI' if source == 'ai' else 'rules only'}): {len(res.matches)} proposed updates, "
          f"{len(res.unresolved)} unresolved, {len(res.new_scope)} new-scope items. Awaiting your review.",
          {"message_id": msg.id, "mode": mode_used, "stats": stats})
    return {"message_id": msg.id, "mode": mode_used, "verification": stats,
            "unanswered": [k for k, _ in open_items if k not in matched_keys]}


def apply_proposals(db: Session, user: User, project: Project, proposal_ids: list[int]) -> dict:
    applied, stale = [], []
    by_key = {d.key: d for d in decisions_for(db, project)}
    for pid in proposal_ids:
        p = db.get(ReplyProposal, pid)
        if p is None or p.project_id != project.id:
            raise AppError(404, "NOT_FOUND", "Proposal not found.")
        if p.state != "pending":
            continue
        d = by_key.get(p.decision_key)
        if d is None or not is_open(d):
            # Never overwrite a value that became confirmed/edited meanwhile.
            p.state, p.resolved_at = "rejected", now()
            p.reason = (p.reason + " Skipped: the decision is no longer open.").strip()
            stale.append(p.decision_key)
            continue
        # Flags must describe the NEW evidence; the request's old vague/hedge flags no longer apply.
        new_flags = classify(d.key, d.label, p.quote or "", p.quote_start).flags
        set_decision(db, d, user=user, actor="user_accepted_ai" if p.source == "ai" else "user_accepted_rule",
                     reason="Accepted from client reply", status=p.proposed_status, quote=p.quote,
                     quote_start=p.quote_start, quote_end=p.quote_end, source_message_id=p.message_id,
                     origin="reply", flags=new_flags, explanation=p.reason)
        p.state, p.resolved_at = "applied", now()
        applied.append(p.decision_key)
        audit(db, project, user, "user", "proposal_applied", f"Applied reply evidence to {d.label}: \"{p.quote}\" ({p.proposed_status}).",
              {"decision_id": d.key, "proposal_id": p.id, "source": p.source})
    if applied:
        record_brief_version(db, project, user, "Reply evidence applied")
        regenerate_questions(db, project)
    return {"applied": applied, "skipped": stale}


def reject_proposal(db: Session, user: User, project: Project, proposal_id: int) -> None:
    p = db.get(ReplyProposal, proposal_id)
    if p is None or p.project_id != project.id:
        raise AppError(404, "NOT_FOUND", "Proposal not found.")
    if p.state not in ("pending", "unresolved"):
        return
    p.state, p.resolved_at = "rejected", now()
    audit(db, project, user, "user", "proposal_rejected", f"Rejected proposed update for {p.decision_key}.", {"proposal_id": p.id})
