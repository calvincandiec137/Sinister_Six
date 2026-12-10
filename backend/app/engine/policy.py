"""Central policy regexes — server-side port of frontend/src/policy/check.ts (R6–R11).
Both the Drafter wrapper checks and the final-message check reuse these."""
from __future__ import annotations

import re
from dataclasses import dataclass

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
