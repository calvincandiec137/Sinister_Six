"""Part 16.5 — Scope Guard."""
from __future__ import annotations

from app.engine.scope import severity
from app.llm.client import LLMUnavailable

from .conftest import FakeProvider, SALON_REPLY, analyse, dec


def new_findings(body):
    return [f for f in body["workspace"]["findings"] if f["message_id"] == body["message_id"]]


def confirmed_project(client):
    policy = client.get("/api/policy").json()["policy"]
    policy["question_bank"]["budget"] = "if_missing"
    policy["limits"]["questions_per_message"] = 5
    assert client.put("/api/policy", json={"policy": policy}).status_code == 200
    ws = analyse(client)
    pid = ws["project"]["id"]
    body = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY}).json()
    ids = [p["id"] for p in body["workspace"]["proposals"] if p["state"] == "pending"]
    client.post(f"/api/projects/{pid}/proposals/apply", json={"proposal_ids": ids})
    return pid


def test_deterministic_page_budget_deadline_changes_are_high(client):
    pid = confirmed_project(client)
    r = client.post("/api/scope-check", json={"project_id": pid, "text":
                    "Let's change the website to ten pages. Budget is now INR 60,000. Please launch before 15 March instead."})
    ws = r.json()["workspace"]
    fs = new_findings(r.json())
    by = {f["decision_id"]: f for f in fs}
    assert by["pages"]["kind"] == "changed" and by["pages"]["severity"] == "high"
    assert by["pages"]["brief_value"] == "five pages: home, services, prices, gallery, contact"  # from stored brief
    assert by["budget"]["brief_value"] == "up to INR 40,000"
    assert by["deadline"]["kind"] == "changed" and by["deadline"]["severity"] == "high"
    assert all(f["source"] == "rule" for f in fs)
    assert "This may affect the quote." in by["pages"]["explanation"]
    assert dec(ws, "pages")["current_value"].startswith("five pages")  # never auto-modified


def test_contradiction_without_change_verb(client):
    pid = confirmed_project(client)
    body = client.post("/api/scope-check", json={"project_id": pid, "text": "The site has ten pages, right?"}).json()
    assert new_findings(body)[0]["kind"] == "contradiction"


def test_semantic_new_feature_via_model_with_evidence_lock(client, use_provider):
    pid = confirmed_project(client)
    use_provider(FakeProvider({"scope": [
        {"findings": [{"kind": "new", "decision_id": "features", "quote": "Can we also add a shopping cart?"},
                      {"kind": "new", "decision_id": None, "quote": "add an online shop please"}]},  # paraphrase
        {"findings": [{"kind": "new", "decision_id": "features", "quote": "Can we also add a shopping cart?"},
                      {"kind": "new", "decision_id": None, "quote": "add an online shop please"}]},
    ]}))
    body = client.post("/api/scope-check", json={"project_id": pid, "text": "Hi! Can we also add a shopping cart? Thanks."}).json()
    fs = new_findings(body)
    assert len(fs) == 1 and fs[0]["quote"] == "Can we also add a shopping cart?"
    assert fs[0]["severity"] == "medium" and fs[0]["source"] == "ai"
    assert body["semantic"]["verification"]["failed"] == 1


def test_exclusion_and_hedged_request(client):
    pid = confirmed_project(client)
    client.post(f"/api/projects/{pid}/exclusions", json={"text": "Logo design", "source": "suggested_default"})
    body = client.post("/api/scope-check", json={"project_id": pid, "text":
                       "Can you also design our logo? Perhaps a mobile app later."}).json()
    fs = new_findings(body)
    kinds = {f["kind"]: f for f in fs}
    assert kinds["excluded"]["severity"] == "medium" and kinds["excluded"]["brief_value"] == "Not included: Logo design"
    hedged = next(f for f in fs if "mobile app" in f["quote"])
    assert hedged["severity"] == "low" and hedged["hedged"]


def test_duplicate_and_repeat_of_brief_are_dropped(client):
    pid = confirmed_project(client)
    client.post("/api/scope-check", json={"project_id": pid, "text": "Can we also add a shopping cart?"})
    ws = client.post("/api/scope-check", json={"project_id": pid, "text": "Can we also add a shopping cart?"}).json()["workspace"]
    assert sum(1 for f in ws["findings"] if f["quote"] == "Can we also add a shopping cart?") == 1
    ws = client.post("/api/scope-check", json={"project_id": pid, "text": "five pages: home, services, prices, gallery, contact"}).json()["workspace"]
    assert not any("home, services" in f["quote"] for f in ws["findings"])


def test_scope_guard_failure_shows_deterministic_findings(client, use_provider):
    pid = confirmed_project(client)
    use_provider(FakeProvider({"scope": [LLMUnavailable("down")]}))
    body = client.post("/api/scope-check", json={"project_id": pid, "text": "Let's change it to ten pages."}).json()
    assert body["semantic"]["status"] == "unavailable"
    assert new_findings(body)[0]["decision_id"] == "pages"


def test_model_cannot_report_change_on_unconfirmed_decision(client, use_provider):
    pid = analyse(client)["project"]["id"]
    use_provider(FakeProvider({"scope": [{"findings": [{"kind": "changed", "decision_id": "hosting", "quote": "use AWS hosting"}]}]}))
    body = client.post("/api/scope-check", json={"project_id": pid, "text": "Please use AWS hosting."}).json()
    f = new_findings(body)[0]
    assert f["kind"] == "new" and f["brief_value"] is None


def test_severity_policy():
    assert severity("changed", "budget", "Budget is INR 60,000") == ("high", False)
    assert severity("new", "features", "Add a cart") == ("medium", False)
    assert severity("new", None, "maybe a blog later") == ("low", True)
    assert severity("excluded", None, "design our logo") == ("medium", False)


def test_actions_ask_add_requires_confirmation_ignore(client):
    pid = confirmed_project(client)
    ws = client.post("/api/scope-check", json={"project_id": pid, "text":
                     "Let's change the website to ten pages. Can we also add a shopping cart? Maybe a newsletter later."}).json()["workspace"]
    pages = next(f for f in ws["findings"] if f["decision_id"] == "pages")
    cart = next(f for f in ws["findings"] if "cart" in f["quote"])
    news = next(f for f in ws["findings"] if "newsletter" in f["quote"])

    r = client.post(f"/api/projects/{pid}/findings/{pages['id']}/action", json={"action": "add", "value": "10 pages"})
    assert r.status_code == 400 and r.json()["error"]["code"] == "CONFIRMATION_REQUIRED"
    ws = client.post(f"/api/projects/{pid}/findings/{pages['id']}/action",
                     json={"action": "add", "confirm": True, "value": "10 pages"}).json()
    assert dec(ws, "pages")["current_value"] == "10 pages" and dec(ws, "pages")["origin"] == "scope"

    ws = client.post(f"/api/projects/{pid}/findings/{cart['id']}/action", json={"action": "ask"}).json()
    texts = [q["text"] for q in ws["question_round"]["questions"]]
    assert "You mentioned 'Can we also add a shopping cart?'. Should we add it to the project? (a) yes, add it (b) no, maybe later (c) let's talk" in texts

    ws = client.post(f"/api/projects/{pid}/findings/{news['id']}/action", json={"action": "ignore"}).json()
    f = next(x for x in ws["findings"] if x["id"] == news["id"])
    assert f["status"] == "ignored"  # kept in history, not deleted
    tl = client.get(f"/api/projects/{pid}/timeline").json()
    assert {"scope_added", "scope_ask", "scope_ignored"} <= {e["type"] for e in tl}


def test_not_included_editor(client):
    pid = analyse(client)["project"]["id"]
    ws = client.post(f"/api/projects/{pid}/exclusions", json={"text": "SEO services"}).json()
    eid = ws["exclusions"][0]["id"]
    assert client.post(f"/api/projects/{pid}/exclusions", json={"text": "seo services"}).status_code == 409
    ws = client.patch(f"/api/projects/{pid}/exclusions/{eid}", json={"text": "SEO and ads"}).json()
    assert ws["exclusions"][0]["text"] == "SEO and ads"
    ws = client.delete(f"/api/projects/{pid}/exclusions/{eid}").json()
    assert ws["exclusions"] == []
    brief = client.get(f"/api/projects/{pid}/brief").json()
    assert brief["exclusions"] == []
