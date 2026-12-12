"""Auth, authorisation, privacy, rate limiting, error envelope and migrations."""
from __future__ import annotations

from pathlib import Path

from app import ratelimit
from app.auth import hash_token
from app.config import get_settings
from app.engine.privacy import mask_text, unmask
from app.models import User

from .conftest import GYM, SALON, analyse


def test_masking_and_restore():
    r = mask_text(GYM, names=["Rohan"])
    assert "rohan.demo@example.com" not in r.masked and "[EMAIL_1]" in r.masked and "[PHONE_1]" in r.masked
    assert "INR 25,000" in r.masked  # amounts are not phone numbers
    assert unmask(r.masked, r.mapping) == GYM
    assert "[NAME_1]" in mask_text("Hi, Priya here.", names=["Priya"]).masked


def _token_user(name: str) -> str:
    from app import db as dbmod
    s = next(dbmod.get_db())
    token = f"tok-{name}"
    s.add(User(display_name=name, api_token_hash=hash_token(token)))
    s.commit()
    return token


def test_token_auth_and_cross_project_isolation(client, monkeypatch):
    monkeypatch.setenv("BRIEFREADY_AUTH_MODE", "token")
    get_settings.cache_clear()
    a, b = _token_user("alice"), _token_user("bob")
    assert client.get("/api/dashboard").status_code == 401
    assert client.get("/api/dashboard", headers={"Authorization": "Bearer nope"}).status_code == 401
    ha, hb = {"Authorization": f"Bearer {a}"}, {"Authorization": f"Bearer {b}"}
    r = client.post("/api/analyse", json={"text": SALON}, headers=ha)
    pid = r.json()["project"]["id"]
    for method, url, body in (("get", f"/api/projects/{pid}", None), ("get", f"/api/projects/{pid}/brief", None),
                              ("get", f"/api/projects/{pid}/timeline", None),
                              ("patch", f"/api/projects/{pid}/decisions", {"updates": [{"decision_id": "pages", "value": "x"}]}),
                              ("post", "/api/clarify", {"project_id": pid, "reply_text": "one two three four"}),
                              ("post", "/api/scope-check", {"project_id": pid, "text": "one two three four"}),
                              ("post", "/api/draft", {"project_id": pid})):
        resp = getattr(client, method)(url, headers=hb, **({"json": body} if body else {}))
        assert resp.status_code == 404, (url, resp.status_code)
    assert client.get("/api/dashboard", headers=hb).json()["projects"] == []
    assert client.get(f"/api/projects/{pid}", headers=ha).status_code == 200


def test_rate_limit(client, monkeypatch):
    monkeypatch.setenv("BRIEFREADY_RATE_LIMIT_PER_MINUTE", "2")
    get_settings.cache_clear()
    ratelimit.reset()
    analyse(client)
    analyse(client)
    r = client.post("/api/analyse", json={"text": SALON})
    assert r.status_code == 429 and r.json()["error"]["code"] == "RATE_LIMITED" and "Retry-After" in r.headers


def test_error_envelope_and_404(client):
    r = client.get("/api/projects/999")
    assert r.status_code == 404 and r.json() == {"error": {"code": "NOT_FOUND", "message": "Project not found."}}


def test_health_reports_rules_only_without_key(client):
    h = client.get("/api/health").json()
    assert h["ok"] and h["ai"]["mode"] == "rules_only"


def test_alembic_migration_creates_schema(tmp_path: Path, monkeypatch):
    from sqlalchemy import create_engine, inspect

    from app.main import run_migrations
    url = f"sqlite:///{(tmp_path / 'm.db').as_posix()}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    run_migrations()
    tables = set(inspect(create_engine(url)).get_table_names())
    assert {"users", "clients", "projects", "messages", "decisions", "decision_history", "brief_versions",
            "question_rounds", "questions", "reply_proposals", "drafts", "approvals", "scope_findings",
            "exclusions", "audit_events", "policy_settings", "policy_versions", "policy_agent_logs"} <= tables
