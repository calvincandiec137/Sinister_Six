"""Rules-only extraction: deterministic, conservative evidence location used when no model is
configured (mode "rules_only"). It never invents values: every quote is a slice of the input."""
from __future__ import annotations

from ..registry.decisions import CANONICAL_IDS, compiled_patterns
from .evidence import Span, clause_around

STYLE_WORDS = {"modern", "clean", "minimal", "elegant", "sleek", "stylish"}


def propose_items_rules(masked_text: str) -> list[dict[str, str]]:
    """Return [{decision_id, quote}] with at most one item per decision."""
    hits: dict[str, tuple[int, int]] = {}
    for did in CANONICAL_IDS:
        for rx in compiled_patterns(did):
            m = rx.search(masked_text)
            if m:
                hits[did] = (m.start(), m.end())
                break

    # Clauses shared by several decisions are split on " and " so each quote stays specific.
    clause_owner: dict[tuple[int, int], list[str]] = {}
    clauses: dict[str, Span] = {}
    for did, (s, e) in hits.items():
        c = clause_around(masked_text, s, e)
        clauses[did] = c
        clause_owner.setdefault((c.start, c.end), []).append(did)

    items: list[dict[str, str]] = []
    for did, (s, e) in hits.items():
        c = clauses[did]
        if len(clause_owner[(c.start, c.end)]) > 1:
            c = clause_around(masked_text, s, e, split_and=True)
        # Design: a bare style adjective ("modern") is better evidence than the whole clause.
        if did == "design_brand" and masked_text[s:e].lower() in STYLE_WORDS:
            c = Span(masked_text[s:e], s, e)
        items.append({"decision_id": did, "quote": c.text})
    return items
