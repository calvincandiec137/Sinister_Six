"""LLM calls used by the policy-controlled brief clarification pipeline."""
from __future__ import annotations

import json
import re
from typing import Any

from ..schemas.agents import BriefExtraction, GuardrailClassification, PolicyDraftOutput
from ..errors import AppError
from .client import LLMProvider, LLMRefused, LLMUnavailable, get_provider
from .prompts import (
    BRIEF_EXTRACTION_SYSTEM,
    GUARDRAIL_CLASSIFIER_SYSTEM,
    build_policy_draft_system_prompt,
)
from .structured import LLMOutputInvalid, generate

BRIEF_FIELDS = (
    "pages_scope", "features", "content", "deadline", "definition_of_done",
    "domain_hosting", "integrations", "references",
)


def extract_brief(provider: LLMProvider, thread: list[dict[str, str]]) -> dict[str, str | None]:
    thread_text = "\n".join(f"{item.get('from', 'client')}: {item.get('text', '')}" for item in thread)
    user = (
        f"<fields>{', '.join(BRIEF_FIELDS)}</fields>\n"
        f"<thread>{thread_text}</thread>\n"
        "Return every field. Values must be exact excerpts from the thread or null."
    )

    def validate(out: BriefExtraction) -> tuple[list[str], list[str]]:
        evidence = []
        source = thread_text.casefold()
        for field in BRIEF_FIELDS:
            value = getattr(out, field)
            if value and value.casefold() not in source:
                evidence.append(f"{field} must be an exact excerpt from the thread or null")
        return [], evidence

    out, _residual, _repaired = generate(
        provider, purpose="policy_brief_extract", system=BRIEF_EXTRACTION_SYSTEM, user=user,
        model_cls=BriefExtraction, validate=validate, max_tokens=2000,
    )
    extracted = out.model_dump()
    for field in BRIEF_FIELDS:
        value = extracted[field]
        if value and value.casefold() not in thread_text.casefold():
            extracted[field] = None
    return extracted


def draft_questions(
    provider: LLMProvider,
    *,
    fields: list[str],
    n: int,
    brief: dict[str, str | None],
    thread: list[dict[str, str]],
    client_technical: bool,
    policy: dict[str, Any] | None = None,
    channel: str | None = None,
) -> str:
    system = build_policy_draft_system_prompt(
        policy,
        fields=fields,
        n=n,
        channel=channel,
        client_technical=client_technical,
    )
    user = (
        f"<brief>{json.dumps(brief, ensure_ascii=False)}</brief>\n"
        f"<fields_to_ask>{json.dumps(fields, ensure_ascii=False)}</fields_to_ask>\n"
        f"<thread>{json.dumps(thread, ensure_ascii=False)}</thread>"
    )

    def validate(out: PolicyDraftOutput) -> tuple[list[str], list[str]]:
        numbered = [line for line in out.message.splitlines() if re.match(r"^\s*\d+[.)]\s+", line)]
        if len(numbered) != n:
            return [f"message must contain exactly {n} numbered questions"], []
        if any("?" not in line for line in numbered):
            return ["every numbered item must be a question"], []
        return [], []

    out, _residual, _repaired = generate(
        provider, purpose="policy_draft", system=system, user=user,
        model_cls=PolicyDraftOutput, validate=validate, max_tokens=2000,
    )
    return out.message.strip()


def classify_guardrail(message: str, context: dict) -> dict:
    provider = get_provider()
    if provider is None:
        return {"rule": None, "reason": ""}
    thread = context.get("thread") or []
    user = (
        f"<proposed_message>{message}</proposed_message>\n"
        f"<thread>{json.dumps(thread, ensure_ascii=False)}</thread>"
    )

    def validate(_out: GuardrailClassification) -> tuple[list[str], list[str]]:
        return [], []

    try:
        out, _residual, _repaired = generate(
            provider, purpose="policy_guardrail", system=GUARDRAIL_CLASSIFIER_SYSTEM, user=user,
            model_cls=GuardrailClassification, validate=validate, max_tokens=1000,
        )
    except (LLMUnavailable, LLMRefused, LLMOutputInvalid) as exc:
        raise AppError(503, "AI_UNAVAILABLE", f"Policy classification could not complete: {exc}") from exc
    return out.model_dump()
