"""Scope Guard — deterministic layer: value parsing, stored-value comparison, exclusion matching,
code-computed severity and deduplication. The model only sees what this layer cannot decide."""
from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from ..registry.copy import COST_IMPACT_SENTENCE, SCOPE_EXPLANATIONS
from .evidence import Span, clause_around, is_hedged, sentences

WORD_NUMBERS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
    "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "twenty": 20,
    "single": 1, "a": 1, "landing": 1,
}
_NUM = r"(\d+|" + "|".join(k for k in WORD_NUMBERS if k not in ("a",)) + r")"
PAGES_RE = re.compile(_NUM + r"[\s-]+pages?\b|\b(landing|single|one)[\s-]page\b", re.IGNORECASE)
ROUNDS_RE = re.compile(_NUM + r"\s+(?:rounds?|revisions?)\b", re.IGNORECASE)
MONEY_RE = re.compile(
    r"(?:₹|\bINR\b|\bRs\.?|\$|\bUSD\b)\s?(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?)?|(\d[\d,]*(?:\.\d+)?)\s*(k|lakhs?|lacs?)?\s*(?:rupees|INR|USD|dollars)\b",
    re.IGNORECASE,
)
MONTHS = "jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec"
DATE_RE = re.compile(
    rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s+({MONTHS})[a-z]*\b|\b({MONTHS})[a-z]*\s+(\d{{1,2}})(?:st|nd|rd|th)?\b"
    rf"|\b(\d+|{'|'.join(WORD_NUMBERS)})\s+(day|week|month)s?\b",
    re.IGNORECASE,
)
CHANGE_VERBS = re.compile(
    r"\b(change|instead|make it|increase|reduce|extend|move|actually|update|switch|now|revise|bump|cut|push)\b", re.IGNORECASE
)

FEATURE_NOUNS: tuple[str, ...] = (
    "shopping cart", "online store", "online shop", "mobile app", "live chat", "social media", "payment gateway",
    "admin dashboard", "blog", "cart", "checkout", "store", "shop", "app", "login", "newsletter", "chat", "payments",
    "payment", "gallery", "booking", "logo", "seo", "video", "portal", "dashboard", "membership", "forum",
    "multilingual", "translation", "reviews", "testimonials", "map", "search", "analytics", "crm", "email marketing",
    "page", "pages", "section", "feature", "integration",
)
_FEATURE_RES = [(f, re.compile(rf"\b{re.escape(f)}\b", re.IGNORECASE)) for f in FEATURE_NOUNS]
REQUEST_CUES = re.compile(
    r"\b(add|also|include|another|extra|additionally|plus|integrate|want|need|can we|could we|can you|could you|would like)\b",
    re.IGNORECASE,
)

HIGH_DECISIONS = {"pages", "features", "budget", "deadline", "revisions"}
STOPWORDS = {"the", "and", "for", "with", "not", "explicitly", "included", "services", "development", "design", "any"}

# Centralised, configurable severity policy (Part 9.7).
SEVERITY_POLICY: dict[str, Any] = {
    "excluded": "medium",
    "new_unhedged": "medium",
    "hedged_new_or_excluded": "low",
    "hedged_change": "medium",
}


def feature_mentions(text: str) -> list[str]:
    out = []
    for f, rx in _FEATURE_RES:
        if f in ("page", "pages", "section", "feature", "integration"):
            continue
        if rx.search(text) and not any(f in o for o in out):
            out.append(f)
    return out


def _to_int(tok: str) -> int | None:
    tok = tok.lower()
    if tok.isdigit():
        return int(tok)
    return WORD_NUMBERS.get(tok)


def parse_count(text: str, rx: re.Pattern[str]) -> list[tuple[int, Span]]:
    out = []
    for m in rx.finditer(text):
        tok = m.group(1) or m.group(2)
        n = _to_int(tok) if tok else None
        if n is not None:
            out.append((n, Span(m.group(0), m.start(), m.end())))
    return out


def parse_money(text: str) -> list[tuple[float, Span]]:
    out = []
    for m in MONEY_RE.finditer(text):
        num, suf = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
        try:
            v = float(num.replace(",", ""))
        except (TypeError, ValueError):
            continue
        suf = (suf or "").lower()
        if suf == "k":
            v *= 1000
        elif suf.startswith("lakh") or suf.startswith("lac"):
            v *= 100000
        out.append((v, Span(m.group(0), m.start(), m.end())))
    return out


def parse_dates(text: str) -> list[tuple[str, Span]]:
    out = []
    for m in DATE_RE.finditer(text):
        if m.group(1):
            key = f"{int(m.group(1))} {m.group(2)[:3].lower()}"
        elif m.group(3):
            key = f"{int(m.group(4))} {m.group(3)[:3].lower()}"
        else:
            n = _to_int(m.group(5))
            key = f"{n} {m.group(6).lower()}"
        out.append((key, Span(m.group(0), m.start(), m.end())))
    return out


def _values(kind: str, key: str, text: str) -> list[tuple[Any, Span]]:
    if key == "pages":
        return parse_count(text, PAGES_RE)
    if key == "revisions":
        return parse_count(text, ROUNDS_RE)
    if kind == "money":
        return parse_money(text)
    if kind == "date":
        return parse_dates(text)
    return []


@dataclass
class ConfirmedValue:
    key: str
    label: str
    value_kind: str
    text: str  # stored confirmed value (user value or evidence quote)


def deterministic_findings(message: str, confirmed: list[ConfirmedValue], exclusions: list[tuple[int, str]]) -> list[dict]:
    findings: list[dict] = []
    for cv in confirmed:
        if cv.value_kind not in ("count", "money", "date"):
            continue
        stored = {v for v, _ in _values(cv.value_kind, cv.key, cv.text)}
        if not stored:
            continue
        for v, span in _values(cv.value_kind, cv.key, message):
            if v in stored:
                continue
            clause = clause_around(message, span.start, span.end)
            kind = "changed" if CHANGE_VERBS.search(clause.text) else "contradiction"
            findings.append({"kind": kind, "decision_id": cv.key, "quote": clause.text,
                             "start": clause.start, "end": clause.end, "source": "rule"})
            break
    for ex_id, ex_text in exclusions:
        words = [w for w in re.findall(r"[a-z]+", ex_text.lower()) if len(w) >= 3 and w not in STOPWORDS]
        if not words:
            continue
        for s in sentences(message):
            if any(re.search(rf"\b{re.escape(w)}s?\b", s.text, re.IGNORECASE) for w in words[:2]):
                findings.append({"kind": "excluded", "decision_id": None, "quote": s.text, "start": s.start,
                                 "end": s.end, "source": "rule", "exclusion_id": ex_id})
                break
    return findings


def heuristic_new_findings(message: str, confirmed_text: str) -> list[dict]:
    """Rules-only semantic fallback: a sentence with a request cue and a feature noun that the
    confirmed brief does not already mention. Conservative and labelled source=rule."""
    out = []
    for s in sentences(message):
        feats = [f for f in feature_mentions(s.text) if not re.search(rf"\b{re.escape(f)}\b", confirmed_text, re.IGNORECASE)]
        if feats and (REQUEST_CUES.search(s.text) or is_hedged(s.text)):
            out.append({"kind": "new", "decision_id": "features", "quote": s.text, "start": s.start, "end": s.end, "source": "rule"})
    return out


def severity(kind: str, decision_id: str | None, quote: str) -> tuple[str, bool]:
    hedged = is_hedged(quote)
    if kind in ("changed", "contradiction"):
        if hedged:
            return SEVERITY_POLICY["hedged_change"], True
        return ("high" if decision_id in HIGH_DECISIONS else "medium"), False
    if hedged:
        return SEVERITY_POLICY["hedged_new_or_excluded"], True
    if kind == "excluded":
        return SEVERITY_POLICY["excluded"], False
    return SEVERITY_POLICY["new_unhedged"], False


def explanation(kind: str) -> str:
    base = SCOPE_EXPLANATIONS[kind]
    if kind in ("new", "changed", "excluded"):
        return f"{base} {COST_IMPACT_SENTENCE}"
    return base


def _norm(s: str) -> str:
    return re.sub(r"\s+", " ", s.strip().lower())


def dedupe(findings: list[dict], *, existing_quotes: set[str], confirmed_values: list[str]) -> list[dict]:
    """Drop duplicates (same/overlapping evidence, already-recorded quotes) and findings that
    merely repeat what the confirmed brief already says. Deterministic findings win overlaps."""
    kept: list[dict] = []
    seen = {_norm(q) for q in existing_quotes}
    norm_values = [_norm(v) for v in confirmed_values if v]
    ordered = sorted(findings, key=lambda f: 0 if f.get("source") == "rule" else 1)
    for f in ordered:
        nq = _norm(f["quote"])
        if nq in seen:
            continue
        if any(nq == v or nq in v for v in norm_values):
            continue
        if any(f["start"] < k["end"] and k["start"] < f["end"] for k in kept):
            continue
        seen.add(nq)
        kept.append(f)
    return sorted(kept, key=lambda f: f["start"])
