"""Agent 4 — Scope Guard (semantic cases only; deterministic comparison runs first in the engine)."""
from __future__ import annotations

import json

from ..engine.evidence import locate
from ..schemas.agents import ScopeGuardOutput
from .client import LLMProvider
from .prompts import SCOPE_GUARD_SYSTEM
from .structured import generate


def propose_scope_findings(
    provider: LLMProvider,
    *,
    message_masked: str,
    confirmed: list[dict],  # {decision_id, label, value}
    exclusions: list[str],
    known_ids: set[str],
) -> tuple[list[dict], dict]:
    user = (
        f"<confirmed_brief>\n{json.dumps(confirmed, ensure_ascii=False)}\n</confirmed_brief>\n\n"
        f"<not_included>\n{json.dumps(exclusions, ensure_ascii=False)}\n</not_included>\n\n"
        f"<client_message>\n{message_masked}\n</client_message>"
    )

    def validate(out: ScopeGuardOutput) -> tuple[list[str], list[str]]:
        structural, evidence = [], []
        for i, f in enumerate(out.findings):
            if f.decision_id is not None and f.decision_id not in known_ids:
                structural.append(f"findings[{i}].decision_id '{f.decision_id}' is not a known decision id (use null)")
            if locate(f.quote, message_masked) is None:
                evidence.append(f"findings[{i}].quote is not an exact substring of the client message")
        return structural, evidence

    out, _residual, repaired = generate(provider, purpose="scope", system=SCOPE_GUARD_SYSTEM, user=user,
                                        model_cls=ScopeGuardOutput, validate=validate)
    findings, failed = [], 0
    for f in out.findings:
        pos = locate(f.quote, message_masked)
        if pos is None:  # Evidence Lock
            failed += 1
            continue
        findings.append({"kind": f.kind, "decision_id": f.decision_id, "quote": f.quote,
                         "start": pos[0], "end": pos[1], "source": "ai"})
    return findings, {"proposed": len(out.findings), "failed": failed, "repaired": repaired}
