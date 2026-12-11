"""Engine-side classification of verified evidence into Confirmed or Unclear.

The model (or rule) only proposes evidence. This module decides status conservatively, looking
ONLY at the decision's own quote (an unrelated vague word elsewhere does not taint it).
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from ..registry.decisions import DECISIONS_BY_ID
from .evidence import find_hedges, find_vague_terms


@dataclass
class Classification:
    status: str  # confirmed | unclear
    reason: str
    flags: list[dict[str, Any]] = field(default_factory=list)


def classify(key: str, label: str, quote: str, quote_start: int | None = None) -> Classification:
    base = quote_start or 0
    flags: list[dict[str, Any]] = []
    for s in find_vague_terms(quote):
        flags.append({"kind": "vague", "text": s.text, "start": base + s.start, "end": base + s.end})
    for s in find_hedges(quote):
        flags.append({"kind": "hedge", "text": s.text, "start": base + s.start, "end": base + s.end})

    hedges = [f for f in flags if f["kind"] == "hedge"]
    vague = [f for f in flags if f["kind"] == "vague"]
    if hedges:
        return Classification("unclear", f'Hedged: "{hedges[0]["text"]}".', flags)
    if vague:
        return Classification("unclear", f'Vague term: "{vague[0]["text"]}".', flags)

    d = DECISIONS_BY_ID.get(key)
    if d is not None and d.precise and not re.search(d.precise, quote, re.IGNORECASE):
        return Classification("unclear", d.precise_reason or "Not specific enough.", flags)
    return Classification("confirmed", f"Quote found and passes the rule for {label}.", flags)
