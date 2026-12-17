"""Proposal Builder: estimates, totals, duplicates, approval gating, scope exclusion, change detection,
manual edits across regeneration, PDF content and ownership."""
from __future__ import annotations

import io
from datetime import date
from decimal import Decimal
from pathlib import Path

import pytest

from app.config import get_settings
from app.proposal import engine, rules

from .conftest import SALON, SALON_REPLY, analyse
from .test_security import _token_user


# ------------------------------------------------------------------ helpers

def ready_project(client, headers=None) -> int:
    """Salon request + the client's reply applied: the brief is ready to quote."""
    kw = {"headers": headers} if headers else {}
    r = client.post("/api/analyse", json={"text": SALON, "client_name": "Priya", "business": "salon"}, **kw)
    assert r.status_code == 201, r.text
    pid = r.json()["project"]["id"]
    ws = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY}, **kw).json()["workspace"]
    ids = [p["id"] for p in ws["proposals"] if p["state"] == "pending"]
    if ids:
        assert client.post(f"/api/projects/{pid}/proposals/apply", json={"proposal_ids": ids}, **kw).status_code == 200
    return pid


def state(client, pid, **kw) -> dict:
    r = client.get(f"/api/projects/{pid}/proposal", **kw)
    assert r.status_code == 200, r.text
    return r.json()


def confirm_suggested(client, pid, **kw) -> dict:
    st = state(client, pid, **kw)
    items = [{"key": s["key"], "name": s["name"], "quantity": s["quantity"], "complexity": s["complexity"], "source": s["source"]}
             for s in st["suggestions"]]
    r = client.put(f"/api/projects/{pid}/proposal/features", json={"items": items}, **kw)
    assert r.status_code == 200, r.text
    return r.json()


def generated(client, **kw) -> tuple[int, dict]:
    pid = ready_project(client, kw.get("headers"))
    assert client.post(f"/api/projects/{pid}/brief/approve", **kw).status_code == 200
    confirm_suggested(client, pid, **kw)
    r = client.post(f"/api/projects/{pid}/proposal/generate", json={}, **kw)
    assert r.status_code == 200, r.text
    return pid, r.json()


def all_tasks(st: dict) -> list[dict]:
    return [t for c in st["proposal"]["components"] for t in c["tasks"]]


def task(st: dict, key: str) -> dict:
    return next(t for t in all_tasks(st) if t["key"] == key)


# ------------------------------------------------------------------ estimates and totals (pure)

def test_estimate_formula_and_half_hour_rounding():
    assert engine.estimate(Decimal("2"), "medium", 5) == Decimal("15.0")  # 2 x 1.5 x 5
    assert engine.estimate(Decimal("3"), "medium") == Decimal("4.5")
    assert engine.estimate(Decimal("6"), "high") == Decimal("12")
    assert engine.estimate(Decimal("4"), "low") == Decimal("4")
    assert engine.round_half(Decimal("2.2")) == Decimal("2.0")
    assert engine.round_half(Decimal("2.25")) == Decimal("2.5")  # halves round up
    assert engine.round_half(Decimal("2.3")) == Decimal("2.5")
    assert engine.round_half(Decimal("2.74")) == Decimal("2.5")
    assert engine.round_half(Decimal("2.75")) == Decimal("3.0")


def test_totals_are_sums_of_rounded_task_costs():
    tasks = [{"component": "A", "hours": Decimal("0.5")}, {"component": "A", "hours": Decimal("0.5")}]
    t = engine.totals(tasks, Decimal("333.33"), ["A"])
    assert engine.task_cost(Decimal("0.5"), Decimal("333.33")) == Decimal("166.67")
    assert t["components"][0]["cost"] == Decimal("333.34")  # by task, not 1 h x 333.33
    assert t["total"] == Decimal("333.34") and t["total_hours"] == Decimal("1.0")
    many = [{"component": c, "hours": Decimal(h)} for c, h in (("A", "1.5"), ("B", "2.5"), ("B", "4"))]
    tt = engine.totals(many, Decimal("999.99"), ["A", "B"])
    assert tt["total"] == sum(c["cost"] for c in tt["components"])
    assert tt["components"][1]["cost"] == engine.task_cost(Decimal("2.5"), Decimal("999.99")) + engine.task_cost(Decimal("4"), Decimal("999.99"))
    assert engine.fmt_inr(Decimal("123456.5")) == "₹1,23,456.50"
    assert engine.fmt_inr(Decimal("999")) == "₹999.00"


def test_build_tasks_has_no_duplicates():
    feats = [{"key": "booking", "name": "Online booking", "complexity": "medium"},
             {"key": "booking", "name": "Online booking", "complexity": "high"},
             {"key": None, "name": "Blog", "custom_hours": "5"}, {"key": None, "name": " blog ", "custom_hours": "9"},
             {"key": "pages", "name": "Pages", "quantity": 3, "complexity": "low"}]
    tasks = engine.build_tasks(feats)
    keys = [t.key for t in tasks]
    assert len(keys) == len(set(keys))
    assert [t.key for t in tasks if t.key.startswith("booking.")] == list(rules.FEATURES["booking"].tasks)
    blog = [t for t in tasks if t.name.lower() == "blog"]
    assert len(blog) == 1 and blog[0].hours == Decimal("5") and blog[0].source_kind == "manual" and blog[0].is_manually_edited
    pages = next(t for t in tasks if t.key == "pages.responsive")
    assert pages.hours == Decimal("6") and pages.quantity == 3
    # Supporting features always use complexity Low.
    sup = engine.build_tasks([{"key": "deployment", "name": "Deployment", "complexity": "high"}])[0]
    assert sup.complexity == "low" and sup.hours == Decimal("3") and sup.source_kind == "supporting"


def test_quantity_and_deadline_parsing():
    assert engine.parse_quantity("five pages: home, services, prices, gallery, contact") == 5
    assert engine.parse_quantity("a landing page with a contact form") == 1
    assert engine.parse_quantity("12 pages") == 12
    assert engine.parse_quantity("home, about, services, contact") == 4
    assert engine.parse_quantity("a modern site") is None
    today = date(2026, 12, 17)
    assert engine.parse_deadline("Please launch before 1 March", today) == date(2027, 3, 1)
    assert engine.parse_deadline("by 20 December", today) == date(2026, 12, 20)
    assert engine.parse_deadline("15/03/2027", today) == date(2027, 3, 15)
    assert engine.parse_deadline("live in 3 weeks", today) == date(2027, 1, 7)
    assert engine.parse_deadline("soon", today) is None


def test_deadline_working_days_check():
    mon = date(2026, 12, 14)
    assert engine.working_days(mon, date(2026, 12, 20), rules.DEFAULT_WORKDAYS) == 5  # Mon..Sun, 5 workdays
    assert engine.working_days(mon, date(2026, 12, 27), [0, 1, 2, 3, 4, 5]) == 12
    ok = engine.deadline_check(Decimal("30"), mon, date(2026, 12, 18), Decimal("6"), rules.DEFAULT_WORKDAYS)
    assert ok["fits"] and ok["available_days"] == 5
    over = engine.deadline_check(Decimal("31"), mon, date(2026, 12, 18), Decimal("6"), rules.DEFAULT_WORKDAYS)
    assert over["fits"] is False and over["short_by_hours"] == Decimal("1") and "Does not fit" in over["message"]


# ------------------------------------------------------------------ scope only from confirmed decisions

def test_unclear_and_missing_decisions_never_become_scope():
    items = [
        {"key": "features", "label": "Features", "status": "unclear", "value": None, "quote": "online booking and payments"},
        {"key": "pages", "label": "Pages", "status": "missing", "value": None, "quote": None},
        {"key": "booking_payment", "label": "Payment at booking", "status": "confirmed", "value": "No payment at booking"},
        {"key": "seo_note", "label": "Notes", "status": "confirmed", "value": "We need SEO, but no login"},
    ]
    keys = {s.key for s in engine.suggest_features(items)}
    assert "booking" not in keys and "pages" not in keys  # only in unclear / missing items
    assert "payment" not in keys  # confirmed, but negated
    assert "seo" in keys and "authentication" not in keys  # "no login" is negated
    assert {q["decision_id"] for q in engine.open_questions(items)} == {"features", "pages"}


def test_confirm_drops_sources_that_are_not_confirmed(client):
    pid = ready_project(client)
    client.post(f"/api/projects/{pid}/brief/approve")
    st = state(client, pid)
    unclear = next(q for q in st["open_questions"])
    items = [{"key": "seo", "name": "Basic SEO", "complexity": "low", "source": {"decision_id": unclear["decision_id"]}},
             {"key": "pages", "name": "Pages", "quantity": 5, "complexity": "medium", "source": {"decision_id": "pages"}}]
    st = client.put(f"/api/projects/{pid}/proposal/features", json={"items": items}).json()
    by = {i["key"]: i for i in st["features"]["items"]}
    assert by["seo"]["source"] is None  # an unclear/missing item is never cited as scope
    assert by["pages"]["source"]["decision_id"] == "pages"
    assert all(q["decision_id"] not in {s["decision_id"] for s in st["brief"]["confirmed_scope"]} for q in st["open_questions"])


# ------------------------------------------------------------------ approval gating

def test_generation_is_blocked_until_the_brief_is_approved(client):
    ws = analyse(client)  # salon request only: not ready to quote
    pid = ws["project"]["id"]
    st = state(client, pid)
    assert st["brief"]["ready_to_quote"] is False and st["brief"]["can_approve"] is False
    assert any("not ready to quote" in r for r in st["blocked_reasons"])
    r = client.post(f"/api/projects/{pid}/brief/approve")
    assert r.status_code == 409 and r.json()["error"]["code"] == "NOT_READY"

    pid = ready_project(client)
    assert state(client, pid)["brief"]["can_approve"] is True
    r = client.put(f"/api/projects/{pid}/proposal/features", json={"items": [{"key": "seo", "name": "SEO"}]})
    assert r.status_code == 409 and r.json()["error"]["code"] == "BRIEF_NOT_APPROVED"
    r = client.post(f"/api/projects/{pid}/proposal/generate", json={})
    assert r.status_code == 409 and r.json()["error"]["code"] == "BRIEF_NOT_APPROVED"
    assert client.post(f"/api/projects/{pid}/brief/approve").json()["brief"]["approval"]["status"] == "approved"
    r = client.post(f"/api/projects/{pid}/proposal/generate", json={})
    assert r.status_code == 409 and r.json()["error"]["code"] == "FEATURES_NOT_CONFIRMED"


def test_feature_confirmation_requires_quantities_and_custom_hours(client):
    pid = ready_project(client)
    client.post(f"/api/projects/{pid}/brief/approve")
    r = client.put(f"/api/projects/{pid}/proposal/features", json={"items": [{"key": "pages", "name": "Pages", "quantity": None}]})
    assert r.status_code == 422 and r.json()["error"]["code"] == "QUANTITY_REQUIRED"
    r = client.put(f"/api/projects/{pid}/proposal/features", json={"items": [{"name": "Blog"}]})
    assert r.status_code == 422 and r.json()["error"]["code"] == "HOURS_REQUIRED"


def test_generated_breakdown_matches_the_rules(client):
    pid, st = generated(client)
    p = st["proposal"]
    assert p["generated"] and p["revision"] == 1
    pages = task(st, "pages.responsive")
    assert pages["quantity"] == 5 and pages["hours"] == "15.0" and pages["source"]["decision_id"] == "pages"
    assert task(st, "qa.functional")["source_text"] == "Supporting task"
    assert task(st, "booking.logic")["source_text"].startswith("From ")
    for c in p["components"]:
        assert Decimal(c["hours"]) == sum(Decimal(t["hours"]) for t in c["tasks"])
    assert Decimal(p["total_hours"]) == sum(Decimal(c["hours"]) for c in p["components"])
    assert p["total"] is None  # no rate yet
    st = client.patch(f"/api/projects/{pid}/proposal", json={"hourly_rate": "333.33"}).json()
    p = st["proposal"]
    for c in p["components"]:
        assert Decimal(c["cost"]) == sum(Decimal(t["cost"]) for t in c["tasks"])
    assert Decimal(p["total"]) == sum(Decimal(c["cost"]) for c in p["components"])
    keys = [t["key"] for t in all_tasks(st)]
    assert len(keys) == len(set(keys))


# ------------------------------------------------------------------ manual edits across regeneration

def test_manual_edits_and_deletions_survive_regeneration_and_reload(client):
    pid, st = generated(client)
    base = f"/api/projects/{pid}/proposal"
    ui = task(st, "design.ui")
    st = client.patch(f"{base}/tasks/{ui['id']}", json={"hours": "11"}).json()
    assert task(st, "design.ui")["is_manually_edited"] and task(st, "design.ui")["hours"] == "11.0"
    st = client.delete(f"{base}/tasks/{task(st, 'launch.documentation')['id']}").json()
    r = client.post(f"{base}/tasks", json={"component": "Pages", "name": "Content upload", "hours": "2.2"})
    assert r.status_code == 201
    st = client.delete(f"{base}/components", params={"name": "Booking"}).json()
    assert not any(t["key"].startswith("booking.") for t in all_tasks(st))

    for _ in range(2):  # regenerate, then reload
        st = client.post(f"{base}/generate", json={}).json()
        st = state(client, pid)
        keys = {t["key"] for t in all_tasks(st)}
        assert task(st, "design.ui")["hours"] == "11.0"
        assert "launch.documentation" not in keys
        assert not any(k.startswith("booking.") for k in keys)
        manual = task(st, "manual:pages:content upload")
        assert manual["hours"] == "2.0" and manual["source_text"] == "Added manually" and manual["is_manually_edited"]
        assert st["proposal"]["has_customisations"]

    st = client.post(f"{base}/generate", json={"replace_customisations": True}).json()
    keys = {t["key"] for t in all_tasks(st)}
    assert task(st, "design.ui")["hours"] == "9.0" and not task(st, "design.ui")["is_manually_edited"]
    assert "launch.documentation" in keys and "booking.logic" in keys and "manual:pages:content upload" not in keys
    assert not st["proposal"]["has_customisations"]


def test_manual_task_keys_include_the_component(client):
    pid, _ = generated(client)
    base = f"/api/projects/{pid}/proposal/tasks"
    assert client.post(base, json={"component": "Pages", "name": "Review call", "hours": "1"}).status_code == 201
    assert client.post(base, json={"component": "Features", "name": "Review call", "hours": "1"}).status_code == 201
    r = client.post(base, json={"component": "Pages", "name": " review CALL ", "hours": "3"})
    assert r.status_code == 409 and r.json()["error"]["code"] == "DUPLICATE_TASK"
    st = state(client, pid)
    assert {"manual:pages:review call", "manual:features:review call"} <= {t["key"] for t in all_tasks(st)}


def test_renamed_component_is_kept_on_regeneration(client):
    pid, _ = generated(client)
    base = f"/api/projects/{pid}/proposal"
    st = client.patch(f"{base}/components", json={"old": "Booking", "new": "Appointments"}).json()
    assert task(st, "booking.logic")["component"] == "Appointments"
    st = client.post(f"{base}/generate", json={}).json()
    names = [c["name"] for c in st["proposal"]["components"]]
    assert "Appointments" in names and "Booking" not in names
    keys = [t["key"] for t in all_tasks(st)]
    assert len(keys) == len(set(keys))


# ------------------------------------------------------------------ change detection

def test_brief_changes_are_detected_and_never_applied_automatically(client):
    pid, st = generated(client)
    client.patch(f"/api/projects/{pid}/proposal", json={"hourly_rate": "1000"})
    before = all_tasks(state(client, pid))
    r = client.patch(f"/api/projects/{pid}/decisions", json={"updates": [{"decision_id": "budget", "status": "confirmed", "value": "INR 55,000"}]})
    assert r.status_code == 200, r.text
    st = state(client, pid)
    assert st["brief_changed"] and any("Budget" in c and "INR 55,000" in c for c in st["changes"])
    assert st["brief"]["approval"]["status"] == "stale"
    assert all_tasks(st) == before  # nothing updated automatically

    r = client.get(f"/api/projects/{pid}/proposal/pdf")
    assert r.status_code == 409 and r.json()["error"]["code"] == "BRIEF_CHANGED" and r.json()["error"]["details"]["changes"]
    assert client.get(f"/api/projects/{pid}/proposal/pdf", params={"acknowledge_changes": True}).status_code == 200

    r = client.post(f"/api/projects/{pid}/proposal/generate", json={})
    assert r.status_code == 409 and r.json()["error"]["code"] == "BRIEF_NOT_APPROVED"
    client.post(f"/api/projects/{pid}/brief/approve")
    r = client.post(f"/api/projects/{pid}/proposal/generate", json={})
    assert r.status_code == 409 and r.json()["error"]["code"] == "FEATURES_STALE"  # re-confirm even after re-approval
    assert state(client, pid)["features"]["status"] == "stale"
    confirm_suggested(client, pid)
    st = client.post(f"/api/projects/{pid}/proposal/generate", json={}).json()
    assert not st["brief_changed"] and st["proposal"]["revision"] == 2


def test_fingerprint_and_diff_are_stable():
    a = engine.brief_data([{"key": "pages", "label": "Pages", "status": "confirmed", "value": "5"},
                           {"key": "budget", "label": "Budget", "status": "unclear", "value": None}], ["Hosting"], "salon")
    b = engine.brief_data(list(reversed(a["decisions"])), ["Hosting"], "salon")
    assert engine.fingerprint(a) == engine.fingerprint(b)
    c = engine.brief_data([{"key": "pages", "label": "Pages", "status": "confirmed", "value": "6"},
                           {"key": "budget", "label": "Budget", "status": "unclear", "value": None}], [], "salon")
    assert engine.fingerprint(a) != engine.fingerprint(c)
    d = engine.diff(a, c)
    assert any(x.startswith("Pages:") and "6" in x for x in d) and any("Hosting" in x for x in d)


# ------------------------------------------------------------------ PDF

def test_pdf_contains_rupee_sign_and_totals(client):
    pypdf = pytest.importorskip("pypdf")
    pid, _ = generated(client)
    client.patch(f"/api/projects/{pid}/proposal", json={"hourly_rate": "333.33", "deadline_date": "2027-03-01"})
    assert client.get(f"/api/projects/{pid}/proposal/pdf").status_code == 200
    r = client.get(f"/api/projects/{pid}/proposal/pdf")
    assert r.headers["content-type"] == "application/pdf" and "attachment" in r.headers["content-disposition"]
    text = "\n".join(page.extract_text() for page in pypdf.PdfReader(io.BytesIO(r.content)).pages)
    st = state(client, pid)
    p = st["proposal"]
    assert "₹" in text
    assert engine.fmt_inr(Decimal(p["total"])) in text
    for c in p["components"]:
        assert engine.fmt_inr(Decimal(c["cost"])) in text, c["name"]
    assert "estimates" in text and "Not included" in text and "Open questions" in text


def test_pdf_long_table_spans_pages(client):
    pypdf = pytest.importorskip("pypdf")
    pid, _ = generated(client)
    client.patch(f"/api/projects/{pid}/proposal", json={"hourly_rate": "1500"})
    for i in range(70):
        assert client.post(f"/api/projects/{pid}/proposal/tasks",
                           json={"component": "Extras", "name": f"Extra task number {i} with a fairly long descriptive name", "hours": "1"}).status_code == 201
    r = client.get(f"/api/projects/{pid}/proposal/pdf")
    reader = pypdf.PdfReader(io.BytesIO(r.content))
    assert len(reader.pages) >= 3
    text = "\n".join(page.extract_text() for page in reader.pages)
    assert "Extra task number 69" in text and engine.fmt_inr(Decimal(state(client, pid)["proposal"]["total"])) in text
    assert sum(page.extract_text().count("Source") for page in reader.pages) >= 2  # header row repeats


def test_pdf_requires_a_rate(client):
    pid, _ = generated(client)
    r = client.get(f"/api/projects/{pid}/proposal/pdf")
    assert r.status_code == 409 and r.json()["error"]["code"] == "RATE_REQUIRED"


# ------------------------------------------------------------------ ownership and migration

def test_users_cannot_read_or_edit_each_others_proposals(client, monkeypatch):
    monkeypatch.setenv("BRIEFREADY_AUTH_MODE", "token")
    get_settings.cache_clear()
    ha = {"Authorization": f"Bearer {_token_user('alice')}"}
    hb = {"Authorization": f"Bearer {_token_user('bob')}"}
    pid, st = generated(client, headers=ha)
    tid = all_tasks(st)[0]["id"]
    base = f"/api/projects/{pid}"
    calls = [
        ("get", f"{base}/proposal", None, None), ("post", f"{base}/brief/approve", None, None),
        ("put", f"{base}/proposal/features", {"items": [{"key": "seo", "name": "SEO"}]}, None),
        ("post", f"{base}/proposal/generate", {}, None), ("patch", f"{base}/proposal", {"hourly_rate": "1"}, None),
        ("post", f"{base}/proposal/tasks", {"component": "X", "name": "Y", "hours": "1"}, None),
        ("patch", f"{base}/proposal/tasks/{tid}", {"hours": "99"}, None), ("delete", f"{base}/proposal/tasks/{tid}", None, None),
        ("post", f"{base}/proposal/components", {"name": "Z"}, None),
        ("patch", f"{base}/proposal/components", {"old": "Booking", "new": "B"}, None),
        ("delete", f"{base}/proposal/components", None, {"name": "Booking"}),
        ("get", f"{base}/proposal/pdf", None, None),
    ]
    for method, url, body, params in calls:
        kw = {"headers": hb}
        if body is not None:
            kw["json"] = body
        if params:
            kw["params"] = params
        resp = getattr(client, method)(url, **kw)
        assert resp.status_code == 404, (method, url, resp.status_code)
    after = state(client, pid, headers=ha)
    assert all_tasks(after) == all_tasks(st) and after["settings"]["hourly_rate"] is None


def test_migration_creates_proposal_tables(tmp_path: Path, monkeypatch):
    from sqlalchemy import create_engine, inspect

    from app.main import run_migrations
    url = f"sqlite:///{(tmp_path / 'p.db').as_posix()}"
    monkeypatch.setenv("DATABASE_URL", url)
    get_settings.cache_clear()
    run_migrations()
    insp = inspect(create_engine(url))
    assert {"brief_approvals", "proposals", "proposal_tasks"} <= set(insp.get_table_names())
    assert "custom_components" in {c["name"] for c in insp.get_columns("proposals")}
