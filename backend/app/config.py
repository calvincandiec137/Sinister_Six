"""Central configuration. Values come from environment variables (optionally a local .env file).

No secrets are hard-coded. GROQ_API_KEY is only read here and handed to the LLM client.
"""
from __future__ import annotations

import os
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv(path: Path) -> None:
    """Load backend/.env with python-dotenv. Real environment variables always win (override=False).
    BRIEFREADY_DISABLE_DOTENV=1 skips it (the unit tests use this so they never pick up a real key)."""
    if _bool("BRIEFREADY_DISABLE_DOTENV", False) or not path.is_file():
        return
    from dotenv import load_dotenv

    load_dotenv(path, override=False)


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Settings:
    database_url: str
    groq_api_key: str | None
    model: str
    llm_enabled: bool
    llm_timeout_seconds: float
    llm_max_retries: int
    llm_output_mode: str  # auto | strict | json_schema | json_object
    auth_mode: str  # "dev" (single local user) or "token" (Bearer API tokens)
    cors_origins: list[str] = field(default_factory=list)
    rate_limit_per_minute: int = 20
    max_input_chars: int = 6000
    auto_migrate: bool = True

    @property
    def llm_configured(self) -> bool:
        return self.llm_enabled and bool(self.groq_api_key)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    _load_dotenv(BACKEND_DIR / ".env")
    default_db = f"sqlite:///{(BACKEND_DIR / 'briefready.db').as_posix()}"
    return Settings(
        database_url=os.environ.get("DATABASE_URL", default_db),
        groq_api_key=(os.environ.get("GROQ_API_KEY") or "").strip() or None,
        model=os.environ.get("BRIEFREADY_MODEL", "openai/gpt-oss-120b").strip(),
        llm_enabled=_bool("BRIEFREADY_LLM_ENABLED", True),
        llm_timeout_seconds=float(os.environ.get("BRIEFREADY_LLM_TIMEOUT_SECONDS", "60")),
        llm_max_retries=int(os.environ.get("BRIEFREADY_LLM_MAX_RETRIES", "2")),
        llm_output_mode=os.environ.get("BRIEFREADY_LLM_OUTPUT_MODE", "auto").strip().lower(),
        auth_mode=os.environ.get("BRIEFREADY_AUTH_MODE", "dev").strip().lower(),
        cors_origins=[
            o.strip()
            for o in os.environ.get(
                "BRIEFREADY_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
            ).split(",")
            if o.strip()
        ],
        rate_limit_per_minute=int(os.environ.get("BRIEFREADY_RATE_LIMIT_PER_MINUTE", "20")),
        max_input_chars=int(os.environ.get("BRIEFREADY_MAX_INPUT_CHARS", "6000")),
        auto_migrate=_bool("BRIEFREADY_AUTO_MIGRATE", True),
    )
