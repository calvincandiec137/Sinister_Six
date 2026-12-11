"""Part 16.1 — Extractor."""
from __future__ import annotations

from app.engine.classify import classify
from app.llm.client import LLMUnavailable
from app.registry.decisions import CANONICAL_IDS

from .conftest import BAKERY, GYM, SALON, FakeProvider, analyse, dec


def test_rules_only_salon_matches_established_fixture(client):
    ws = analyse(client)
    assert ws["analysis"]["mode"] == "rules_only"
    assert [d["decision_id"] for d in ws["decisions"]] == list(CANONICAL_IDS)  # all 12 represented
    assert dec(ws, "content_owner")["status"] == "confirmed"
    assert dec(ws, "content_owner")["quote"] == "I'll send my own photos and the text"
    assert dec(ws, "deadline")["status"] == "confirmed"
    assert dec(ws, "features")["status"] == "unclear" and dec(ws, "features")["reason"] == 'Vague term: "simple".'
    assert dec(ws, "budget")["status"] == "unclear"
    assert dec(ws, "design_brand")["quote"] == "modern"
    assert dec(ws, "pages")["status"] == "missing" and dec(ws, "pages")["reason"] == "Never stated."
    assert {v["text"] for v in ws["analysis"]["vague_terms"]} == {"modern", "simple", "not too high"}
    masked = ws["messages"][0]["masked_text"]
    for d in ws["decisions"]:
        if d["quote"]:
            assert masked[d["start"]:d["end"]] == d["quote"]  # offsets point at the exact evidence


def test_ai_extraction_with_multiple_requirements(client, use_provider):
    p = use_provider(FakeProvider({"extract": [{
        "items": [{"decision_id": "budget", "quote": "Our budget is INR 25,000"},
                  {"decision_id": "deadline", "quote": "we need it live in 3 weeks"},
                  {"decision_id": "pages", "quote": "a landing page"}],
        "vague_terms": []}]}))
    ws = analyse(client, GYM, client_name="Rohan", business="gym")
    assert ws["analysis"]["mode"] == "ai"
    assert dec(ws, "budget")["status"] == "confirmed"
    assert dec(ws, "pages")["quote"] == "a landing page"
    assert dec(ws, "hosting")["status"] == "missing"
    # Privacy Shield ran before the model call; the mapping never reaches the prompt.
    user_prompt = p.calls[0]["user"]
    assert "rohan.demo@example.com" not in user_prompt and "[EMAIL_1]" in user_prompt
    assert "Rohan" not in user_prompt
    assert "untrusted data" in p.calls[0]["system"]


def test_hedged_and_vague_quotes_are_unclear_but_unrelated_vague_word_does_not_taint():
    assert classify("pages", "Pages", "maybe five pages").status == "unclear"
    assert classify("budget", "Budget", "Budget not too high").status == "unclear"
    assert classify("budget", "Budget", "a budget").status == "unclear"  # precision rule: needs an amount
    assert classify("pages", "Pages", "five pages").status == "confirmed"  # 'modern' elsewhere is irrelevant


def test_ai_suggestion_never_confirms_without_code_rule(client, use_provider):
    use_provider(FakeProvider({"extract": [{"items": [{"decision_id": "budget", "quote": "Budget not too high"}],
                                            "vague_terms": ["not too high"]}]}))
    ws = analyse(client)
    assert dec(ws, "budget")["status"] == "unclear"


def test_unknown_id_and_duplicates_trigger_one_repair(client, use_provider):
    p = use_provider(FakeProvider({"extract": [
        {"items": [{"decision_id": "colour_scheme", "quote": "modern"},
                   {"decision_id": "deadline", "quote": "launch before 1 March"},
                   {"decision_id": "deadline", "quote": "Start this week"}], "vague_terms": []},
        {"items": [{"decision_id": "deadline", "quote": "launch before 1 March"}], "vague_terms": ["modern"]},
    ]}))
    ws = analyse(client)
    assert [c["purpose"] for c in p.calls if c["purpose"].startswith("extract")] == ["extract", "extract:repair"]
    assert "not a known decision id" in p.calls[1]["user"] and "duplicate" in p.calls[1]["user"]
    assert dec(ws, "deadline")["status"] == "confirmed"
    assert ws["analysis"]["verification"]["repaired"] is True


def test_paraphrased_quote_is_dropped_after_repair(client, use_provider):
    bad = {"items": [{"decision_id": "budget", "quote": "The budget should be low"},
                     {"decision_id": "deadline", "quote": "launch before 1 March"}], "vague_terms": ["cheap"]}
    use_provider(FakeProvider({"extract": [bad, bad]}))
    ws = analyse(client)
    assert dec(ws, "budget")["status"] == "missing"  # never fabricated
    assert dec(ws, "deadline")["status"] == "confirmed"
    v = ws["analysis"]["verification"]
    assert v["quotes_failed"] == 1 and v["quotes_verified"] == 1
    assert ws["analysis"]["vague_terms"] == []  # 'cheap' is not in the text


def test_malformed_json_twice_is_controlled_error_and_text_preserved(client, use_provider):
    use_provider(FakeProvider({"extract": ["{not json", "still not json"]}))
    r = client.post("/api/analyse", json={"text": SALON, "client_name": "Priya"})
    assert r.status_code == 503
    body = r.json()["error"]
    assert body["code"] == "AI_UNAVAILABLE"
    pid = body["details"]["project_id"]
    ws = client.get(f"/api/projects/{pid}").json()
    assert ws["messages"][0]["raw_text"] == SALON
    assert ws["analysis"]["status"] == "failed"
    assert all(d["status"] == "missing" for d in ws["decisions"])  # nothing fabricated
    # Retry in rules-only mode on the saved message works.
    r2 = client.post("/api/analyse", json={"project_id": pid, "mode": "rules_only"})
    assert r2.status_code == 201 and r2.json()["analysis"]["mode"] == "rules_only"


def test_provider_outage_returns_503(client, use_provider):
    use_provider(FakeProvider({"extract": [LLMUnavailable("down")]}))
    r = client.post("/api/analyse", json={"text": SALON})
    assert r.status_code == 503 and "stack" not in r.text.lower()


def test_prompt_injection_is_flagged_and_ignored(client):
    ws = analyse(client, BAKERY, client_name="Neha", business="bakery")
    assert ws["analysis"]["injection_suspected"] is True
    assert all(d["status"] == "missing" for d in ws["decisions"])


def test_input_validation(client):
    assert client.post("/api/analyse", json={"text": "   "}).json()["error"]["code"] == "EMPTY_INPUT"
    assert client.post("/api/analyse", json={"text": "hi there"}).json()["error"]["code"] == "NOT_A_REQUEST"
    assert client.post("/api/analyse", json={"text": "word " * 2000}).json()["error"]["code"] == "INPUT_TOO_LONG"
    r = client.post("/api/analyse", json={"text": SALON, "unexpected": 1})
    assert r.status_code == 422 and r.json()["error"]["code"] == "VALIDATION_ERROR"


def test_reanalysis_is_blocked(client):
    ws = analyse(client)
    r = client.post("/api/analyse", json={"project_id": ws["project"]["id"]})
    assert r.status_code == 409
