"""Part 16.4 — Drafter."""
from __future__ import annotations

from app.engine.draft import Wrapper, wrapper_violations

from .conftest import FakeProvider, analyse

GOOD = {"variants": [
    {"tone": "short", "subject": None, "greeting": "Hi [NAME_1],", "intro": "A few details to clarify:", "closing": "Thanks!"},
    {"tone": "friendly", "subject": None, "greeting": "Hi [NAME_1],", "intro": "Thanks for sharing your project details. A few clarifications below.", "closing": "Looking forward to hearing from you!"},
    {"tone": "formal", "subject": "Invented subject", "greeting": "Dear [NAME_1],", "intro": "We would appreciate your clarification on the points below.", "closing": "Thank you for your time."},
]}


def w(**kw):
    base = dict(tone="short", greeting="Hi [NAME_1],", intro="A few details to clarify:", closing="Thanks!", source="ai")
    base.update(kw)
    return Wrapper(**base)


def test_wrapper_rules():
    assert wrapper_violations(w()) == []  # [NAME_1] digit is an authorised placeholder
    assert any("digit" in e for e in wrapper_violations(w(intro="We have 3 questions:")))
    assert any("currency" in e for e in wrapper_violations(w(intro="Budget in INR please:")))
    assert any("link" in e for e in wrapper_violations(w(closing="See www.example.com")))
    assert any("email" in e for e in wrapper_violations(w(closing="Write to a@b.co")))
    assert any("question mark" in e for e in wrapper_violations(w(intro="Can you answer these?")))
    assert any("forbidden" in e for e in wrapper_violations(w(intro="We guarantee a great site:")))
    assert any("forbidden" in e for e in wrapper_violations(w(intro="Before we deliver, we will deliver:")))
    assert any("forbidden" in e for e in wrapper_violations(w(intro="About the price:")))
    assert any("longer than 120" in e for e in wrapper_violations(w(greeting="Hi " + "x" * 130)))
    assert any("longer than 200" in e for e in wrapper_violations(w(intro="y" * 201)))
    assert any("placeholder" in e for e in wrapper_violations(w(greeting="Hi [EMAIL_1],")))


def _project(client, channel="whatsapp", **kw):
    ws = analyse(client, channel=channel, **kw)
    return ws["project"]["id"], ws


def test_three_ai_variants_questions_verbatim_whatsapp(client, use_provider):
    pid, ws = _project(client)
    p = use_provider(FakeProvider({"draft": [GOOD]}))
    r = client.post("/api/draft", json={"project_id": pid})
    assert r.status_code == 201
    d = r.json()
    assert d["mode"] == "ai"
    assert [v["tone"] for v in d["variants"]] == ["short", "friendly", "formal", "plain"]
    sel = [q["text"] for q in ws["question_round"]["questions"] if q["selected"]]
    for v in d["variants"]:
        for i, q in enumerate(sel, start=1):
            assert f"{i}. {q}" in v["body"]  # inserted word for word, in order
        assert v["subject"] is None and "<" not in v["body"]
        assert v["verdict"]["allowed"], v["verdict"]
    assert d["placeholders"] == {"[NAME_1]": "Priya"}
    # The model never receives the question text.
    assert sel[0] not in p.calls[0]["user"]
    assert "Never ask a question. Never write a number." in p.calls[0]["system"]


def test_invalid_variants_dropped_and_all_invalid_falls_back(client, use_provider):
    pid, _ = _project(client)
    bad = {"variants": [
        {"tone": "short", "subject": None, "greeting": "Hi [NAME_1],", "intro": "Answer these 3 questions?", "closing": "Thanks!"},
        {"tone": "friendly", "subject": None, "greeting": "Hi [NAME_1],", "intro": "We guarantee delivery:", "closing": "Thanks!"},
        {"tone": "formal", "subject": None, "greeting": "Dear [NAME_1],", "intro": "Please see the price list:", "closing": "Thanks."}]}
    use_provider(FakeProvider({"draft": [bad, bad]}))
    d = client.post("/api/draft", json={"project_id": pid}).json()
    assert d["mode"] == "template"
    assert [v["tone"] for v in d["variants"]] == ["plain"]
    assert len(d["dropped"]) == 3 and d["fallback_copy_status"] == "pending_approval"

    one_bad = {"variants": [GOOD["variants"][0], GOOD["variants"][1], bad["variants"][2]]}
    use_provider(FakeProvider({"draft": [one_bad, one_bad]}))
    d = client.post("/api/draft", json={"project_id": pid}).json()
    assert [v["tone"] for v in d["variants"]] == ["short", "friendly", "plain"]


def test_plain_template_works_without_llm(client):
    pid, _ = _project(client)
    d = client.post("/api/draft", json={"project_id": pid}).json()
    assert d["mode"] == "template" and d["variants"][0]["verdict"]["allowed"]
    assert d["variants"][0]["body"].startswith("Hi,")


def test_gmail_subject_preserved_exactly_and_signature_inserted(client, use_provider):
    pid, _ = _project(client, channel="gmail", thread_subject="Re: Salon website enquiry")
    client.patch(f"/api/projects/{pid}", json={"signature": "Chintan\nBriefReady Studio"})
    use_provider(FakeProvider({"draft": [GOOD]}))
    d = client.post("/api/draft", json={"project_id": pid}).json()
    for v in d["variants"]:
        assert v["subject"] == "Re: Salon website enquiry"  # never the model's invented subject
        assert v["body"].endswith("Chintan\nBriefReady Studio")
        assert v["verdict"]["allowed"]


def test_gmail_without_thread_subject_is_blocked(client):
    pid, _ = _project(client, channel="gmail")
    d = client.post("/api/draft", json={"project_id": pid}).json()
    assert not d["variants"][0]["verdict"]["allowed"]


def test_approval_flow_edit_tracking_and_never_auto_send(client):
    pid, _ = _project(client)
    d = client.post("/api/draft", json={"project_id": pid}).json()
    v = d["variants"][0]
    edited = v["body"].replace("Thank you!", "Thanks so much!")
    a = client.post(f"/api/projects/{pid}/approval", json={"draft_id": d["draft_id"], "tone": "plain", "final_text": edited}).json()
    assert a["status"] == "pending" and a["edited"] is True
    ws = client.get(f"/api/projects/{pid}").json()
    assert not any(m["kind"] == "outbound" for m in ws["messages"])  # nothing sent
    assert client.post(f"/api/approvals/{a['id']}", json={"action": "mark_sent"}).status_code == 409  # must approve first
    assert client.post(f"/api/approvals/{a['id']}", json={"action": "approve"}).json()["status"] == "approved"
    assert client.post(f"/api/approvals/{a['id']}", json={"action": "mark_sent"}).json()["status"] == "sent_manually"
    ws = client.get(f"/api/projects/{pid}").json()
    assert ws["question_round"]["status"] == "sent"
    assert any(m["kind"] == "outbound" for m in ws["messages"])


def test_policy_blocks_user_edit_that_adds_price_or_promise(client):
    pid, _ = _project(client)
    d = client.post("/api/draft", json={"project_id": pid}).json()
    body = d["variants"][0]["body"] + "\n\nThe price is INR 30,000 and we guarantee launch in 2 weeks."
    r = client.post(f"/api/projects/{pid}/approval", json={"draft_id": d["draft_id"], "tone": "plain", "final_text": body})
    assert r.status_code == 422 and r.json()["error"]["code"] == "POLICY_BLOCKED"
    failed = {x["rule"] for x in r.json()["error"]["details"]["results"] if not x["pass"]}
    assert {"R7 Price", "R9 Legal promise", "R10 Deadline"} <= failed


def test_inserted_questions_may_contain_numbers_and_question_marks(client):
    policy = client.get("/api/policy").json()["policy"]
    policy["question_bank"]["budget"] = "if_missing"
    policy["limits"]["questions_per_message"] = 5
    assert client.put("/api/policy", json={"policy": policy}).status_code == 200
    pid, ws = _project(client)
    d = client.post("/api/draft", json={"project_id": pid}).json()
    assert "INR 20,000" in d["variants"][0]["body"] and "?" in d["variants"][0]["body"]
    assert d["variants"][0]["verdict"]["allowed"]


def test_drafter_respects_policy_question_bank_and_limit(client):
    pid, ws = _project(client)
    qs = ws["question_round"]["questions"]
    assert len(qs) <= 3
    assert all("budget" not in q["closes"] for q in qs)
    d = client.post("/api/draft", json={"project_id": pid}).json()
    assert "What budget range do you have?" not in d["variants"][0]["body"]


def test_drafter_system_prompt_reflects_policy_and_guardrails(client, use_provider):
    policy = client.get("/api/policy").json()["policy"]
    policy["autonomy"] = "suggest_only"
    policy["rules"]["money"] = "send_to_me"
    policy["rules"]["commitments"] = "block"
    policy["rules"]["non_question"] = "block"
    policy["limits"]["questions_per_message"] = 4
    assert client.put("/api/policy", json={"policy": policy}).status_code == 200

    pid, _ = _project(client, channel="whatsapp")
    provider = use_provider(FakeProvider({"draft": [GOOD]}))
    r = client.post("/api/draft", json={"project_id": pid})
    assert r.status_code == 201
    draft_call = next(c for c in provider.calls if c["purpose"] == "draft")
    system = draft_call["system"]
    assert "Autonomy (suggest_only)" in system
    assert "Money rule (SEND TO ME)" in system
    assert "Commitments rule (BLOCK)" in system
    assert "Non-question rule (BLOCK)" in system
    assert "ask at most 4 question(s) per message" in system
    assert "Channel (WhatsApp)" in system
