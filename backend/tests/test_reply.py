"""Part 16.2 — Reply Matcher."""
from __future__ import annotations

from app.engine.reply import RoundQuestion, match_rules

from .conftest import SALON_REPLY, FakeProvider, analyse, dec

SALON_QS = [RoundQuestion(1, ["pages"]), RoundQuestion(2, ["features"]), RoundQuestion(3, ["budget"]),
            RoundQuestion(4, ["revisions", "approver"]), RoundQuestion(5, ["hosting", "domain"])]
OPEN = {"pages", "features", "budget", "revisions", "approver", "hosting", "domain", "design_brand", "acceptance", "maintenance"}


def test_numbered_reply_maps_by_question_order():
    r = match_rules(SALON_REPLY, OPEN, SALON_QS)
    got = {m["decision_id"]: m["quote"] for m in r.matches}
    assert got == {"pages": "five pages: home, services, prices, gallery, contact", "features": "I approve each slot by phone",
                   "budget": "up to INR 40,000", "revisions": "two rounds", "approver": "I decide",
                   "domain": "I already own the domain", "hosting": "you pick hosting"}
    for m in r.matches:
        assert SALON_REPLY[m["start"]:m["end"]] == m["quote"]
    assert [s["quote"] for s in r.new_scope] == ["Maybe a blog later"]


def test_tentative_answer_is_never_a_match():
    r = match_rules("1) maybe five pages", {"pages"}, [RoundQuestion(1, ["pages"])])
    assert r.matches == [] and r.unresolved[0]["decision_id"] == "pages"


def test_free_text_reply_and_unmatched_reply():
    r = match_rules("Our budget is INR 50,000 and two rounds of revisions is fine.", {"budget", "revisions"}, [])
    assert {m["decision_id"] for m in r.matches} == {"budget", "revisions"}
    none = match_rules("Thanks, talk soon!", {"budget"}, [])
    assert none.matches == [] and none.new_scope == []


def test_only_open_decisions_are_matched():
    r = match_rules("1) INR 90,000", {"pages"}, [RoundQuestion(1, ["budget"])])
    assert r.matches == []


def _salon_project(client):
    policy = client.get("/api/policy").json()["policy"]
    policy["question_bank"]["budget"] = "if_missing"
    policy["question_bank"]["definition_of_done"] = "if_missing"
    policy["limits"]["questions_per_message"] = 5
    assert client.put("/api/policy", json={"policy": policy}).status_code == 200
    ws = analyse(client)
    pid = ws["project"]["id"]
    qs = [{"id": q["id"], "selected": True} for q in ws["question_round"]["questions"]]
    client.put(f"/api/projects/{pid}/questions", json={"questions": qs})
    return pid


def test_reply_creates_proposals_that_need_review(client):
    pid = _salon_project(client)
    r = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY})
    assert r.status_code == 200
    ws = r.json()["workspace"]
    assert dec(ws, "pages")["status"] == "missing"  # not applied automatically
    pending = [p for p in ws["proposals"] if p["state"] == "pending"]
    assert {p["decision_id"] for p in pending} >= {"pages", "budget", "hosting", "domain"}
    blog = [f for f in ws["findings"] if f["quote"] == "Maybe a blog later"]
    assert blog and blog[0]["severity"] == "low" and blog[0]["source"] == "reply"
    assert "acceptance" in r.json()["unanswered"]

    ws = client.post(f"/api/projects/{pid}/proposals/apply", json={"proposal_ids": [p["id"] for p in pending]}).json()
    assert dec(ws, "pages")["status"] == "confirmed" and dec(ws, "pages")["origin"] == "reply"
    assert dec(ws, "budget")["current_value"] == "up to INR 40,000"
    assert dec(ws, "budget")["flags"] == []  # old "not too high" flag from the request is cleared
    assert ws["readiness"]["ready_to_quote"] is True
    assert "pages" not in [m["requirement_id"] for m in ws["missing"]]  # recalculated


def test_ai_matcher_wrong_quote_dropped_hedge_unresolved_and_numbering_enforced(client, use_provider):
    pid = _salon_project(client)
    p = use_provider(FakeProvider({"clarify": [
        {"matches": [{"decision_id": "pages", "quote": "five pages"},
                     {"decision_id": "budget", "quote": "budget is 40k"},  # not in reply -> dropped
                     {"decision_id": "domain", "quote": "two rounds"}],  # answer 4 != domain question -> unresolved
         "new_scope": [{"text": "Blog", "quote": "Maybe a blog later"}]},
        {"matches": [{"decision_id": "pages", "quote": "five pages"},
                     {"decision_id": "budget", "quote": "budget is 40k"},
                     {"decision_id": "domain", "quote": "two rounds"}],
         "new_scope": [{"text": "Blog", "quote": "Maybe a blog later"}]},
    ]}))
    r = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY})
    body = r.json()
    assert body["mode"] == "ai" and body["verification"]["failed"] == 1
    props = {pp["decision_id"]: pp for pp in body["workspace"]["proposals"]}
    assert props["pages"]["state"] == "pending" and props["pages"]["question_n"] == 1
    assert props["domain"]["state"] == "unresolved"
    assert "budget" not in props
    assert "<questions_sent>" in p.calls[0]["user"] and "[NAME_" not in p.calls[0]["system"]


def test_ai_unknown_open_id_triggers_repair_then_error_keeps_reply(client, use_provider):
    pid = _salon_project(client)
    bad = {"matches": [{"decision_id": "content_owner", "quote": "I decide"}], "new_scope": []}  # confirmed -> not open
    use_provider(FakeProvider({"clarify": [bad, bad]}))
    r = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY})
    assert r.status_code == 503
    ws = client.get(f"/api/projects/{pid}").json()
    assert ws["messages"][-1]["kind"] == "reply"  # reply preserved
    assert all(pp["state"] != "applied" for pp in ws["proposals"])


def test_applying_proposal_for_no_longer_open_decision_is_skipped(client):
    pid = _salon_project(client)
    ws = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY}).json()["workspace"]
    prop = next(p for p in ws["proposals"] if p["decision_id"] == "pages")
    client.patch(f"/api/projects/{pid}/decisions", json={"updates": [{"decision_id": "pages", "value": "7 pages"}]})
    ws = client.post(f"/api/projects/{pid}/proposals/apply", json={"proposal_ids": [prop["id"]]}).json()
    assert dec(ws, "pages")["current_value"] == "7 pages"  # user value never overwritten


def test_reject_proposal(client):
    pid = _salon_project(client)
    ws = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY}).json()["workspace"]
    prop = ws["proposals"][0]
    ws = client.post(f"/api/projects/{pid}/proposals/{prop['id']}/reject").json()
    assert next(p for p in ws["proposals"] if p["id"] == prop["id"])["state"] == "rejected"
