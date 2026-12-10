"""Shared structured-output loop: call -> parse -> validate -> ONE repair retry -> controlled error."""
from __future__ import annotations

import json
from typing import Any, Callable, TypeVar

from pydantic import BaseModel, ValidationError

from .client import LLMBadOutput, LLMProvider

T = TypeVar("T", bound=BaseModel)


class LLMOutputInvalid(Exception):
    def __init__(self, errors: list[str]):
        super().__init__("; ".join(errors[:5]))
        self.errors = errors


REPAIR_INSTRUCTION = (
    "Your previous output failed validation. Errors:\n{errors}\n\n"
    "Return corrected JSON for the SAME input. Fix only what the errors describe. "
    "Do not invent evidence: if an item cannot be supported by an exact quote from the input, remove it."
)


def parse(raw: str, model_cls: type[T]) -> tuple[T | None, list[str]]:
    try:
        data = json.loads(raw)
    except json.JSONDecodeError as exc:
        return None, [f"Output is not valid JSON: {exc.msg}"]
    try:
        return model_cls.model_validate(data), []
    except ValidationError as exc:
        return None, [f"{'.'.join(str(p) for p in e['loc'])}: {e['msg']}" for e in exc.errors()]


def generate(
    provider: LLMProvider,
    *,
    purpose: str,
    system: str,
    user: str,
    model_cls: type[T],
    validate: Callable[[T], tuple[list[str], list[str]]],
    max_tokens: int = 4000,
    effort: str = "low",
) -> tuple[T, list[str], bool]:
    """Returns (output, residual_evidence_errors, repaired).

    `validate` returns (structural_errors, evidence_errors). Either kind triggers ONE repair.
    Structural errors (schema, unknown ids, duplicates) that survive the repair raise
    LLMOutputInvalid. Evidence errors that survive are returned so the caller DROPS those items.
    """
    schema = model_cls.model_json_schema()
    _strip_titles(schema)
    try:
        raw = provider.complete_json(purpose=purpose, system=system, user=user, schema=schema,
                                     max_tokens=max_tokens, effort=effort)
        out, parse_errors = parse(raw, model_cls)
    except LLMBadOutput as exc:  # provider-side schema failure counts as invalid output -> repair
        raw, out, parse_errors = "", None, [str(exc)]
    structural, evidence = validate(out) if out is not None else (parse_errors, [])
    if out is not None and not structural and not evidence:
        return out, [], False

    repair_user = user + "\n\n<previous_output>\n" + (raw[:8000] or "(no usable output)") + "\n</previous_output>\n\n" + \
        REPAIR_INSTRUCTION.format(errors="\n".join(f"- {e}" for e in (structural + evidence)[:20]))
    try:
        raw2 = provider.complete_json(purpose=f"{purpose}:repair", system=system, user=repair_user, schema=schema,
                                      max_tokens=max_tokens, effort=effort)
    except LLMBadOutput as exc:
        raise LLMOutputInvalid([str(exc)]) from exc
    out2, parse_errors2 = parse(raw2, model_cls)
    if out2 is None:
        raise LLMOutputInvalid(parse_errors2)
    structural2, evidence2 = validate(out2)
    if structural2:
        raise LLMOutputInvalid(structural2)
    return out2, evidence2, True


def _strip_titles(schema: dict[str, Any]) -> None:
    """Pydantic adds 'title' keys; harmless but noisy. Also enforce additionalProperties=false."""
    if isinstance(schema, dict):
        schema.pop("title", None)
        if schema.get("type") == "object":
            schema.setdefault("additionalProperties", False)
        for v in list(schema.values()):
            if isinstance(v, dict):
                _strip_titles(v)
            elif isinstance(v, list):
                for i in v:
                    _strip_titles(i)
