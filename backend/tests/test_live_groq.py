"""LIVE Groq integration: real calls for every AI capability plus the complete workflow, validated
against the existing schemas and the Evidence Lock.

Opt-in so the normal test run never touches the network or spends quota:
    BRIEFREADY_LIVE_TESTS=1 python -m pytest tests/test_live_groq.py -v      (bash)
    $env:BRIEFREADY_LIVE_TESTS=1; python -m pytest tests/test_live_groq.py -v (PowerShell)
The key is read from the environment or backend/.env (python-dotenv) and is never printed."""
from __future__ import annotations

import os
from pathlib import Path

import pytest
from dotenv import dotenv_values

from app.engine.evidence import locate
from app.engine.reply import RoundQuestion
from app.llm.analyse import propose_items
from app.llm.clarify import propose_matches
from app.llm.client import GroqProvider
from app.llm.draft import propose_wrapper
from app.llm.project_type import propose_project_type
from app.llm.scope import propose_scope_findings
from app.registry.decisions import CANONICAL_IDS

from .conftest import SALON, SALON_REPLY


_DOTENV = dotenv_values(Path(__file__).resolve().parent.parent / ".env")  # read only; not exported
KEY = (os.environ.get("BRIEFREADY_LIVE_GROQ_KEY") or _DOTENV.get("GROQ_API_KEY") or "").strip() or None
MODEL = (os.environ.get("BRIEFREADY_MODEL") or _DOTENV.get("BRIEFREADY_MODEL") or "openai/gpt-oss-120b").strip()
LIVE = os.environ.get("BRIEFREADY_LIVE_TESTS") == "1"

pytestmark = [
    pytest.mark.skipif(not LIVE, reason="Live Groq tests are opt-in: set BRIEFREADY_LIVE_TESTS=1"),
    pytest.mark.skipif(not KEY, reason="No GROQ_API_KEY available: live Groq testing pending"),
]


@pytest.fixture(scope="module")
def groq_provider() -> GroqProvider:
    return GroqProvider(KEY or "", MODEL, timeout=60, max_retries=2)


def test_live_model_available(groq_provider):
    # models.list() rather than models.retrieve(): the SDK percent-encodes the "/" in "openai/gpt-oss-120b".
    assert groq_provider.model_available(), f"{MODEL} is not listed for this Groq account"


def test_live_complete_workflow(groq_provider, client, use_provider):
    """analyse -> project type -> questions -> draft -> approval -> reply -> apply -> scope, all on Groq."""
    use_provider(groq_provider)
    r = client.post("/api/analyse", json={"text": SALON, "client_name": "Priya", "business": "salon", "channel": "whatsapp"})
    assert r.status_code == 201, r.json()
    ws = r.json()
    pid = ws["project"]["id"]
    assert ws["analysis"]["mode"] == "ai"
    masked = ws["messages"][0]["masked_text"]
    for d in ws["decisions"]:
        if d["quote"]:
            assert masked[d["start"]:d["end"]] == d["quote"]  # Evidence Lock held on real output

    d = client.post("/api/draft", json={"project_id": pid}).json()
    assert any(v["tone"] == "plain" for v in d["variants"])
    chosen = next(v for v in d["variants"] if v["verdict"]["allowed"])
    a = client.post(f"/api/projects/{pid}/approval", json={"draft_id": d["draft_id"], "tone": chosen["tone"],
                                                         "final_text": chosen["body"]}).json()
    client.post(f"/api/approvals/{a['id']}", json={"action": "approve"})
    client.post(f"/api/approvals/{a['id']}", json={"action": "mark_sent"})

    body = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY}).json()
    assert body["mode"] == "ai"
    ws = body["workspace"]
    reply = next(m for m in ws["messages"] if m["kind"] == "reply")["masked_text"]
    pending = [p for p in ws["proposals"] if p["state"] == "pending"]
    for p in pending:
        assert reply[p["start"]:p["end"]] == p["quote"]
    assert all(dd["status"] != "confirmed" or dd["origin"] != "reply" for dd in ws["decisions"])  # nothing auto-applied
    if pending:
        ws = client.post(f"/api/projects/{pid}/proposals/apply", json={"proposal_ids": [p["id"] for p in pending]}).json()

    body = client.post("/api/scope-check", json={"project_id": pid, "text": "Can we also add a shopping cart? Let's make it ten pages."}).json()
    assert body["semantic"]["status"] in ("ai", "unavailable")
    for f in body["workspace"]["findings"]:
        if f["message_id"] == body["message_id"]:
            assert f["severity"] in ("high", "medium", "low")


def test_live_extractor(groq_provider):
    res = propose_items(groq_provider, SALON)
    assert res.items, "expected at least one evidence item"
    for it in res.items:
        assert it["decision_id"] in CANONICAL_IDS and SALON[it["start"]:it["end"]] == it["quote"]


def test_live_project_type(groq_provider):
    t, quote = propose_project_type(groq_provider, SALON)
    assert t is None or quote is None or locate(quote, SALON) is not None


def test_live_reply_matcher(groq_provider):
    qs = [RoundQuestion(1, ["pages"], "How many pages?"), RoundQuestion(3, ["budget"], "Budget?")]
    res, _stats = propose_matches(groq_provider, original_masked=SALON, reply_masked=SALON_REPLY,
                                  open_items=[("pages", "Pages"), ("budget", "Budget")], round_questions=qs)
    for m in res.matches:
        assert m["decision_id"] in ("pages", "budget") and SALON_REPLY[m["start"]:m["end"]] == m["quote"]
    assert all("maybe" not in m["quote"].lower() for m in res.matches)


def test_live_drafter(groq_provider):
    wrappers, dropped = propose_wrapper(groq_provider, client_placeholder="[NAME_1]", channel="whatsapp", topics=["Pages", "Budget"])
    assert wrappers or dropped  # every returned wrapper already passed the code checks
    assert {w.tone for w in wrappers} <= {"short", "friendly", "formal"}


def test_live_scope_guard(groq_provider):
    msg = "Thanks! Can we also add a shopping cart?"
    findings, _ = propose_scope_findings(groq_provider, message_masked=msg,
                                         confirmed=[{"decision_id": "pages", "label": "Pages", "value": "five pages"}],
                                         exclusions=["Logo design"], known_ids=set(CANONICAL_IDS))
    for f in findings:
        assert msg[f["start"]:f["end"]] == f["quote"]
