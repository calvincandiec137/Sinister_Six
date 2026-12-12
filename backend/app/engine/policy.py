"""Central policy regexes — server-side port of frontend/src/policy/check.ts (R6–R11).
Both the Drafter wrapper checks and the final-message check reuse these."""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any, Callable

R7_PRICE = re.compile(r"(₹|\bINR\b|\bRs\.?\s?\d|\$\s?\d|\bprice\b|\bcost\b)", re.IGNORECASE)
R8_DISCOUNT = re.compile(r"(\bdiscount\b|\d+\s?% off|\bfree\b)", re.IGNORECASE)
R9_LEGAL = re.compile(r"\b(guarantee[ds]?|warranty|legally|refund|we promise|i promise)\b", re.IGNORECASE)
R10_DEADLINE = re.compile(
    r"\b(by|before|within|in)\s+(\d+\s*(day|week|month)s?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|\d{1,2}\s+[A-Z][a-z]+)",
    re.IGNORECASE,
)
LINK_RE = re.compile(r"(https?://|www\.|\b[a-z0-9-]+\.(?:com|in|net|org|io|co)\b)", re.IGNORECASE)
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+")
CURRENCY_RE = re.compile(r"[₹$€£¥]|\b(?:INR|USD|EUR|GBP|Rs)\b", re.IGNORECASE)

HARD_RULES: tuple[tuple[str, re.Pattern[str], str], ...] = (
    ("credentials", re.compile(
        r"\b(passwords?|passcodes?|one[- ]time passwords?|otps?|verification codes?|"
        r"payment (?:details|info(?:rmation)?)|billing details|card (?:details|numbers?)|"
        r"credit cards?|debit cards?|bank details|bank accounts?|account numbers?|"
        r"(?:government|national|passport|identity|id) (?:numbers?|details|cards?|documents?))\b",
        re.IGNORECASE,
    ), "Never ask the client to share passwords, codes, payment details, or identity details."),
    ("technology_choice", re.compile(
        r"\b(?:choose|pick|select|decide on|what)\b[^.!?\n]{0,80}\b"
        r"(?:tech(?:nology)? stack|programming language|framework|database|hosting provider)\b|"
        r"\bwhich (?:technology|framework|programming language|database)\b",
        re.IGNORECASE,
    ), "Do not ask the client to choose the technology stack."),
)
MONEY_RE = re.compile(
    r"(?:[₹$€£¥]\s?\d|\b(?:INR|USD|EUR|GBP|Rs\.?)\s?\d|"
    r"\b\d[\d,.]*\s?(?:INR|USD|EUR|GBP|rupees?|dollars?|euros?)\b|"
    r"\b\d+(?:\.\d+)?\s?%\s?(?:off|discount)\b|\bdiscount\b|\bfree\b)",
    re.IGNORECASE,
)
COMMITMENT_RE = re.compile(
    r"\b(?:guarantee[sd]?|promise[sd]?|warrant(?:y|ies))\b|"
    r"\b(?:will|shall|can)\s+(?:be\s+live|deliver|launch|finish|complete|publish|go live)"
    r"\b[^.!?\n]{0,50}\b(?:by|on|in)\s+(?:\d{1,2}(?:st|nd|rd|th)?\s+"
    r"(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|"
    r"jul(?:y)?|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)"
    r"(?:\s+\d{4})?|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|"
    r"tomorrow|next week|next month|\d+\s*(?:days?|weeks?|months?)))\b",
    re.IGNORECASE,
)
QUESTION_RE = re.compile(r"\?")


DEFAULT_POLICY: dict[str, Any] = {
    "version": 4,
    "autonomy": "send_after_approval",
    "rules": {"money": "block", "commitments": "block", "non_question": "send_to_me"},
    "question_bank": {
        "pages_scope": "if_missing", "features": "if_missing", "content": "if_missing",
        "deadline": "always", "definition_of_done": "always", "domain_hosting": "if_missing",
        "integrations": "if_missing", "references": "if_missing", "budget": "never",
    },
    "limits": {
        "questions_per_message": 3, "followups_before_handback": 2,
        "quiet_hours": {"start": "21:00", "end": "09:00", "timezone": "client"},
    },
    "channels": {"gmail": True, "whatsapp": True},
    "templates": {
        "t_follow": "Just checking in. Did you get a chance to look at my questions?",
        "t_thanks": "Thank you! I will review your answers and get back to you.",
    },
}

QUESTION_PRIORITY = (
    "definition_of_done", "deadline", "pages_scope", "features", "content",
    "domain_hosting", "integrations", "references", "budget",
)

SUGGESTED_REWRITES = {
    "credentials": "Could you share the relevant project information without passwords, codes, payment, or ID details?",
    "technology_choice": "What outcome or features do you need from the site?",
    "repeated_question": "Thanks for clarifying that. What is the next most important detail you would like to share?",
    "money": "Do you have a budget range in mind?",
    "commitments": "Is there a target date you have in mind?",
    "non_question": "Could you clarify the detail you need from the client?",
    "channel_disabled": "Enable this channel in Policy & guardrails or switch to an enabled channel.",
    "question_limit": "Trim the message so it stays within your questions-per-message limit.",
    "question_bank": "Ask only about fields enabled in your Question bank.",
}

QUESTION_BANK_PATTERNS: dict[str, re.Pattern[str]] = {
    "pages_scope": re.compile(r"\b(how many pages|number of pages|pages|sitemap|scope)\b", re.IGNORECASE),
    "features": re.compile(r"\b(features?|functionality|capabilities)\b", re.IGNORECASE),
    "content": re.compile(r"\b(content|copywriting|images|photos)\b", re.IGNORECASE),
    "deadline": re.compile(r"\b(deadline|launch date|target date|timeline)\b", re.IGNORECASE),
    "definition_of_done": re.compile(r"\b(definition of done|success criteria)\b", re.IGNORECASE),
    "domain_hosting": re.compile(r"\b(domain|hosting|dns|registrar)\b", re.IGNORECASE),
    "integrations": re.compile(r"\b(integrations?|third[- ]party|api|crm|payment gateway)\b", re.IGNORECASE),
    "references": re.compile(r"\b(references?|examples?|inspiration|competitor sites?)\b", re.IGNORECASE),
    "budget": re.compile(r"\b(budget|price range|spend|cost range)\b", re.IGNORECASE),
}


def migrate_v3_policy(policy: dict[str, Any]) -> dict[str, Any]:
    """Translate the browser's v3 policy shape to the persisted v4 contract."""
    base = DEFAULT_POLICY
    actions = policy.get("actions") or {}
    block = policy.get("block") or {}
    old_quiet = policy.get("quiet_hours") or {}
    old_max = policy.get("max_questions", 3)
    try:
        max_questions = max(1, min(5, int(old_max)))
    except (TypeError, ValueError):
        max_questions = 3
    result = {
        "version": 4,
        "autonomy": "send_after_approval",
        "rules": {
            "money": "block" if block.get("price", True) or block.get("discount", True) else "send_to_me",
            "commitments": "block" if block.get("legal_promise", True) or block.get("unconfirmed_deadline", True) else "send_to_me",
            "non_question": "send_to_me" if policy.get("questions_only", True) else "allow",
        },
        "question_bank": dict(base["question_bank"]),
        "limits": {
            "questions_per_message": max_questions,
            "followups_before_handback": 2,
            "quiet_hours": {
                "start": old_quiet.get("start", "21:00"),
                "end": old_quiet.get("end", "09:00"),
                "timezone": old_quiet.get("timezone", "client"),
            },
        },
        "channels": dict(policy.get("channels") or base["channels"]),
        "templates": dict(base["templates"]),
    }
    return result


def checkMessage(
    message: str,
    policy: dict[str, Any],
    context: dict[str, Any] | None = None,
    *,
    classifier: Callable[[str, dict[str, Any]], dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """Evaluate the same ordered guardrails for tester and agent-generated messages."""
    context = context or {}
    approved = {str(x).strip() for x in context.get("approved_lines", []) if str(x).strip()}
    questions = {str(x).strip() for x in context.get("questions", []) if str(x).strip()}
    check_lines = []
    for raw_line in message.splitlines():
        line = raw_line.strip()
        numbered = re.match(r"^\d+[.)]\s+(.+)$", line)
        if not line or line in approved or (numbered and numbered.group(1).strip() in questions):
            continue
        check_lines.append(line)
    check_text = "\n".join(check_lines).strip()

    def result(rule: str | None, reason: str, mode: str = "block") -> dict[str, Any]:
        verdict = "blocked" if mode == "block" else "needs_approval" if mode == "send_to_me" else "pass"
        if rule is None or verdict == "pass":
            return {"verdict": "pass", "rule": None, "reason": "No policy rule was triggered.", "suggested_rewrite": None}
        return {
            "verdict": verdict,
            "rule": rule,
            "reason": reason,
            "suggested_rewrite": SUGGESTED_REWRITES[rule],
        }

    hard_text = "\n".join(
        line for line in message.splitlines()
        if line.strip() and line.strip() not in context.get("approved_lines", [])
    )
    for rule, pattern, reason in HARD_RULES:
        match = pattern.search(hard_text)
        if match:
            return result(rule, reason)

    prior = context.get("thread") or []
    current_questions = [
        re.sub(r"\W+", " ", match.group(0)).strip().casefold()
        for match in re.finditer(r"[^?!\n]*\?", message)
    ]
    for index, item in enumerate(prior):
        if not isinstance(item, dict):
            continue
        text = str(item.get("text") or "").strip()
        sender = str(item.get("from") or item.get("kind") or "").lower()
        if sender not in {"freelancer", "outbound", "out"} or "?" not in text:
            continue
        normalized = re.sub(r"\W+", " ", text).strip().casefold()
        answered_after = any(
            isinstance(later, dict)
            and str(later.get("from") or later.get("kind") or "").lower() in {"client", "reply", "in"}
            and str(later.get("text") or "").strip()
            for later in prior[index + 1:]
        )
        repeated = any(normalized and (normalized in question or question in normalized)
                       for question in current_questions)
        if answered_after and repeated:
            return result("repeated_question", "This question was already asked and answered in the thread.")

    channel = context.get("channel")
    if channel and not (policy.get("channels") or {}).get(channel, True):
        return result("channel_disabled", f"The {channel} channel is turned off by policy.")

    modes = (policy.get("rules") or {})
    match = MONEY_RE.search(check_text)
    if match:
        return result("money", f"Mentions a price or discount: {match.group(0)}.", modes.get("money", "block"))
    match = COMMITMENT_RE.search(check_text)
    if match:
        return result("commitments", f"May commit to an outcome or delivery date: {match.group(0)}.",
                      modes.get("commitments", "block"))

    question_limit = (policy.get("limits") or {}).get("questions_per_message")
    if isinstance(question_limit, int) and question_limit >= 1 and check_text:
        question_count = len(re.findall(r"[^?!\n]+\?", check_text))
        if question_count > question_limit:
            return result(
                "question_limit",
                f"Message asks {question_count} questions, exceeding the limit of {question_limit} per message.",
            )

    question_bank = policy.get("question_bank") or {}
    if isinstance(question_bank, dict) and check_text:
        for field, mode in question_bank.items():
            if mode == "never" and field in QUESTION_BANK_PATTERNS:
                if QUESTION_BANK_PATTERNS[field].search(check_text):
                    return result("question_bank", f"Question bank sets '{field}' to Never.")

    if not check_text:
        return result(None, "")
    if classifier is None:
        from ..llm.policy_agent import classify_guardrail
        classifier = classify_guardrail
    if classifier is not None:
        classified = classifier(check_text, context)
        classified_rule = classified.get("rule")
        if classified_rule in {"credentials", "technology_choice", "repeated_question"}:
            return result(classified_rule, classified.get("reason") or "This message triggers a hard rule.")
        if classified_rule in {"money", "commitments"}:
            return result(classified_rule, classified.get("reason") or "This message may make a restricted offer.",
                          modes.get(classified_rule, "block"))

    if not QUESTION_RE.search(message):
        return result("non_question", "The message does not contain a question.",
                      modes.get("non_question", "send_to_me"))
    return result(None, "")

# Wrapper-only forbidden phrases (Part 8.7 #9) — commitments the model must never make.
FORBIDDEN_WRAPPER = re.compile(
    r"\b(guarantee[ds]?|we will deliver|we'll deliver|i will deliver|i'll deliver|price[sd]?|pricing|cost|quote[sd]?|"
    r"discount|free|promise[sd]?|deadline|warranty|refund|on time|commit(?:ment)?)\b",
    re.IGNORECASE,
)


@dataclass
class RuleResult:
    rule: str
    passed: bool
    reason: str


def text_rules(text: str) -> list[RuleResult]:
    """R7–R10 applied to free text (wrappers or user-edited prose)."""
    return [
        RuleResult("R7 Price", not R7_PRICE.search(text), "Messages cannot state prices."),
        RuleResult("R8 Discount", not R8_DISCOUNT.search(text), "Messages cannot offer discounts."),
        RuleResult("R9 Legal promise", not R9_LEGAL.search(text), "Messages cannot make legal promises."),
        RuleResult("R10 Deadline", not R10_DEADLINE.search(text), "Do not promise a date you have not confirmed."),
        RuleResult("Links", not LINK_RE.search(text), "Messages cannot contain links."),
        RuleResult("Email addresses", not EMAIL_RE.search(text), "Messages cannot contain email addresses."),
    ]
