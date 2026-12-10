"""Agent 1 — Extractor. Proposes evidence only; classification is done by the engine."""
from __future__ import annotations

import json
from dataclasses import dataclass, field

from ..engine.evidence import locate
from ..registry.decisions import DECISIONS
from ..schemas.agents import ExtractorOutput
from .client import LLMProvider
from .prompts import EXTRACTOR_SYSTEM
from .structured import generate


@dataclass
class ExtractionProposal:
    items: list[dict] = field(default_factory=list)  # {decision_id, quote, start, end}
    vague_terms: list[str] = field(default_factory=list)
    proposed: int = 0
    failed: list[dict] = field(default_factory=list)
    repaired: bool = False


def _validator(masked: str, known: set[str]):
    def validate(out: ExtractorOutput) -> tuple[list[str], list[str]]:
        structural, evidence = [], []
        seen: set[str] = set()
        for i, it in enumerate(out.items):
            if it.decision_id not in known:
                structural.append(f"items[{i}].decision_id '{it.decision_id}' is not a known decision id")
            if it.decision_id in seen:
                structural.append(f"items[{i}]: duplicate decision_id '{it.decision_id}' (max one item per decision)")
            seen.add(it.decision_id)
            if not it.quote.strip():
                structural.append(f"items[{i}].quote is empty")
            elif locate(it.quote, masked) is None:
                evidence.append(f"items[{i}].quote for '{it.decision_id}' is not an exact substring of the request")
        for j, t in enumerate(out.vague_terms):
            if not t.strip() or locate(t, masked) is None:
                evidence.append(f"vague_terms[{j}] '{t}' does not appear verbatim in the request")
        return structural, evidence
    return validate


def propose_items(provider: LLMProvider, masked_text: str) -> ExtractionProposal:
    known = {d.id for d in DECISIONS}
    decisions = [{"id": d.id, "label": d.label, "description": d.description} for d in DECISIONS]
    user = (
        f"<decisions>\n{json.dumps(decisions, ensure_ascii=False)}\n</decisions>\n\n"
        f"<client_request>\n{masked_text}\n</client_request>"
    )
    out, _residual, repaired = generate(
        provider, purpose="extract", system=EXTRACTOR_SYSTEM, user=user,
        model_cls=ExtractorOutput, validate=_validator(masked_text, known),
    )
    # Evidence Lock: anything still unverifiable after the repair is dropped, never kept.
    res = ExtractionProposal(proposed=len(out.items), repaired=repaired)
    for it in out.items:
        pos = locate(it.quote, masked_text)
        if pos is None:
            res.failed.append({"decision_id": it.decision_id, "quote": it.quote})
            continue
        res.items.append({"decision_id": it.decision_id, "quote": it.quote, "start": pos[0], "end": pos[1]})
    res.vague_terms = [t for t in out.vague_terms if t.strip() and locate(t, masked_text) is not None]
    return res
