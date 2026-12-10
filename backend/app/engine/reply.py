"""Reply Matcher — deterministic layer.

* Parses numbered answers ("1) ...", "2. ...") and maps each number to the persisted question
  order of the round that was sent (never by question-text similarity).
* Provides a rules-only matcher used when no model is configured.
Everything returned here is a PROPOSAL; nothing is applied without user review.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

from ..registry.decisions import DECISIONS_BY_ID, compiled_patterns
from .evidence import Span, find_hedges, is_hedged, sentences
from .scope import feature_mentions

_NUM_MARKER = re.compile(r"(?:^|(?<=\s))(\d{1,2})\s*[).:]\s+")


@dataclass
class RoundQuestion:
    n: int
    closes: list[str]
    text: str = ""


@dataclass
class MatchResult:
    matches: list[dict] = field(default_factory=list)  # {decision_id, quote, start, end, question_n}
    new_scope: list[dict] = field(default_factory=list)  # {text, quote, start, end}
    unresolved: list[dict] = field(default_factory=list)  # {decision_id, quote, start, end, question_n, reason}


def numbered_segments(reply: str) -> list[tuple[int, Span]]:
    markers = list(_NUM_MARKER.finditer(reply))
    segs: list[tuple[int, Span]] = []
    for i, m in enumerate(markers):
        end = markers[i + 1].start() if i + 1 < len(markers) else len(reply)
        raw = reply[m.end():end]
        stripped = raw.rstrip()
        stripped_core = stripped.rstrip(".!")
        if not stripped_core.strip():
            continue
        segs.append((int(m.group(1)), Span(stripped_core, m.end(), m.end() + len(stripped_core))))
    return segs


def _pieces(span: Span) -> list[Span]:
    """Split a segment into clauses on commas / ' and ' / sentence ends, keeping exact offsets."""
    out: list[Span] = []
    for m in re.finditer(r"(?:[^,.;!?]|(?<=\d)[,.](?=\d))+(?:\?)?", span.text):
        raw = m.group(0)
        pos = 0
        for part in re.split(r"\s+and\s+", raw):
            idx = raw.find(part, pos)
            pos = idx + len(part)
            text = part.strip()
            if not text:
                continue
            lead = len(part) - len(part.lstrip())
            start = span.start + m.start() + idx + lead
            out.append(Span(text, start, start + len(text)))
    return out


def _matches_decision(key: str, text: str) -> bool:
    if key not in DECISIONS_BY_ID:
        return False
    return any(rx.search(text) for rx in compiled_patterns(key))


def _split_scope_sentences(seg: Span) -> tuple[list[Span], list[dict]]:
    """Hedged sentences that mention a feature are new-scope candidates, not answers."""
    keep: list[Span] = []
    scope: list[dict] = []
    for s in sentences(seg.text, base=seg.start):
        feats = feature_mentions(s.text)
        if is_hedged(s.text) and feats:
            scope.append({"text": f"Possible {feats[0]}", "quote": s.text, "start": s.start, "end": s.end})
        else:
            keep.append(s)
    return keep, scope


def match_rules(reply: str, open_keys: set[str], round_questions: list[RoundQuestion]) -> MatchResult:
    res = MatchResult()
    by_n = {q.n: q for q in round_questions}
    segs = numbered_segments(reply)
    matched: set[str] = set()

    def add_match(key: str, span: Span, n: int | None) -> None:
        if key in matched or key not in open_keys:
            return
        hedges = find_hedges(span.text)
        if hedges:
            res.unresolved.append({"decision_id": key, "quote": span.text, "start": span.start, "end": span.end,
                                   "question_n": n, "reason": f'Tentative answer ("{hedges[0].text}") — not confirmed.'})
            matched.add(key)
            return
        res.matches.append({"decision_id": key, "quote": span.text, "start": span.start, "end": span.end, "question_n": n})
        matched.add(key)

    if segs:
        for n, seg in segs:
            keep, scope = _split_scope_sentences(seg)
            res.new_scope.extend(scope)
            q = by_n.get(n)
            if not q or not keep:
                continue
            body = Span(reply[keep[0].start:keep[-1].end], keep[0].start, keep[-1].end)
            closes = [k for k in q.closes if k in open_keys]
            if len(closes) == 1:
                add_match(closes[0], body, n)
            elif len(closes) > 1:
                pieces = _pieces(body)
                for key in closes:
                    piece = next((p for p in pieces if _matches_decision(key, p.text)), None)
                    if piece:
                        add_match(key, piece, n)
                    else:
                        res.unresolved.append({"decision_id": key, "quote": body.text, "start": body.start, "end": body.end,
                                               "question_n": n, "reason": "Answer could not be split safely between decisions."})
                        matched.add(key)
    else:
        whole = Span(reply.strip(), reply.find(reply.strip()), reply.find(reply.strip()) + len(reply.strip()))
        keep, scope = _split_scope_sentences(whole)
        res.new_scope.extend(scope)
        for s in keep:
            for piece in _pieces(s):
                for key in sorted(open_keys):
                    if key not in matched and _matches_decision(key, piece.text):
                        add_match(key, piece, None)
    return res
