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
    gmail_client_id: str | None = None
    gmail_client_secret: str | None = None
    gmail_redirect_uri: str = "http://127.0.0.1:8000/api/integrations/gmail/callback"
    gmail_token_encryption_key: str | None = None
    gmail_mcp_url: str = "https://gmailmcp.googleapis.com/mcp/v1"
    frontend_url: str = "http://localhost:5173"
    gmail_pubsub_topic: str | None = None
    gmail_pubsub_audience: str | None = None
    gmail_pubsub_service_account: str | None = None

    @property
    def llm_configured(self) -> bool:
        return self.llm_enabled and bool(self.groq_api_key)

    @property
    def gmail_configured(self) -> bool:
        return bool(self.gmail_client_id and self.gmail_client_secret and self.gmail_token_encryption_key)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    _load_dotenv(BACKEND_DIR / ".env")
    is_vercel = _bool("VERCEL", False)
    vercel_host = (os.environ.get("VERCEL_PROJECT_PRODUCTION_URL") or os.environ.get("VERCEL_URL") or "").strip()
    default_db = "sqlite:////tmp/briefready.db" if is_vercel else f"sqlite:///{(BACKEND_DIR / 'briefready.db').as_posix()}"
    default_redirect = (
        f"https://{vercel_host}/api/integrations/gmail/callback"
        if vercel_host
        else "http://127.0.0.1:8000/api/integrations/gmail/callback"
    )
    default_frontend = "" if is_vercel else "http://localhost:5173"
    cors = [
        o.strip()
        for o in os.environ.get(
            "BRIEFREADY_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173"
        ).split(",")
        if o.strip()
    ]
    if vercel_host:
        vercel_origin = f"https://{vercel_host}"
        if vercel_origin not in cors:
            cors.append(vercel_origin)
    return Settings(
        database_url=os.environ.get("DATABASE_URL", default_db),
        groq_api_key=(os.environ.get("GROQ_API_KEY") or "").strip() or None,
        model=os.environ.get("BRIEFREADY_MODEL", "openai/gpt-oss-120b").strip(),
        llm_enabled=_bool("BRIEFREADY_LLM_ENABLED", True),
        llm_timeout_seconds=float(os.environ.get("BRIEFREADY_LLM_TIMEOUT_SECONDS", "60")),
        llm_max_retries=int(os.environ.get("BRIEFREADY_LLM_MAX_RETRIES", "2")),
        llm_output_mode=os.environ.get("BRIEFREADY_LLM_OUTPUT_MODE", "auto").strip().lower(),
        auth_mode=os.environ.get("BRIEFREADY_AUTH_MODE", "dev").strip().lower(),
        cors_origins=cors,
        rate_limit_per_minute=int(os.environ.get("BRIEFREADY_RATE_LIMIT_PER_MINUTE", "20")),
        max_input_chars=int(os.environ.get("BRIEFREADY_MAX_INPUT_CHARS", "6000")),
        auto_migrate=_bool("BRIEFREADY_AUTO_MIGRATE", True),
        gmail_client_id=(os.environ.get("GMAIL_CLIENT_ID") or "").strip() or None,
        gmail_client_secret=(os.environ.get("GMAIL_CLIENT_SECRET") or "").strip() or None,
        gmail_redirect_uri=os.environ.get("GMAIL_REDIRECT_URI", default_redirect).strip(),
        gmail_token_encryption_key=(os.environ.get("GMAIL_TOKEN_ENCRYPTION_KEY") or "").strip() or None,
        gmail_mcp_url=os.environ.get("GMAIL_MCP_URL", "https://gmailmcp.googleapis.com/mcp/v1").strip(),
        frontend_url=(os.environ.get("BRIEFREADY_FRONTEND_URL") or os.environ.get("FRONTEND_URL") or default_frontend).strip().rstrip("/"),
        gmail_pubsub_topic=(os.environ.get("GMAIL_PUBSUB_TOPIC") or "").strip() or None,
        gmail_pubsub_audience=(os.environ.get("GMAIL_PUBSUB_AUDIENCE") or "").strip() or None,
        gmail_pubsub_service_account=(os.environ.get("GMAIL_PUBSUB_SERVICE_ACCOUNT") or "").strip() or None,
    )
