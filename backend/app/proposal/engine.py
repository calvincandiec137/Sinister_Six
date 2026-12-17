"""Proposal Builder engine: pure, deterministic functions (no database, no network).

Inputs are plain dicts so every rule is unit-testable:
  brief item = {key, kind, label, status, value, quote, applicable}
Only CONFIRMED items ever feed scope. Unclear and missing items become open questions.
"""
from __future__ import annotations

import calendar
import hashlib
import json
import re
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal
from typing import Any, Iterable

from . import rules

PAISA = Decimal("0.01")


# ------------------------------------------------------------------ brief fingerprint and diff

def brief_data(items: Iterable[dict], exclusions: Iterable[str], project_type: str | None) -> dict[str, Any]:
    """The brief facts a proposal depends on: requirements, statuses, values (scope, deadline and
    constraints are decisions), exclusions and project type. Canonical ordering for hashing."""
    decs = sorted(
        ({"key": d["key"], "kind": d.get("kind", "canonical"), "label": d["label"], "status": d["status"],
          "value": (d.get("value") or None)} for d in items),
        key=lambda d: d["key"],
    )
    return {"project_type": project_type, "decisions": decs, "exclusions": sorted(set(exclusions))}


def fingerprint(data: dict[str, Any]) -> str:
    raw = json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _fmt(d: dict | None) -> str:
    if not d:
        return "not in brief"
    status = d["status"].replace("_", " ")
    return f"{status} ({d['value']})" if d.get("value") else status


def diff(old: dict[str, Any] | None, new: dict[str, Any]) -> list[str]:
    """Readable list of what changed between two brief_data snapshots."""
    if not old:
        return []
    out: list[str] = []
    if old.get("project_type") != new.get("project_type"):
        out.append(f"Project type: {old.get('project_type') or 'none'} → {new.get('project_type') or 'none'}")
    o = {d["key"]: d for d in old.get("decisions", [])}
    n = {d["key"]: d for d in new.get("decisions", [])}
    for key in sorted(set(o) | set(n)):
        a, b = o.get(key), n.get(key)
        if a and b and (a["status"], a.get("value")) == (b["status"], b.get("value")):
            continue
        label = (b or a)["label"]
        out.append(f"{label}: {_fmt(a)} → {_fmt(b)}")
    oe, ne = set(old.get("exclusions", [])), set(new.get("exclusions", []))
    out += [f"Not included: added “{t}”" for t in sorted(ne - oe)]
    out += [f"Not included: removed “{t}”" for t in sorted(oe - ne)]
    return out


# ------------------------------------------------------------------ feature suggestions

def _mentions(text: str, keyword: str) -> bool:
    """Keyword present and not negated by a nearby preceding word ("no payment", "without login")."""
    low = text.lower()
    for m in re.finditer(r"(?<![a-z])" + re.escape(keyword) + r"(?![a-z])", low):
        before = re.findall(r"[a-z']+", low[max(0, m.start() - 40):m.start()])[-3:]
        if not any(w in rules.NEGATIONS for w in before):
            return True
    return False


def _negative(value: str | None) -> bool:
    return bool(value) and bool(re.match(r"\s*(no|not|none|n/a|not needed|nothing)\b", value.lower()))


def parse_quantity(text: str | None, unit: str = "page") -> int | None:
    """Count from free text: '5 pages', 'five pages', 'a landing page', or a list 'home, about, contact'.
    Returns None when the count is not stated clearly (the user is asked)."""
    if not text:
        return None
    low = text.lower()
    m = re.search(r"(\d+)\s*(?:\w+\s){0,2}" + unit, low)
    if m:
        return int(m.group(1)) or None
    m = re.search(r"\b(" + "|".join(rules.NUMBER_WORDS) + r")\s+(?:[a-z-]+\s){0,2}" + unit, low)
    if m:
        return rules.NUMBER_WORDS[m.group(1)]
    listed = low.split(":", 1)[1] if ":" in low else low
    parts = [p.strip() for p in re.split(r",|\band\b|/", listed) if p.strip()]
    if len(parts) >= 2 and all(len(p.split()) <= 3 for p in parts):
        return len(parts)
    m = re.fullmatch(r"\s*(\d+)\s*", low)
    return int(m.group(1)) if m else None


@dataclass
class Suggestion:
    key: str
    name: str
    quantity: int | None
    complexity: str
    supporting: bool
    repeatable: bool
    unit: str
    source: dict[str, Any] | None  # {decision_id, label, quote} of the confirmed requirement
    tasks: list[str] = field(default_factory=list)

    def as_dict(self) -> dict[str, Any]:
        return {"key": self.key, "name": self.name, "quantity": self.quantity, "complexity": self.complexity,
                "supporting": self.supporting, "repeatable": self.repeatable, "unit": self.unit,
                "source": self.source, "tasks": [rules.TASKS[t].name for t in self.tasks]}


def _source(d: dict) -> dict[str, Any]:
    return {"decision_id": d["key"], "label": d["label"], "quote": d.get("quote") or d.get("value")}


def suggest_features(items: Iterable[dict]) -> list[Suggestion]:
    """Rule-based suggestions from CONFIRMED items only."""
    confirmed = [d for d in items if d["status"] == "confirmed" and d.get("applicable", True)]
    by_key = {d["key"]: d for d in confirmed}
    out: list[Suggestion] = []
    for fkey, rule in rules.FEATURES.items():
        src: dict | None = None
        if rule.supporting:
            hit = True
        else:
            hit = False
            for dk in rule.decisions:
                if dk in by_key and not _negative(by_key[dk].get("value")):
                    src, hit = by_key[dk], True
                    break
            if not hit:
                for tk in rule.templates:
                    if tk in by_key and not _negative(by_key[tk].get("value")):
                        src, hit = by_key[tk], True
                        break
            if not hit and rule.keywords:
                for d in confirmed:
                    text = " ".join(filter(None, [d.get("value"), d.get("quote")]))
                    if any(_mentions(text, kw) for kw in rule.keywords):
                        src, hit = d, True
                        break
        if not hit:
            continue
        qty: int | None = 1
        if rule.repeatable:
            qty = parse_quantity(src.get("value") or src.get("quote") if src else None, rule.unit.rstrip("s") or "page")
        out.append(Suggestion(
            key=fkey, name=rule.name, quantity=qty,
            complexity="low" if rule.supporting else rule.default_complexity,
            supporting=rule.supporting, repeatable=rule.repeatable, unit=rule.unit,
            source=_source(src) if src else None, tasks=list(rule.tasks),
        ))
    return out


def open_questions(items: Iterable[dict]) -> list[dict[str, Any]]:
    """Unclear and missing applicable items: listed in the proposal, never priced."""
    return [{"decision_id": d["key"], "label": d["label"], "status": d["status"]}
            for d in items if d["status"] in ("unclear", "missing") and d.get("applicable", True)]


# ------------------------------------------------------------------ estimates and tasks

def round_half(hours: Decimal) -> Decimal:
    """Nearest 0.5 hour, halves rounded up."""
    return (hours / rules.HOURS_STEP).quantize(Decimal("1"), rounding=ROUND_HALF_UP) * rules.HOURS_STEP


def estimate(base_hours: Decimal, complexity: str, quantity: int = 1) -> Decimal:
    return round_half(Decimal(base_hours) * rules.COMPLEXITY[complexity] * Decimal(quantity))


def norm(name: str) -> str:
    return re.sub(r"\s+", " ", name.strip().lower())


def manual_key(component: str, name: str) -> str:
    return f"manual:{norm(component)}:{norm(name)}"


@dataclass
class TaskDraft:
    key: str
    name: str
    component: str
    source_kind: str  # requirement | supporting | manual
    base_hours: Decimal
    complexity: str
    quantity: int
    hours: Decimal
    source: dict[str, Any] | None = None
    is_manually_edited: bool = False


def build_tasks(features: Iterable[dict]) -> list[TaskDraft]:
    """Confirmed checklist → tasks. Each task key appears once (duplicates are dropped, first wins).

    feature = {key|None, name, quantity, complexity, source, custom_hours?}
    Custom features (key None or unknown) become one manual task with the hours the user entered.
    """
    out: list[TaskDraft] = []
    seen: set[str] = set()
    for f in features:
        rule = rules.FEATURES.get(f.get("key") or "")
        if rule is None:
            name = f["name"].strip()
            key = manual_key(rules.CUSTOM_COMPONENT, name)
            if key in seen:
                continue
            seen.add(key)
            hours = round_half(Decimal(str(f["custom_hours"])))
            out.append(TaskDraft(key, name, rules.CUSTOM_COMPONENT, "manual", hours, "low", 1, hours,
                                 source=None, is_manually_edited=True))
            continue
        complexity = "low" if rule.supporting else f.get("complexity", rule.default_complexity)
        qty = int(f.get("quantity") or 1) if rule.repeatable else 1
        for tkey in rule.tasks:
            if tkey in seen:
                continue
            seen.add(tkey)
            t = rules.TASKS[tkey]
            name = f"{t.name} ({qty})" if rule.repeatable else t.name
            out.append(TaskDraft(tkey, name, t.component, "supporting" if rule.supporting else "requirement",
                                 t.base_hours, complexity, qty, estimate(t.base_hours, complexity, qty),
                                 source=f.get("source")))
    return out


@dataclass
class MergePlan:
    keep: list[str]  # existing keys left untouched (manual or edited)
    update: list[TaskDraft]  # existing, unedited rule tasks refreshed from the rules
    insert: list[TaskDraft]
    delete: list[str]  # existing unedited rule tasks no longer produced


def merge_regeneration(existing: dict[str, bool], fresh: list[TaskDraft], suppressed: Iterable[str],
                       replace: bool) -> MergePlan:
    """existing = {task key: is_manually_edited}. Manual and edited tasks keep their hours; tasks the
    user deleted (suppressed keys) are not recreated. replace=True discards all customisations."""
    if replace:
        return MergePlan(keep=[], update=[], insert=list(fresh), delete=list(existing))
    sup = set(suppressed)
    fresh_by_key = {t.key: t for t in fresh if t.key not in sup}
    keep = [k for k, edited in existing.items() if edited]
    update = [t for k, t in fresh_by_key.items() if k in existing and not existing[k]]
    insert = [t for k, t in fresh_by_key.items() if k not in existing]
    delete = [k for k, edited in existing.items() if not edited and k not in fresh_by_key]
    return MergePlan(keep, update, insert, delete)


# ------------------------------------------------------------------ pricing

def task_cost(hours: Decimal, rate: Decimal | None) -> Decimal | None:
    if rate is None:
        return None
    return (Decimal(hours) * Decimal(rate)).quantize(PAISA, rounding=ROUND_HALF_UP)


def totals(tasks: Iterable[dict], rate: Decimal | None, component_order: list[str]) -> dict[str, Any]:
    """Task cost = hours x rate, rounded to paise. Component subtotals and the grand total are sums of
    those rounded task costs (never total hours x rate). tasks = [{component, hours, ...}]."""
    comps: dict[str, dict[str, Any]] = {}
    for c in component_order:
        comps[c] = {"component": c, "hours": Decimal("0"), "cost": Decimal("0") if rate is not None else None, "tasks": 0}
    for t in tasks:
        c = comps.setdefault(t["component"], {"component": t["component"], "hours": Decimal("0"),
                                              "cost": Decimal("0") if rate is not None else None, "tasks": 0})
        c["hours"] += Decimal(t["hours"])
        c["tasks"] += 1
        if rate is not None:
            c["cost"] += task_cost(t["hours"], rate)
    rows = list(comps.values())
    total_hours = sum((c["hours"] for c in rows), Decimal("0"))
    total = sum((c["cost"] for c in rows), Decimal("0")) if rate is not None else None
    return {"components": rows, "total_hours": total_hours, "total": total}


def fmt_inr(amount: Decimal) -> str:
    """₹1,23,456.50 (Indian digit grouping)."""
    q = Decimal(amount).quantize(PAISA, rounding=ROUND_HALF_UP)
    sign = "-" if q < 0 else ""
    whole, frac = f"{abs(q):.2f}".split(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]
        head = ",".join(re.findall(r"\d{1,2}", head[::-1]))[::-1]
        whole = f"{head},{tail}"
    return f"{sign}₹{whole}.{frac}"


# ------------------------------------------------------------------ deadline

def working_days(start: date, end: date, workdays: Iterable[int]) -> int:
    """Working days from start to end, both inclusive."""
    wd = set(workdays)
    if end < start or not wd:
        return 0
    days = (end - start).days + 1
    full, rem = divmod(days, 7)
    count = full * len(wd)
    count += sum(1 for i in range(rem) if (start + timedelta(days=full * 7 + i)).weekday() in wd)
    return count


def deadline_check(total_hours: Decimal, start: date | None, deadline: date | None,
                   hours_per_day: Decimal, workdays: Iterable[int]) -> dict[str, Any]:
    if not deadline or not start:
        return {"status": "no_deadline", "fits": None, "message": "Enter a start date and deadline to check the schedule."}
    wd = list(workdays)
    days = working_days(start, deadline, wd)
    capacity = Decimal(days) * Decimal(hours_per_day)
    needed_days = int((Decimal(total_hours) / Decimal(hours_per_day)).to_integral_value(rounding="ROUND_CEILING")) if hours_per_day else 0
    fits = Decimal(total_hours) <= capacity
    msg = (f"Fits: {total_hours} h needs {needed_days} working days; {days} available before the deadline."
           if fits else
           f"Does not fit: {total_hours} h needs {needed_days} working days, but only {days} are available "
           f"({capacity} h). Short by {Decimal(total_hours) - capacity} h.")
    return {"status": "fits" if fits else "over", "fits": fits, "available_days": days, "capacity_hours": capacity,
            "needed_days": needed_days, "short_by_hours": max(Decimal("0"), Decimal(total_hours) - capacity), "message": msg}


_MONTHS = {m.lower(): i for i, m in enumerate(calendar.month_name) if m}
_MONTHS.update({m.lower(): i for i, m in enumerate(calendar.month_abbr) if m})


def parse_deadline(text: str | None, today: date) -> date | None:
    """Best-effort date from free text ('before 1 March', 'March 1, 2027', '15/03/2027', 'in 3 weeks').
    A date without a year means its next occurrence on or after today. None when unclear."""
    if not text:
        return None
    low = text.lower()
    m = re.search(r"(\d{4})-(\d{1,2})-(\d{1,2})", low)
    if m:
        return _safe(int(m.group(1)), int(m.group(2)), int(m.group(3)))
    m = re.search(r"\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b", low)
    if m:
        y = int(m.group(3)) + (2000 if len(m.group(3)) == 2 else 0)
        return _safe(y, int(m.group(2)), int(m.group(1)))
    mon = "|".join(sorted(_MONTHS, key=len, reverse=True))
    m = re.search(r"\b(\d{1,2})(?:st|nd|rd|th)?\s+(" + mon + r")\.?(?:,?\s+(\d{4}))?\b", low) or None
    if m:
        d, mo, y = int(m.group(1)), _MONTHS[m.group(2)], m.group(3)
    else:
        m = re.search(r"\b(" + mon + r")\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b", low)
        if m:
            mo, d, y = _MONTHS[m.group(1)], int(m.group(2)), m.group(3)
    if m:
        if y:
            return _safe(int(y), mo, d)
        cand = _safe(today.year, mo, d)
        if cand and cand < today:
            cand = _safe(today.year + 1, mo, d)
        return cand
    m = re.search(r"\bin\s+(\d+|" + "|".join(rules.NUMBER_WORDS) + r")\s+(day|week|month)s?\b", low)
    if m:
        n = int(m.group(1)) if m.group(1).isdigit() else rules.NUMBER_WORDS[m.group(1)]
        unit = m.group(2)
        return today + timedelta(days=n * (1 if unit == "day" else 7 if unit == "week" else 30))
    return None


def _safe(y: int, mo: int, d: int) -> date | None:
    try:
        return date(y, mo, d)
    except ValueError:
        return None
