"""Agent 3 — Drafter. Produces wrapper text only (greeting/intro/closing) in three tones.
The model never sees the question text it would be tempted to rewrite: it only learns how many
questions there are and their topics."""
from __future__ import annotations

from typing import Any

from ..engine.draft import TONES, Wrapper, wrapper_violations
from ..schemas.agents import DrafterOutput
from .client import LLMProvider
from .prompts import build_drafter_system_prompt
from .structured import generate


def propose_wrapper(
    provider: LLMProvider,
    *,
    client_placeholder: str,
    channel: str,
    topics: list[str],
    policy: dict[str, Any] | None = None,
) -> tuple[list[Wrapper], list[dict]]:
    """Returns (valid wrappers, dropped [{tone, errors}]). Invalid variants are dropped."""
    user = (
        f"<channel>{'Gmail email' if channel == 'gmail' else 'WhatsApp chat'}</channel>\n"
        f"<client_name_placeholder>{client_placeholder}</client_name_placeholder>\n"
        f"<question_topics>{', '.join(topics)}</question_topics>\n"
        "Write the three wrapper variants."
    )

    def validate(out: DrafterOutput) -> tuple[list[str], list[str]]:
        structural = []
        tones = [v.tone for v in out.variants]
        if sorted(tones) != sorted(TONES):
            structural.append(f"variants must contain exactly the tones {list(TONES)}, got {tones}")
        evidence = []
        for v in out.variants:
            for e in wrapper_violations(Wrapper(v.tone, v.greeting, v.intro, v.closing, "ai")):
                evidence.append(f"{v.tone}: {e}")
        return structural, evidence

    # Effort "low" + strict schema; temperature is not available on current models (see client.py).
    system = build_drafter_system_prompt(policy, channel=channel)
    out, _residual, _ = generate(provider, purpose="draft", system=system, user=user,
                                 model_cls=DrafterOutput, validate=validate, max_tokens=2000)
    valid: list[Wrapper] = []
    dropped: list[dict] = []
    for v in out.variants:
        w = Wrapper(v.tone, v.greeting.strip(), v.intro.strip(), v.closing.strip(), "ai")
        errs = wrapper_violations(w)
        if errs:
            dropped.append({"tone": v.tone, "errors": errs})
        else:
            valid.append(w)
    return valid, dropped
