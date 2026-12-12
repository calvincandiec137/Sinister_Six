"""Drafter engine: code-enforced wrapper checks, deterministic assembly and the final-message
policy check. The model only writes greeting / intro / closing; questions are inserted verbatim."""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from ..registry.copy import FALLBACK_COPY_STATUS, FALLBACK_WRAPPER
from .policy import (
    DEFAULT_POLICY, CURRENCY_RE, EMAIL_RE, FORBIDDEN_WRAPPER, LINK_RE, R7_PRICE, R8_DISCOUNT,
    R9_LEGAL, R10_DEADLINE, RuleResult, checkMessage, text_rules,
)

TONES = ("short", "friendly", "formal")
LIMITS = {"greeting": 120, "intro": 200, "closing": 120}
# Only the client-name placeholder may appear in a wrapper; it is excluded from the digit check.
ALLOWED_WRAPPER_PLACEHOLDER = re.compile(r"\[NAME_\d+\]")
ANY_PLACEHOLDER = re.compile(r"\[[A-Z]+_\d+\]")
MAX_QUESTIONS = 5


@dataclass
class Wrapper:
    tone: str
    greeting: str
    intro: str
    closing: str
    source: str  # ai | template


@dataclass
class AssembledVariant:
    tone: str
    source: str
    subject: str | None
    greeting: str
    intro: str
    closing: str
    body: str
    verdict: dict[str, Any] = field(default_factory=dict)


def wrapper_violations(w: Wrapper) -> list[str]:
    errors: list[str] = []
    for part in ("greeting", "intro", "closing"):
        text: str = getattr(w, part)
        if not text or not text.strip():
            errors.append(f"{part}: empty")
            continue
        if len(text) > LIMITS[part]:
            errors.append(f"{part}: longer than {LIMITS[part]} characters")
        other_placeholders = [p for p in ANY_PLACEHOLDER.findall(text) if not ALLOWED_WRAPPER_PLACEHOLDER.fullmatch(p)]
        if other_placeholders:
            errors.append(f"{part}: placeholder not allowed in wrapper ({other_placeholders[0]})")
        stripped = ALLOWED_WRAPPER_PLACEHOLDER.sub("", text)
        if re.search(r"\d", stripped):
            errors.append(f"{part}: contains a digit")
        if CURRENCY_RE.search(stripped):
            errors.append(f"{part}: contains a currency")
        if LINK_RE.search(stripped):
            errors.append(f"{part}: contains a link")
        if EMAIL_RE.search(stripped):
            errors.append(f"{part}: contains an email address")
        if "?" in stripped:
            errors.append(f"{part}: contains a question mark")
        m = FORBIDDEN_WRAPPER.search(stripped)
        if m:
            errors.append(f'{part}: forbidden phrase "{m.group(0)}"')
        for rx, name in ((R7_PRICE, "price"), (R8_DISCOUNT, "discount"), (R9_LEGAL, "legal promise"), (R10_DEADLINE, "deadline")):
            if rx.search(stripped):
                errors.append(f"{part}: policy rule ({name})")
    return errors


def fallback_wrapper(tone: str = "plain") -> Wrapper:
    return Wrapper(tone, FALLBACK_WRAPPER["greeting"], FALLBACK_WRAPPER["intro"], FALLBACK_WRAPPER["closing"], "template")


def assemble(w: Wrapper, questions: list[str], *, channel: str, subject: str | None, signature: str | None) -> AssembledVariant:
    numbered = "\n".join(f"{i}. {q}" for i, q in enumerate(questions, start=1))
    parts = [w.greeting, w.intro, numbered, w.closing]
    if channel == "gmail" and signature and signature.strip():
        parts.append(signature.strip())
    body = "\n\n".join(p for p in parts if p)
    return AssembledVariant(
        tone=w.tone, source=w.source, subject=subject if channel == "gmail" else None,
        greeting=w.greeting, intro=w.intro, closing=w.closing, body=body,
    )


def final_message_check(
    text: str,
    *,
    approved_lines: list[str],
    questions: list[str],
    channel: str,
    subject: str | None,
    policy: dict[str, Any] | None = None,
    thread: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Final-message policy. Inserted questions are exempt from wrapper rules (they may contain
    numbers and question marks); every other line must pass R7–R10 and the link/email rules."""
    results: list[RuleResult] = []
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    q_set = {q.strip() for q in questions}
    approved = {a.strip() for a in approved_lines if a and a.strip()}

    numbered = [ln for ln in lines if re.match(r"^\d+[.)]\s+", ln)]
    results.append(RuleResult("R6 Question limit", len(numbered) <= MAX_QUESTIONS,
                              f"At most {MAX_QUESTIONS} questions per message."))

    other: list[str] = []
    for ln in lines:
        m = re.match(r"^\d+[.)]\s+(.+)$", ln)
        if m and m.group(1).strip() in q_set:
            continue
        if ln in approved:
            continue
        other.append(ln)
    prose = " ".join(other)

    guardrail = checkMessage(
        text, policy or DEFAULT_POLICY,
        {"approved_lines": approved_lines, "questions": questions, "thread": thread or []},
    )
    if guardrail["verdict"] != "pass":
        rule_map = {
            "credentials": "R1 Sensitive details",
            "technology_choice": "R2 Technology choice",
            "repeated_question": "R3 Repeated question",
            "money": "R7 Price",
            "commitments": "R9 Commitment",
            "non_question": "R11 Questions only",
        }
        results.append(RuleResult(
            rule_map.get(guardrail["rule"], "Policy guardrail"),
            False,
            guardrail["reason"],
        ))

    results.extend(text_rules(prose))

    unmasked_contact = [p for p in ANY_PLACEHOLDER.findall(text) if not ALLOWED_WRAPPER_PLACEHOLDER.fullmatch(p)]
    results.append(RuleResult("Placeholders", not unmasked_contact, "Message contains a masked contact placeholder."))
    if channel == "gmail":
        results.append(RuleResult("Thread subject", bool(subject and subject.strip()),
                                  "Gmail drafts must use the existing thread subject. Set it on the project."))
    if channel == "whatsapp":
        results.append(RuleResult("Plain text", not re.search(r"<[a-z][^>]*>", text, re.IGNORECASE), "WhatsApp messages must be plain text."))

    failed = [r for r in results if not r.passed]
    return {
        "allowed": not failed,
        "results": [{"rule": r.rule, "pass": r.passed, "reason": r.reason if not r.passed else "OK"} for r in results],
        "unchecked_lines": other,
    }


FALLBACK_STATUS = FALLBACK_COPY_STATUS
