"""Part 16.6 — complete workflow, with every stage feeding the next. Runs with an AI provider (fake)
so that each agent's input can be asserted, and separately in rules-only mode."""
from __future__ import annotations

import json

from .conftest import SALON, SALON_REPLY, FakeProvider, analyse, dec
from .test_drafter import GOOD


def _enable_full_round(client):
    policy = client.get("/api/policy").json()["policy"]
    policy["question_bank"]["budget"] = "if_missing"
    policy["question_bank"]["definition_of_done"] = "if_missing"
    policy["limits"]["questions_per_message"] = 5
    assert client.put("/api/policy", json={"policy": policy}).status_code == 200


def test_full_workflow_ai(client, use_provider):
    _enable_full_round(client)
    p = use_provider(FakeProvider({
        "extract": [{"items": [{"decision_id": "features", "quote": "something simple with online booking"},
                               {"decision_id": "content_owner", "quote": "I'll send my own photos and the text"},
                               {"decision_id": "deadline", "quote": "launch before 1 March"},
                               {"decision_id": "budget", "quote": "Budget not too high"},
                               {"decision_id": "design_brand", "quote": "modern"}],
                     "vague_terms": ["modern", "simple", "not too high"]}],
        "draft": [GOOD, GOOD],
        "clarify": [{"matches": [{"decision_id": "pages", "quote": "five pages: home, services, prices, gallery, contact"},
                                 {"decision_id": "budget", "quote": "up to INR 40,000"},
                                 {"decision_id": "revisions", "quote": "two rounds"},
                                 {"decision_id": "approver", "quote": "I decide"},
                                 {"decision_id": "domain", "quote": "I already own the domain"},
                                 {"decision_id": "hosting", "quote": "you pick hosting"}],
                     "new_scope": [{"text": "Possible blog", "quote": "Maybe a blog later"}]}],
        "scope": [{"findings": [{"kind": "new", "decision_id": "features", "quote": "Can we also add a shopping cart?"}]}],
    }))

    # 1. Original request -> Extractor -> brief
    ws = analyse(client, SALON, client_name="Priya", channel="gmail", thread_subject="Re: Website")
    pid = ws["project"]["id"]
    assert ws["analysis"]["mode"] == "ai"
    assert dec(ws, "features")["status"] == "unclear" and dec(ws, "content_owner")["status"] == "confirmed"
    brief = client.get(f"/api/projects/{pid}/brief").json()
    assert any(r["value"] == "To be confirmed" for r in brief["deliverables"])

    # 2. Missing info -> project type confirmed -> questions
    ws = client.patch(f"/api/projects/{pid}", json={"project_type": "booking_website"}).json()
    assert any(m["requirement_id"] == "booking_flow" for m in ws["missing"])
    qs = ws["question_round"]["questions"]
    assert qs and len(qs) <= 5

    # 3. Draft -> approval queue -> approve -> mark sent (round becomes "sent")
    d = client.post("/api/draft", json={"project_id": pid}).json()
    assert d["mode"] == "ai" and d["variants"][0]["subject"] == "Re: Website"
    a = client.post(f"/api/projects/{pid}/approval", json={"draft_id": d["draft_id"], "tone": "friendly",
                                                         "final_text": d["variants"][1]["body"]}).json()
    assert a["edited"] is False
    assert client.get("/api/approvals?status=pending").json()[0]["id"] == a["id"]
    client.post(f"/api/approvals/{a['id']}", json={"action": "approve"})
    client.post(f"/api/approvals/{a['id']}", json={"action": "mark_sent"})
    sent_round = client.get(f"/api/projects/{pid}").json()["question_round"]
    assert sent_round["status"] == "sent"

    # 4. Reply -> Reply Matcher receives the SENT numbering and the open decisions
    body = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY}).json()
    call = next(c for c in p.calls if c["purpose"] == "clarify")
    sent_qs = json.loads(call["user"].split("<questions_sent>")[1].split("</questions_sent>")[0])
    assert [q["text"] for q in sent_qs] == [q["text"] for q in sent_round["questions"] if q["selected"]]
    open_ids = json.loads(call["user"].split("<open_decisions>")[1].split("</open_decisions>")[0])
    assert "content_owner" not in {o["id"] for o in open_ids}  # confirmed decisions are not offered
    assert "booking_flow" in {o["id"] for o in open_ids}      # template items are matchable
    assert not any(c["purpose"] == "scope" for c in p.calls)  # no extra Scope Guard call for a reply
    pending = [x["id"] for x in body["workspace"]["proposals"] if x["state"] == "pending"]
    ws = client.post(f"/api/projects/{pid}/proposals/apply", json={"proposal_ids": pending}).json()
    assert dec(ws, "budget")["status"] == "confirmed"
    # Unanswered unclear 'features' and the critical template item still block quoting.
    assert set(ws["readiness"]["blocking_quote_ids"]) == {"features", "booking_flow"}
    assert ws["question_round"]["status"] == "draft"  # new round for what is still open
    assert {k for q in ws["question_round"]["questions"] for k in q["closes"]} >= {"features", "booking_flow"}

    # 5. Later message -> Scope Guard receives the stored confirmed brief
    body = client.post("/api/scope-check", json={"project_id": pid, "text": "Can we also add a shopping cart?"}).json()
    scall = next(c for c in p.calls if c["purpose"] == "scope")
    confirmed = json.loads(scall["user"].split("<confirmed_brief>")[1].split("</confirmed_brief>")[0])
    assert {"decision_id": "budget", "label": "Budget", "value": "up to INR 40,000"} in confirmed
    f = next(x for x in body["workspace"]["findings"] if x["message_id"] == body["message_id"])
    ws = client.post(f"/api/projects/{pid}/findings/{f['id']}/action",
                     json={"action": "add", "confirm": True, "value": "Booking by phone approval; shopping cart"}).json()
    assert dec(ws, "features")["current_value"] == "Booking by phone approval; shopping cart"

    # 6. Timeline / audit
    types = [e["type"] for e in client.get(f"/api/projects/{pid}/timeline").json()]
    for t in ("request_received", "analysis_completed", "project_type_set", "draft_generated", "approval_requested",
              "approval_approved", "message_sent_manually", "reply_received", "reply_matched", "proposal_applied",
              "later_message_received", "scope_finding", "scope_added"):
        assert t in types, t
    actors = {e["type"]: e["actor"] for e in client.get(f"/api/projects/{pid}/timeline").json()}
    assert actors["analysis_completed"] == "ai" and actors["proposal_applied"] == "user"  # AI vs human distinguishable

    dash = client.get("/api/dashboard").json()
    assert dash["projects"][0]["id"] == pid and dash["totals"]["projects"] == 1


def test_full_workflow_rules_only(client):
    _enable_full_round(client)
    ws = analyse(client)
    pid = ws["project"]["id"]
    d = client.post("/api/draft", json={"project_id": pid}).json()
    a = client.post(f"/api/projects/{pid}/approval", json={"draft_id": d["draft_id"], "tone": "plain", "final_text": d["variants"][0]["body"]}).json()
    client.post(f"/api/approvals/{a['id']}", json={"action": "approve"})
    client.post(f"/api/approvals/{a['id']}", json={"action": "mark_sent"})
    body = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY}).json()
    assert body["mode"] == "rules_only"
    ids = [x["id"] for x in body["workspace"]["proposals"] if x["state"] == "pending"]
    ws = client.post(f"/api/projects/{pid}/proposals/apply", json={"proposal_ids": ids}).json()
    assert ws["readiness"]["counts"]["confirmed"] == 9
    assert ws["project"]["status_label"] == "Ready to quote"
    md = client.get(f"/api/projects/{pid}/brief").json()["markdown"]
    assert "**Budget:** up to INR 40,000" in md and "Acceptance criteria (missing)" in md
