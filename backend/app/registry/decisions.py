"""Canonical 12-decision registry — the single source of truth for every agent and engine.

IDs, labels, gates and weights are taken verbatim from the existing frontend fixtures
(frontend/src/mock/fixtures.ts, CHECKLIST_TEMPLATE) so the established contract is preserved.
Descriptions and detection patterns were added for the backend and are provisional until the
project owner confirms them.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Literal

Gate = Literal["quote", "build", "neither"]
ValueKind = Literal["count", "money", "date", "text"]


@dataclass(frozen=True)
class DecisionDef:
    id: str
    label: str
    description: str
    gate: Gate
    weight: int
    value_kind: ValueKind = "text"
    # Regexes used by rules-only extraction and the rules-only reply matcher.
    # They only locate candidate evidence; the quote is always copied from the source text.
    patterns: tuple[str, ...] = field(default_factory=tuple)
    # A precision rule: if set, a quote must match it to be Confirmed (otherwise Unclear).
    precise: str | None = None
    precise_reason: str = ""


DECISIONS: tuple[DecisionDef, ...] = (
    DecisionDef(
        "pages", "Pages", "Which pages or screens the deliverable contains, and how many.",
        "quote", 3, "count",
        patterns=(
            r"\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)[\s-]+pages?\b",
            r"\b(?:landing|single|one)[\s-]page\b",
            r"\bpages?\s*:",
            r"(?:\d+|एक|दो|तीन|चार|पांच|पाँच|दोन|पाच)\s*(?:पेज|पन्ने|पाने|लँडिंग पेज|लैंडिंग पेज)",
            r"लँडिंग\s*पेज|लैंडिंग\s*पेज",
        ),
        precise=r"\d|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|landing|single)\b|एक|दो|तीन|चार|पांच|पाँच|दोन|पाच|लँडिंग|लैंडिंग",
        precise_reason="Needs a number of pages.",
    ),
    DecisionDef(
        "features", "Features", "Functional features the client needs (booking, forms, payments...).",
        "quote", 3, "text",
        patterns=(
            r"\b(?:online\s+)?booking\b", r"\bcontact\s+form\b", r"\bpayments?\b", r"\bcheckout\b",
            r"\bshopping\s+cart\b", r"\bcart\b", r"\blog[\s-]?in\b", r"\bnewsletter\b",
            r"\bonline\s+(?:store|shop)\b", r"\be-?commerce\b", r"\blive\s+chat\b",
            r"\badmin\s+(?:dashboard|panel)\b", r"\bgallery\b", r"\bslot\b",
            r"ऑनलाइन\s*बुकिंग", r"बुकिंग", r"कॉन्टॅक्ट\s*फॉर्म|काँटॅक्ट\s*फॉर्म|कॉन्टैक्ट\s*फॉर्म|संपर्क\s*फॉर्म", r"पेमेंट", r"गॅलरी|गैलरी",
        ),
    ),
    DecisionDef(
        "content_owner", "Content owner", "Who supplies text, photos and other content.",
        "quote", 2, "text",
        patterns=(
            r"\b(?:my|our)\s+own\s+(?:photos|pictures|images|text|content|copy)\b",
            r"\b(?:I'll|I\s+will|we'll|we\s+will|I\s+can|we\s+can)\s+(?:send|provide|supply|write|share)\b[^.!?\n]*\b(?:photos|pictures|images|text|content|copy)\b",
            r"\byou\s+(?:write|create)\s+(?:the\s+)?(?:text|content|copy)\b",
            r"(?:फोटो|फ़ोटो|फ़ोटोज़|तस्वीरें|मजकूर|टेक्स्ट|कंटेंट)[^.!?\n।]{0,40}(?:भेज|दे|पाठव|देंगे|देणार)",
            r"(?:मैं|हम|मी|आम्ही)[^.!?\n।]{0,30}(?:फोटो|फ़ोटो|मजकूर|टेक्स्ट|कंटेंट)",
        ),
    ),
    DecisionDef(
        "design_brand", "Design and brand", "Visual direction: logo, colours, references, style.",
        "build", 2, "text",
        patterns=(
            r"\blogo\b", r"\bcolou?rs?\b", r"\bbrand(?:ing)?\b", r"\bfonts?\b",
            r"\b(?:modern|clean|minimal|elegant|sleek|stylish)\b", r"\breference\s+site\b",
            r"\bsite\s+I\s+like\b",
            r"मॉडर्न|आधुनिक|सिंपल|साधी|डिज़ाइन|डिझाइन|लोगो|रंग",
        ),
    ),
    DecisionDef(
        "hosting", "Hosting", "Where the deliverable will be hosted and who arranges it.",
        "build", 2, "text",
        patterns=(r"\bhosting\b", r"\bhost\s+it\b", r"\bserver\b", r"होस्टिंग"),
    ),
    DecisionDef(
        "domain", "Domain", "Domain name ownership and registration.",
        "build", 1, "text",
        patterns=(r"\bdomain\b", r"डोमेन"),
    ),
    DecisionDef(
        "deadline", "Deadline", "Launch or delivery date.",
        "quote", 2, "date",
        patterns=(
            r"\b(?:launch|live|ready|done|deliver(?:ed)?|finish(?:ed)?|complete(?:d)?)\b[^.!?\n]{0,30}?\b(?:before|by|in|within|on)\s+(?:\d+\s+\w+|\w+\s+\d+|\d+|\w+)",
            r"\bdeadline\b",
            r"(?:\d+\s*(?:मार्च|अप्रैल|मई|मे|जून|हफ्ते|आठवडे|आठवड्यांत|दिन|दिवस)|मार्च\s*\d+)[^.!?\n।]{0,25}(?:पहले|आधी|लॉन्च|लाइव|लाईव्ह|तैयार|तयार)?",
            r"(?:लॉन्च|लाइव|लाईव्ह)[^.!?\n।]{0,25}(?:\d+|हफ्ते|आठवडे|मार्च|जल्दी|लवकर)",
        ),
        precise=r"\d|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b|मार्च|अप्रैल|मई|मे|जून",
        precise_reason="Needs a specific date or duration.",
    ),
    DecisionDef(
        "budget", "Budget", "Budget amount or range.",
        "quote", 3, "money",
        patterns=(
            r"\bbudget\b", r"(?:₹|\bINR\b|\bRs\.?|\$|\bUSD\b)\s?\d[\d,]*(?:\.\d+)?\s*(?:k|lakh|lakhs)?",
            r"बजट|बजेट|रुपये|₹\s?\d[\d,]*",
        ),
        precise=r"\d",
        precise_reason="Needs an amount or range.",
    ),
    DecisionDef(
        "revisions", "Revision rounds", "How many rounds of changes are included.",
        "quote", 2, "count",
        patterns=(
            r"\b(?:\d+|one|two|three|four|five)\s+(?:rounds?|revisions?)\b",
            r"\b(?:rounds?\s+of\s+(?:changes|revisions))\b",
            r"(?:\d+|दो|तीन|दोन)\s*(?:राउंड|फेरे|रिवीजन|रिव्हिजन|बदलाव|बदल)",
        ),
        precise=r"\d|\b(?:one|two|three|four|five)\b|दो|तीन|दोन",
        precise_reason="Needs a number of rounds.",
    ),
    DecisionDef(
        "acceptance", "Acceptance criteria", "When the work counts as done and accepted.",
        "build", 2, "text",
        patterns=(r"\bacceptance\b", r"\bsign[\s-]?off\b", r"\bdone\s+when\b", r"\bcall\s+it\s+done\b"),
    ),
    DecisionDef(
        "maintenance", "Maintenance", "Who maintains and updates the deliverable after launch.",
        "neither", 1, "text",
        patterns=(r"\bmaint(?:ain|enance)\b", r"\bupdates?\s+after\b", r"\bafter\s+launch\b", r"\bongoing\s+support\b"),
    ),
    DecisionDef(
        "approver", "Approver", "Who gives final approval on the client side.",
        "build", 2, "text",
        patterns=(r"\bI\s+decide\b", r"\bfinal\s+(?:say|approval|decision)\b", r"\bI(?:'ll|\s+will)\s+approve\b", r"\bapproved?\s+by\b", r"अप्रूव|मंजूरी|तपास|अंतिम\s*निर्णय"),
    ),
)

DECISIONS_BY_ID: dict[str, DecisionDef] = {d.id: d for d in DECISIONS}
CANONICAL_IDS: tuple[str, ...] = tuple(d.id for d in DECISIONS)

assert len(DECISIONS) == 12, "The canonical registry must contain exactly 12 decisions"


def compiled_patterns(decision_id: str) -> list[re.Pattern[str]]:
    d = DECISIONS_BY_ID[decision_id]
    return [re.compile(p, re.IGNORECASE) for p in d.patterns]


def priority_for_weight(weight: int) -> str:
    return "critical" if weight >= 3 else "important" if weight == 2 else "optional"
