"""Agent 2 — Reply Matcher. Returns matches AND new_scope so no extra Scope Guard call is needed
for the same reply."""
from __future__ import annotations

import json

from ..engine.evidence import is_hedged, locate
from ..engine.reply import MatchResult, RoundQuestion
from ..schemas.agents import ReplyMatcherOutput
from .client import LLMProvider
from .prompts import REPLY_MATCHER_SYSTEM
from .structured import generate


def _validator(reply: str, open_keys: set[str]):
    def validate(out: ReplyMatcherOutput) -> tuple[list[str], list[str]]:
        structural, evidence = [], []
        seen: set[str] = set()
        for i, m in enumerate(out.matches):
            if m.decision_id not in open_keys:
                structural.append(f"matches[{i}].decision_id '{m.decision_id}' is not an open decision")
            if m.decision_id in seen:
                structural.append(f"matches[{i}]: duplicate decision_id '{m.decision_id}'")
            seen.add(m.decision_id)
            if locate(m.quote, reply) is None:
                evidence.append(f"matches[{i}].quote is not an exact substring of the client reply")
        for j, s in enumerate(out.new_scope):
            if locate(s.quote, reply) is None:
                evidence.append(f"new_scope[{j}].quote is not an exact substring of the client reply")
        return structural, evidence
    return validate


def propose_matches(
    provider: LLMProvider,
    *,
    original_masked: str,
    reply_masked: str,
    open_items: list[tuple[str, str]],
    round_questions: list[RoundQuestion],
) -> tuple[MatchResult, dict]:
    open_keys = {k for k, _ in open_items}
    user = (
        f"<original_request>\n{original_masked}\n</original_request>\n\n"
        f"<open_decisions>\n{json.dumps([{'id': k, 'label': l} for k, l in open_items], ensure_ascii=False)}\n</open_decisions>\n\n"
        f"<questions_sent>\n{json.dumps([{'n': q.n, 'text': q.text, 'closes': q.closes} for q in round_questions], ensure_ascii=False)}\n</questions_sent>\n\n"
        f"<client_reply>\n{reply_masked}\n</client_reply>"
    )
    out, _residual, repaired = generate(
        provider, purpose="clarify", system=REPLY_MATCHER_SYSTEM, user=user,
        model_cls=ReplyMatcherOutput, validate=_validator(reply_masked, open_keys),
    )
    res = MatchResult()
    stats = {"proposed": len(out.matches) + len(out.new_scope), "failed": 0, "repaired": repaired}
    for m in out.matches:
        pos = locate(m.quote, reply_masked)
        if pos is None or m.decision_id not in open_keys:
            stats["failed"] += 1
            continue
        if is_hedged(m.quote):
            # Engine-side safety net: a hedged answer is never a match.
            res.unresolved.append({"decision_id": m.decision_id, "quote": m.quote, "start": pos[0], "end": pos[1],
                                   "question_n": None, "reason": "Tentative answer — not confirmed."})
            continue
        res.matches.append({"decision_id": m.decision_id, "quote": m.quote, "start": pos[0], "end": pos[1], "question_n": None})
    for s in out.new_scope:
        pos = locate(s.quote, reply_masked)
        if pos is None:
            stats["failed"] += 1
            continue
        res.new_scope.append({"text": s.text, "quote": s.quote, "start": pos[0], "end": pos[1]})
    return res, stats
