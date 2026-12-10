"""Part 16.3 — Dynamic Missing Information Engine."""
from __future__ import annotations

from .conftest import GYM, SALON, analyse, dec


def ids(ws):
    return [m["requirement_id"] for m in ws["missing"]]


def test_project_type_is_only_suggested_until_confirmed(client):
    ws = analyse(client)
    assert ws["project"]["suggested_project_type"] == "booking_website"
    assert ws["project"]["project_type"] is None
    assert "booking_flow" not in ids(ws)  # template not applied until the user confirms


def test_confirming_type_loads_template_items_as_missing_never_confirmed(client):
    pid = analyse(client)["project"]["id"]
    ws = client.patch(f"/api/projects/{pid}", json={"project_type": "booking_website"}).json()
    item = next(m for m in ws["missing"] if m["requirement_id"] == "booking_flow")
    assert item["source"] == "Project Template" and item["status"] == "missing" and item["priority"] == "critical"
    assert dec(ws, "booking_flow")["status"] == "missing"


def test_different_project_categories_have_different_requirements(client):
    pid = analyse(client)["project"]["id"]
    eco = client.patch(f"/api/projects/{pid}", json={"project_type": "ecommerce"}).json()
    assert {"payment_gateway", "shipping", "product_catalogue"} <= set(ids(eco))
    crm = client.patch(f"/api/projects/{pid}", json={"project_type": "crm"}).json()
    assert {"user_roles", "lead_lifecycle"} <= set(ids(crm))
    assert "payment_gateway" not in ids(crm)  # untouched items of the old template are retired
    assert dec(crm, "domain")["status"] == "not_applicable"  # template default N/A


def test_confirmed_and_not_applicable_items_leave_the_checklist(client):
    pid = analyse(client)["project"]["id"]
    ws = client.patch(f"/api/projects/{pid}/decisions", json={"updates": [
        {"decision_id": "pages", "value": "5 pages"},
        {"decision_id": "maintenance", "status": "not_applicable"},
    ]}).json()
    assert "pages" not in ids(ws) and "maintenance" not in ids(ws)
    assert dec(ws, "pages")["status"] == "confirmed" and dec(ws, "pages")["edited"] is True
    assert dec(ws, "maintenance")["applicable"] is False


def test_fully_specified_project_has_empty_checklist(client):
    pid = analyse(client, GYM, client_name="Rohan")["project"]["id"]
    ws = client.get(f"/api/projects/{pid}").json()
    updates = [{"decision_id": d["decision_id"], "value": "agreed"} for d in ws["decisions"] if d["status"] != "confirmed"]
    ws = client.patch(f"/api/projects/{pid}/decisions", json={"updates": updates}).json()
    assert ws["missing"] == []
    assert ws["readiness"]["ready_to_quote"] and ws["readiness"]["ready_to_build"]


def test_user_added_requirement_and_removal(client):
    pid = analyse(client)["project"]["id"]
    ws = client.post(f"/api/projects/{pid}/requirements", json={
        "label": "Hindi translation", "priority": "important", "suggested_question": "Do you need a Hindi version? (a) yes (b) no"}).json()
    item = next(m for m in ws["missing"] if m["label"] == "Hindi translation")
    assert item["source"] == "User Added"
    key = item["requirement_id"]
    ws = client.patch(f"/api/projects/{pid}/decisions", json={"updates": [{"decision_id": key, "removed": True}]}).json()
    assert key not in ids(ws)
    r = client.patch(f"/api/projects/{pid}/decisions", json={"updates": [{"decision_id": "pages", "removed": True}]})
    assert r.status_code == 400  # canonical decisions are marked N/A, not removed


def test_checklist_is_prioritised_and_questions_have_no_duplicates(client):
    ws = analyse(client)
    pr = [m["priority"] for m in ws["missing"]]
    order = {"critical": 0, "important": 1, "optional": 2}
    assert pr == sorted(pr, key=order.get)
    qs = ws["question_round"]["questions"]
    assert len(qs) <= 5
    closes = [k for q in qs for k in q["closes"]]
    assert len(closes) == len(set(closes))  # each decision asked at most once
    assert all(not set(q["closes"]) & {"content_owner", "deadline"} for q in qs)  # confirmed -> no question


def test_confirm_requires_a_value(client):
    pid = analyse(client)["project"]["id"]
    r = client.patch(f"/api/projects/{pid}/decisions", json={"updates": [{"decision_id": "pages", "status": "confirmed"}]})
    assert r.status_code == 400 and r.json()["error"]["code"] == "VALUE_REQUIRED"


def test_decision_history_and_brief_versions(client):
    pid = analyse(client, SALON)["project"]["id"]
    client.patch(f"/api/projects/{pid}/decisions", json={"updates": [{"decision_id": "pages", "value": "5 pages"}]})
    ws = client.patch(f"/api/projects/{pid}/decisions", json={"updates": [{"decision_id": "pages", "value": "6 pages"}]}).json()
    assert dec(ws, "pages")["version"] == 3
    assert ws["project"]["brief_version"] == 3
    from app import db as dbmod
    from app.models import DecisionHistory
    s = next(dbmod.get_db())
    hist = [h for h in s.query(DecisionHistory).all() if h.value_after in ("5 pages", "6 pages")]
    assert [(h.value_before, h.value_after) for h in hist] == [(None, "5 pages"), ("5 pages", "6 pages")]
