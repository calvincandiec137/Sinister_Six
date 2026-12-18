"""BriefReady API. Run: uvicorn app.main:app --reload  (from backend/)."""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import BACKEND_DIR, get_settings
from .errors import install_handlers
from .routes import analyse, clarify, draft, invoices, meta, projects, proposals, scope

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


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
    yield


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
    for r in (meta, analyse, clarify, draft, scope, projects, proposals, invoices):
        app.include_router(r.router)
    return app


app = create_app()
