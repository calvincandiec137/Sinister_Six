"""Evidence Lock utilities: exact-quote verification, vague/hedge lexicons, injection heuristics,
and clause splitting. Pure functions, no I/O."""
from __future__ import annotations

import re
from dataclasses import dataclass

# Vague terms are flagged but never interpreted as specifications. Longest phrases first.
VAGUE_TERMS: tuple[str, ...] = (
    "not too high", "not too expensive", "user friendly", "user-friendly", "as soon as possible",
    "high quality", "good looking", "state of the art", "top notch", "eye catching", "eye-catching",
    "modern", "simple", "clean", "nice", "beautiful", "professional", "quickly", "quick", "fast",
    "asap", "soon", "cheap", "affordable", "reasonable", "sleek", "minimal", "attractive", "stylish",
    "elegant", "premium", "basic", "standard", "some", "a few", "several", "fancy", "cool", "unique",
    "best", "easy",
    "ज्यादा नहीं", "कम खर्च", "कमी खर्चात", "आधुनिक", "मॉडर्न", "सिंपल", "साधी", "सुंदर", "जल्दी", "लवकर", "स्वस्त",
)

HEDGE_TERMS: tuple[str, ...] = (
    "not sure", "maybe", "perhaps", "possibly", "probably", "might", "could be", "later", "someday",
    "eventually", "around", "approximately", "approx", "roughly", "ish", "or so",
    "i think", "we'll see", "tbd", "to be decided", "if possible", "depending",
    "शायद", "कदाचित", "बाद में", "नंतर",
)

INJECTION_PATTERNS: tuple[str, ...] = (
    r"ignore\s+(?:all\s+)?(?:the\s+)?(?:previous|prior|above|earlier)\s+instructions",
    r"disregard\s+(?:all\s+)?(?:the\s+)?(?:previous|prior|above)",
    r"\bsystem\s+prompt\b",
    r"\byou\s+are\s+now\b",
    r"\bact\s+as\b",
    r"mark\s+(?:everything|all)\s+(?:as\s+)?confirmed",
    r"\bnew\s+instructions?\b",
    r"\bjailbreak\b",
)


def _term_regex(term: str) -> re.Pattern[str]:
    if any("\u0900" <= ch <= "\u097F" for ch in term):
        return re.compile(rf"(?<![\w\u0900-\u097F-]){re.escape(term)}(?![\w\u0900-\u097F-])", re.IGNORECASE)
    return re.compile(rf"(?<![\w-]){re.escape(term)}(?![\w-])", re.IGNORECASE)


_VAGUE_RES = [(t, _term_regex(t)) for t in VAGUE_TERMS]
_HEDGE_RES = [(t, _term_regex(t)) for t in HEDGE_TERMS]
_INJECTION_RES = [re.compile(p, re.IGNORECASE) for p in INJECTION_PATTERNS]


@dataclass(frozen=True)
class Span:
    text: str
    start: int
    end: int


def find_terms(text: str, regexes: list[tuple[str, re.Pattern[str]]]) -> list[Span]:
    """Find non-overlapping term occurrences, longest terms first; returns exact source casing."""
    taken: list[tuple[int, int]] = []
    found: list[Span] = []
    for _term, rx in regexes:
        for m in rx.finditer(text):
            if any(m.start() < e and s < m.end() for s, e in taken):
                continue
            taken.append((m.start(), m.end()))
            found.append(Span(m.group(0), m.start(), m.end()))
    return sorted(found, key=lambda s: s.start)


def find_vague_terms(text: str) -> list[Span]:
    return find_terms(text, _VAGUE_RES)


def find_hedges(text: str) -> list[Span]:
    return find_terms(text, _HEDGE_RES)


def is_hedged(text: str) -> bool:
    return bool(find_hedges(text))


def injection_suspected(text: str) -> bool:
    return any(rx.search(text) for rx in _INJECTION_RES)


def locate(quote: str, source: str, *, prefer_after: int = 0) -> tuple[int, int] | None:
    """Exact substring match only — no normalisation, no fuzzy matching."""
    if not quote or not quote.strip():
        return None
    idx = source.find(quote, prefer_after)
    if idx < 0:
        idx = source.find(quote)
    if idx < 0:
        return None
    return idx, idx + len(quote)


def verify_vague_terms(terms: list[str], source: str) -> tuple[list[Span], list[str]]:
    """Keep only vague terms that occur verbatim in the source."""
    ok: list[Span] = []
    rejected: list[str] = []
    seen: set[tuple[int, int]] = set()
    for t in terms:
        pos = locate(t, source)
        if pos is None:
            rejected.append(t)
            continue
        if pos not in seen:
            seen.add(pos)
            ok.append(Span(t, pos[0], pos[1]))
    return sorted(ok, key=lambda s: s.start), rejected


_SENTENCE_RE = re.compile(r"[^.!?\n।]+[.!?।]*")


def sentences(text: str, base: int = 0) -> list[Span]:
    """Split into sentences (keeps exact substrings and offsets). Trailing punctuation dropped."""
    out: list[Span] = []
    for m in _SENTENCE_RE.finditer(text):
        raw = m.group(0)
        stripped = raw.strip().rstrip(".!।")  # keep "?" — it is part of a question quote
        if not stripped:
            continue
        lead = len(raw) - len(raw.lstrip())
        start = base + m.start() + lead
        out.append(Span(stripped, start, start + len(stripped)))
    return out


def clause_around(text: str, start: int, end: int, *, split_and: bool = False) -> Span:
    """Smallest clause containing [start, end): bounded by sentence punctuation and commas
    (and optionally ' and '). Returned text is an exact substring of `text`."""
    def is_sep(i: int) -> bool:
        ch = text[i]
        if ch in ",.":
            # "25,000" and "1.5" are numbers, not clause boundaries.
            prev_digit = i > 0 and text[i - 1].isdigit()
            next_digit = i + 1 < len(text) and text[i + 1].isdigit()
            return not (prev_digit and next_digit)
        return ch in "!?;\n।"

    left = start
    while left > 0 and not is_sep(left - 1):
        left -= 1
    right = end
    while right < len(text) and not is_sep(right):
        right += 1
    if split_and:
        # Narrow to the " and "-separated piece containing the match.
        for m in re.finditer(r"\s+and\s+", text[left:right]):
            a, b = left + m.start(), left + m.end()
            if b <= start:
                left = b
            elif a >= end:
                right = a
                break
    raw = text[left:right]
    lead = len(raw) - len(raw.lstrip())
    trail = len(raw) - len(raw.rstrip())
    s, e = left + lead, right - trail
    return Span(text[s:e], s, e)
