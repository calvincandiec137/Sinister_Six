"""BriefReady API. Run: uvicorn app.main:app --reload  (from backend/)."""
from __future__ import annotations

import logging
import asyncio
import re
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from .config import BACKEND_DIR, get_settings
from .db import new_session
from .errors import install_handlers
from .models import GmailConnection
from .routes import analyse, clarify, draft, integrations, invoices, meta, policy, projects, proposals, scope
from .services.gmail import ensure_watch

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


class OAuthAccessLogFilter(logging.Filter):
    """Hide one-time OAuth codes and state values from Uvicorn access logs."""
    _sensitive_query = re.compile(r"([?&](?:code|state)=)[^&\s]+", re.IGNORECASE)

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple) and len(record.args) >= 3:
            args = list(record.args)
            args[2] = self._sensitive_query.sub(r"\1[REDACTED]", str(args[2]))
            record.args = tuple(args)
        return True


logging.getLogger("uvicorn.access").addFilter(OAuthAccessLogFilter())


def _renew_gmail_watches() -> None:
    db = new_session()
    try:
        connections = db.scalars(select(GmailConnection).where(
            GmailConnection.status == "connected")).all()
        for connection in connections:
            try:
                ensure_watch(db, connection)
            except Exception:
                logging.getLogger(__name__).exception(
                    "Gmail watch renewal failed for connection %s", connection.id)
    finally:
        db.close()


def run_migrations() -> None:
    from alembic import command
    from alembic.config import Config

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", get_settings().database_url)
    command.upgrade(cfg, "head")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    if get_settings().auto_migrate:
        run_migrations()
    renewal_task = None
    settings = get_settings()
    if settings.gmail_pubsub_topic:
        async def renew_watches() -> None:
            while True:
                await asyncio.to_thread(_renew_gmail_watches)
                await asyncio.sleep(24 * 60 * 60)

        renewal_task = asyncio.create_task(renew_watches(), name="gmail-watch-renewal")
    yield
    if renewal_task is not None:
        renewal_task.cancel()
        try:
            await renewal_task
        except asyncio.CancelledError:
            pass


def create_app(*, migrate: bool = True) -> FastAPI:
    app = FastAPI(
        title="BriefReady API",
        version="2.0.0",
        description="Evidence-locked client requirement analysis. AI proposes; code verifies; humans decide.",
        lifespan=lifespan if migrate else None,
    )
    app.add_middleware(CORSMiddleware, allow_origins=get_settings().cors_origins, allow_credentials=False,
                       allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE"], allow_headers=["Authorization", "Content-Type"])
    install_handlers(app)
    for r in (meta, analyse, clarify, draft, policy, scope, projects, integrations, proposals, invoices):
        app.include_router(r.router)
    app.include_router(integrations.webhook_router)
    return app


app = create_app()
