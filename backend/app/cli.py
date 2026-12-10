"""Admin CLI.  python -m app.cli migrate | create-user "Name" [email] | check-ai"""
from __future__ import annotations

import sys

from .auth import hash_token, new_token
from .db import get_db
from .main import run_migrations
from .models import User


def main(argv: list[str]) -> int:
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__)
        return 0
    if argv[0] == "migrate":
        run_migrations()
        print("Database is up to date.")
        return 0
    if argv[0] == "create-user" and len(argv) >= 2:
        run_migrations()
        db = next(get_db())
        token = new_token()
        user = User(display_name=argv[1], email=argv[2] if len(argv) > 2 else None, api_token_hash=hash_token(token))
        db.add(user)
        db.commit()
        print(f"Created user #{user.id}. API token (shown once): {token}")
        return 0
    if argv[0] == "check-ai":
        return check_ai()
    print(__doc__)
    return 1


def check_ai() -> int:
    """Verify GROQ_API_KEY works, the configured model is available, and strict JSON output parses."""
    from .llm.client import get_provider, provider_status
    from .llm.structured import generate
    from .schemas.agents import ProjectTypeOutput

    from .llm.client import LLMUnavailable

    p = get_provider()
    st = provider_status()
    if p is None:
        print(f"[FAIL] AI is off, running rules-only: {st['reason']}")
        return 1
    print(f"Key loaded (not shown). Model: {st['model']}  Output mode: {st['output_mode']}")
    try:
        if not p.model_available():  # type: ignore[attr-defined]
            print(f"[FAIL] Model '{p.model}' is not listed for this Groq account. "  # type: ignore[attr-defined]
                  "Set BRIEFREADY_MODEL in backend/.env.")
            return 2
        print("[OK] API key accepted and model is available.")
        out, _, _ = generate(p, purpose="project_type", system="Classify the request. Return JSON only.",
                             user="<client_request>I need an online store to sell shoes.</client_request>",
                             model_cls=ProjectTypeOutput, validate=lambda o: ([], []), max_tokens=1000)
        print(f"[OK] Live structured-output call succeeded (project_type={out.project_type}).")
        return 0
    except LLMUnavailable as exc:
        print(f"[FAIL] {exc}")
        return 2
    except Exception as exc:  # never prints the key
        print(f"[FAIL] {type(exc).__name__}: {exc}")
        return 2


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
