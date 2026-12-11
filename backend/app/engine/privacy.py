"""Privacy Shield — server-side port of frontend/src/shield/mask.ts plus client-name masking.

Runs before ANY model call. The placeholder -> original mapping is returned separately and is
never included in a prompt. Masking is best-effort: it can miss unusual formats and does not detect
organisation names automatically; the UI says so.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field

EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
LINK_RE = re.compile(r"\bhttps?://[^\s]+", re.IGNORECASE)
PHONE_RE = re.compile(r"(?:\+?\d{1,3}[\s-]?)?(?:\d[\s-]?){8,12}\d")
HANDLE_RE = re.compile(r"(^|\s)(@[A-Za-z0-9_]{2,})")
PLACEHOLDER_RE = re.compile(r"\[(NAME|EMAIL|PHONE|LINK|HANDLE|ORGANIZATION)_(\d+)\]")


@dataclass
class MaskResult:
    masked: str
    mapping: dict[str, str] = field(default_factory=dict)
    counts: dict[str, int] = field(default_factory=dict)


def mask_text(text: str, *, names: list[str] | None = None) -> MaskResult:
    mapping: dict[str, str] = {}
    counts = {"email": 0, "link": 0, "phone": 0, "handle": 0, "name": 0}
    out = text

    def sub(pattern: re.Pattern[str], kind: str, label: str, s: str) -> str:
        def repl(m: re.Match[str]) -> str:
            original = m.group(0)
            if kind == "phone" and len(re.sub(r"\D", "", original)) < 8:
                return original  # amounts like 25,000 are not phone numbers
            for ph, val in mapping.items():  # same value -> same placeholder
                if val == original and ph.startswith(f"[{label}_"):
                    return ph
            counts[kind] += 1
            ph = f"[{label}_{counts[kind]}]"
            mapping[ph] = original
            return ph

        return pattern.sub(repl, s)

    out = sub(EMAIL_RE, "email", "EMAIL", out)
    out = sub(LINK_RE, "link", "LINK", out)
    out = sub(PHONE_RE, "phone", "PHONE", out)

    def handle_repl(m: re.Match[str]) -> str:
        counts["handle"] += 1
        ph = f"[HANDLE_{counts['handle']}]"
        mapping[ph] = m.group(2)
        return f"{m.group(1)}{ph}"

    out = HANDLE_RE.sub(handle_repl, out)

    # Client names known to the project (full name first, then first name).
    for name in sorted({n.strip() for n in (names or []) if n and len(n.strip()) >= 2}, key=len, reverse=True):
        pattern = re.compile(rf"\b{re.escape(name)}\b", re.IGNORECASE)
        if pattern.search(out):
            existing = next((ph for ph, v in mapping.items() if v.lower() == name.lower() and ph.startswith("[NAME_")), None)
            if existing is None:
                counts["name"] += 1
                existing = f"[NAME_{counts['name']}]"
                mapping[existing] = name
            out = pattern.sub(existing, out)

    return MaskResult(masked=out, mapping=mapping, counts=counts)


def unmask(text: str, mapping: dict[str, str]) -> str:
    return PLACEHOLDER_RE.sub(lambda m: mapping.get(m.group(0), m.group(0)), text)
