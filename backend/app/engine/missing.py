"""Dynamic Missing Information Engine + readiness + question prioritisation.

Inputs are requirement items (ORM Decision rows or anything with the same attributes):
canonical decisions, project-template items and user-added items, with their current states.
Output is recomputed from scratch every time decisions change — nothing is cached.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Iterable, Protocol

from ..registry.decisions import DECISIONS, priority_for_weight
from ..registry.question_bank import ALL_BANK
from ..registry.templates import TEMPLATES_BY_ID, TemplateItem

OPEN_STATUSES = {"missing", "unclear"}
PRIORITY_RANK = {"critical": 0, "important": 1, "optional": 2}
PRIORITY_SCORE = {"critical": 3, "important": 2, "optional": 1}
SOURCE_LABEL = {
    "canonical_decision": "Canonical Decision",
    "project_template": "Project Template",
    "user_added": "User Added",
    "ai_suggested": "AI Suggested",
}


class ItemLike(Protocol):
    key: str
    kind: str
    source: str
    label: str
    description: str
    category: str
    gate: str
    weight: int
    priority: str
    blocking: bool
    applicable: bool
    removed: bool
    status: str
    quote: str | None
    value: str | None
    suggested_question: str | None


def is_active(d: ItemLike) -> bool:
    return d.applicable and not d.removed and d.status != "not_applicable"


def is_open(d: ItemLike) -> bool:
    return is_active(d) and d.status in OPEN_STATUSES


# ---------------------------------------------------------------- item definitions

def canonical_item_defs() -> list[dict[str, Any]]:
    bank_for = {}
    for q in ALL_BANK:
        for did in q.closes:
            bank_for.setdefault(did, q)
    out = []
    for d in DECISIONS:
        q = bank_for.get(d.id)
        out.append(dict(
            key=d.id, kind="canonical", source="canonical_decision", label=d.label,
            description=d.description, category="Core", gate=d.gate, weight=d.weight,
            priority=priority_for_weight(d.weight), blocking=d.gate in ("quote", "build"),
            suggested_question=q.text if q else None, question_options=list(q.options) if q else [],
        ))
    return out


def template_item_defs(project_type: str | None) -> list[dict[str, Any]]:
    tpl = TEMPLATES_BY_ID.get(project_type or "")
    if not tpl:
        return []
    return [_template_def(i) for i in tpl.items]


def _template_def(i: TemplateItem) -> dict[str, Any]:
    gate = ("quote" if i.priority == "critical" else "build") if i.blocking else "neither"
    return dict(
        key=i.id, kind="template", source="project_template", label=i.label,
        description=i.description, category=i.category, gate=gate,
        weight=PRIORITY_SCORE[i.priority], priority=i.priority, blocking=i.blocking,
        suggested_question=i.question, question_options=list(i.options),
    )


def template_not_applicable(project_type: str | None) -> tuple[str, ...]:
    tpl = TEMPLATES_BY_ID.get(project_type or "")
    return tpl.not_applicable if tpl else ()


# ---------------------------------------------------------------- readiness

@dataclass
class Readiness:
    ready_to_quote: bool
    ready_to_build: bool
    blocking_quote_ids: list[str]
    blocking_build_ids: list[str]
    counts: dict[str, int] = field(default_factory=dict)


def compute_readiness(items: Iterable[ItemLike]) -> Readiness:
    items = [d for d in items if not d.removed]
    active = [d for d in items if is_active(d)]
    bq = [d.key for d in active if d.gate == "quote" and d.status != "confirmed"]
    bb = [d.key for d in active if d.gate == "build" and d.status != "confirmed"]
    counts = {
        "confirmed": sum(1 for d in active if d.status == "confirmed"),
        "unclear": sum(1 for d in active if d.status == "unclear"),
        "missing": sum(1 for d in active if d.status == "missing"),
        "not_applicable": sum(1 for d in items if not is_active(d)),
    }
    return Readiness(not bq, not bq and not bb, bq, bb, counts)


# ---------------------------------------------------------------- missing checklist

def missing_information(items: Iterable[ItemLike]) -> list[dict[str, Any]]:
    """Only open, applicable items; confirmed and Not Applicable items are excluded."""
    rows = []
    for d in items:
        if not is_open(d):
            continue
        rows.append({
            "requirement_id": d.key,
            "label": d.label,
            "description": d.description,
            "category": d.category,
            "status": d.status,
            "priority": d.priority,
            "source": SOURCE_LABEL.get(d.source, d.source),
            "applicable": d.applicable,
            "blocking": d.blocking,
            "suggested_question": d.suggested_question,
            "evidence_quote": d.quote,
        })
    rows.sort(key=lambda r: (PRIORITY_RANK.get(r["priority"], 3), not r["blocking"], r["status"] != "unclear"))
    return rows


# ---------------------------------------------------------------- questions

@dataclass
class QuestionCandidate:
    bank_id: str | None
    text: str
    options: list[str]
    closes: list[str]
    score: int
    source: str  # bank | template | custom


def generate_questions(
    items: Iterable[ItemLike],
    max_questions: int = 5,
    policy: dict[str, Any] | None = None,
) -> list[QuestionCandidate]:
    items = list(items)
    open_by_key = {d.key: d for d in items if is_open(d)}
    covered: set[str] = set()
    candidates: list[tuple[int, int, QuestionCandidate]] = []

    never_keys: set[str] = set()
    always_keys: set[str] = set()
    if policy:
        field_to_keys = {
            "pages_scope": ("pages",),
            "features": ("features",),
            "content": ("content_owner",),
            "deadline": ("deadline",),
            "definition_of_done": ("acceptance",),
            "domain_hosting": ("hosting", "domain"),
            "integrations": ("integrations",),
            "references": ("design_brand",),
            "budget": ("budget",),
        }
        bank = policy.get("question_bank") or {}
        for field, mode in bank.items():
            keys = field_to_keys.get(field, ())
            if mode == "never":
                never_keys.update(keys)
            elif mode == "always":
                always_keys.update(keys)
        limit = (policy.get("limits") or {}).get("questions_per_message")
        if isinstance(limit, int) and 1 <= limit <= 5:
            max_questions = limit

    for order, q in enumerate(ALL_BANK):
        closes = [k for k in q.closes if k in open_by_key and k not in never_keys]
        if not closes:
            continue
        score = sum(PRIORITY_SCORE.get(open_by_key[k].priority, 1) for k in closes)
        if any(k in always_keys for k in closes):
            score += 10
        candidates.append((score, order, QuestionCandidate(q.id, q.text, list(q.options), closes, score, "bank")))
        covered.update(closes)

    for order, d in enumerate(items, start=100):
        if d.key in covered or d.key not in open_by_key or d.key in never_keys or not d.suggested_question:
            continue
        score = PRIORITY_SCORE.get(d.priority, 1)
        if d.key in always_keys:
            score += 10
        source = "template" if d.kind == "template" else "custom"
        opts = list(getattr(d, "question_options", None) or [])
        candidates.append((score, order, QuestionCandidate(None, d.suggested_question, opts, [d.key], score, source)))

    # Pick the highest-value questions, then present them in stable bank order
    # (matches the established fixtures: pages, features, budget, revisions+approver, hosting+domain).
    top = sorted(candidates, key=lambda c: (-c[0], c[1]))[:max_questions]
    top.sort(key=lambda c: c[1])
    return [c[2] for c in top]
