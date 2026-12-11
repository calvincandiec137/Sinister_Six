"""Groq provider: initialisation, request building, structured output, retries, error mapping, and
all five AI capabilities routed through the single centralised client (fake SDK transport)."""
from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any

import groq
import httpx
import pytest

from app.config import get_settings
from app.llm import client as llm
from app.llm.client import (
    GroqProvider, LLMBadOutput, LLMRefused, LLMUnavailable, build_request, get_provider, retry_after_seconds,
    to_strict_schema,
)
from app.llm.structured import LLMOutputInvalid, generate
from app.schemas.agents import DrafterOutput, ExtractorOutput, ScopeGuardOutput

from .conftest import SALON, SALON_REPLY, analyse, dec
from .test_drafter import GOOD

REQ = httpx.Request("POST", "https://api.groq.com/openai/v1/chat/completions")


def http_error(cls, status: int, message: str = "err", headers: dict | None = None, body: Any = None):
    return cls(message, response=httpx.Response(status, headers=headers or {}, request=REQ), body=body)


def completion(content: str | None, finish: str = "stop"):
    return SimpleNamespace(id="req_test", choices=[SimpleNamespace(finish_reason=finish, message=SimpleNamespace(content=content))])


class FakeSDK:
    """Stands in for groq.Groq: records create() kwargs and replays scripted results."""

    def __init__(self, script: list[Any] | None = None, by_purpose: dict[str, list[Any]] | None = None):
        self.script = list(script or [])
        self.by_purpose = {k: list(v) for k, v in (by_purpose or {}).items()}
        self.calls: list[dict[str, Any]] = []
        self.chat = SimpleNamespace(completions=SimpleNamespace(create=self._create))

    def _create(self, **kwargs):
        self.calls.append(kwargs)
        rf = kwargs["response_format"]
        purpose = rf["json_schema"]["name"].removeprefix("briefready_") if rf["type"] == "json_schema" else "?"
        queue = self.by_purpose.get(purpose) if self.by_purpose else self.script
        if not queue:
            raise http_error(groq.InternalServerError, 503, "no script")
        item = queue.pop(0)
        if isinstance(item, Exception):
            raise item
        return completion(item if isinstance(item, str) else json.dumps(item))


def provider(sdk: FakeSDK, model: str = "openai/gpt-oss-120b", retries: int = 2, mode: str = "auto"):
    sleeps: list[float] = []
    p = GroqProvider("test-key", model, timeout=5, max_retries=retries, mode_override=mode, sleep=sleeps.append, client=sdk)
    return p, sleeps


# ------------------------------------------------------------------ initialisation / config

def test_missing_key_means_rules_only(monkeypatch):
    llm.reset_provider()
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    get_settings.cache_clear()
    assert get_provider() is None
    st = llm.provider_status()
    assert st["mode"] == "rules_only" and st["reason"].startswith("No GROQ_API_KEY configured")


def test_key_creates_one_shared_groq_client(monkeypatch):
    llm.reset_provider()
    monkeypatch.setenv("GROQ_API_KEY", "gsk_test_not_real")
    monkeypatch.setenv("BRIEFREADY_MODEL", "openai/gpt-oss-120b")
    get_settings.cache_clear()
    p1, p2 = get_provider(), get_provider()
    assert isinstance(p1, GroqProvider) and p1 is p2  # no duplicate clients
    assert p1.model == "openai/gpt-oss-120b" and p1.mode == "strict"
    assert p1._client.max_retries == 0  # SDK retries off; GroqProvider owns the retry policy
    st = llm.provider_status()
    assert st == {"mode": "ai", "provider": "groq", "model": "openai/gpt-oss-120b", "output_mode": "strict",
                  "reason": None, "last_error": None}
    assert "gsk_test_not_real" not in json.dumps(st)


def test_model_is_configurable_and_unknown_models_use_json_object(monkeypatch):
    p, _ = provider(FakeSDK(), model="some/new-model")
    assert p.mode == "json_object"
    p2, _ = provider(FakeSDK(), model="some/new-model", mode="strict")
    assert p2.mode == "strict"


# ------------------------------------------------------------------ request building

def test_strict_request_shape_and_generation_profiles():
    schema = ExtractorOutput.model_json_schema()
    kw = build_request(model="openai/gpt-oss-120b", mode="strict", purpose="extract", system="S", user="U", schema=schema, max_tokens=4096)
    rf = kw["response_format"]
    assert rf["type"] == "json_schema" and rf["json_schema"]["strict"] is True and rf["json_schema"]["name"] == "briefready_extract"
    s = json.dumps(rf["json_schema"]["schema"])
    assert "maxLength" not in s and "minLength" not in s and "title" not in s

    def check(node):
        if isinstance(node, dict):
            if "properties" in node:
                assert node["additionalProperties"] is False
                assert set(node["required"]) == set(node["properties"])
            for v in node.values():
                check(v)
        elif isinstance(node, list):
            for v in node:
                check(v)
    check(rf["json_schema"]["schema"])
    assert kw["temperature"] == 0.0 and kw["reasoning_effort"] == "low"
    assert kw["messages"][0] == {"role": "system", "content": "S"} and kw["max_completion_tokens"] == 4096
    draft = build_request(model="openai/gpt-oss-120b", mode="strict", purpose="draft:repair", system="S", user="U",
                          schema=DrafterOutput.model_json_schema(), max_tokens=4096)
    assert draft["temperature"] == 0.3  # modest variation for tone variants


def test_strict_schema_keeps_nullable_fields_required():
    s = to_strict_schema(ScopeGuardOutput.model_json_schema())
    finding = s["$defs"]["ScopeFindingOut"]
    assert "decision_id" in finding["required"]
    assert {"type": "null"} in finding["properties"]["decision_id"]["anyOf"]


def test_unknown_model_gets_json_object_mode_and_no_unsupported_params():
    kw = build_request(model="x/unknown", mode="json_object", purpose="extract", system="S", user="U",
                       schema=ExtractorOutput.model_json_schema(), max_tokens=100)
    assert kw["response_format"] == {"type": "json_object"}
    assert "JSON Schema" in kw["messages"][0]["content"] and '"items"' in kw["messages"][0]["content"]
    assert "temperature" not in kw and "reasoning_effort" not in kw


# ------------------------------------------------------------------ responses and errors

def test_valid_structured_response():
    p, sleeps = provider(FakeSDK([{"items": [], "vague_terms": []}]))
    assert json.loads(p.complete_json(purpose="extract", system="s", user="u", schema={})) == {"items": [], "vague_terms": []}
    assert sleeps == []


def test_rate_limit_respects_retry_after_then_succeeds():
    sdk = FakeSDK([http_error(groq.RateLimitError, 429, headers={"retry-after": "1.5"}), {"ok": 1}])
    p, sleeps = provider(sdk)
    p.complete_json(purpose="extract", system="s", user="u", schema={})
    assert sleeps == [1.5] and len(sdk.calls) == 2


def test_rate_limit_is_bounded_then_controlled_failure():
    sdk = FakeSDK([http_error(groq.RateLimitError, 429) for _ in range(5)])
    p, sleeps = provider(sdk, retries=2)
    with pytest.raises(LLMUnavailable, match="rate limit reached after 3 of 3 attempts"):
        p.complete_json(purpose="extract", system="s", user="u", schema={})
    assert len(sdk.calls) == 3 and len(sleeps) == 2
    assert sleeps[1] > sleeps[0]  # exponential backoff


def test_long_retry_after_fails_fast():
    sdk = FakeSDK([http_error(groq.RateLimitError, 429, headers={"retry-after": "120"})])
    p, sleeps = provider(sdk)
    with pytest.raises(LLMUnavailable):
        p.complete_json(purpose="extract", system="s", user="u", schema={})
    assert sleeps == [] and len(sdk.calls) == 1


def test_retry_after_ms_header():
    assert retry_after_seconds(httpx.Headers({"retry-after-ms": "250"})) == 0.25
    assert retry_after_seconds(httpx.Headers({"retry-after": "bad"})) is None


def test_timeout_and_connection_errors_retry_then_fail():
    sdk = FakeSDK([groq.APITimeoutError(request=REQ) for _ in range(3)])
    p, sleeps = provider(sdk)
    with pytest.raises(LLMUnavailable, match="did not respond within 5s"):
        p.complete_json(purpose="extract", system="s", user="u", schema={})
    assert len(sdk.calls) == 3
    sdk2 = FakeSDK([groq.APIConnectionError(request=REQ), {"ok": 1}])
    p2, _ = provider(sdk2)
    assert p2.complete_json(purpose="extract", system="s", user="u", schema={}) == '{"ok": 1}'


def test_server_errors_retry_but_auth_and_model_errors_do_not():
    sdk = FakeSDK([http_error(groq.InternalServerError, 503), {"ok": 1}])
    p, _ = provider(sdk)
    p.complete_json(purpose="extract", system="s", user="u", schema={})
    assert len(sdk.calls) == 2
    for exc, msg in ((http_error(groq.AuthenticationError, 401), "rejected the API key.*GROQ_API_KEY"), (http_error(groq.NotFoundError, 404), "not available")):
        sdk = FakeSDK([exc, {"ok": 1}])
        p, sleeps = provider(sdk)
        with pytest.raises(LLMUnavailable, match=msg):
            p.complete_json(purpose="extract", system="s", user="u", schema={})
        assert len(sdk.calls) == 1 and sleeps == []


def test_schema_failure_400_is_bad_output_other_400_is_unavailable():
    p, _ = provider(FakeSDK([http_error(groq.BadRequestError, 400, "Generated JSON does not match the expected schema. Please adjust your prompt.")]))
    with pytest.raises(LLMBadOutput):
        p.complete_json(purpose="extract", system="s", user="u", schema={})
    p, _ = provider(FakeSDK([http_error(groq.BadRequestError, 400, "context length exceeded")]))
    with pytest.raises(LLMUnavailable):
        p.complete_json(purpose="extract", system="s", user="u", schema={})


def test_finish_reasons_and_empty_content():
    class One(FakeSDK):
        def __init__(self, resp):
            super().__init__()
            self.resp = resp
            self.chat = SimpleNamespace(completions=SimpleNamespace(create=lambda **k: self.resp))
    for resp, exc in ((completion('{"a"', "length"), LLMUnavailable), (completion(None, "content_filter"), LLMRefused), (completion("  "), LLMBadOutput)):
        p, _ = provider(One(resp))
        with pytest.raises(exc):
            p.complete_json(purpose="extract", system="s", user="u", schema={})


# ------------------------------------------------------------------ structured loop with the real provider

def _gen(p):
    return generate(p, purpose="extract", system="s", user="u", model_cls=ExtractorOutput, validate=lambda o: ([], []))


def test_invalid_json_then_repair():
    sdk = FakeSDK(by_purpose={"extract": ["{not json", {"items": [], "vague_terms": []}]})
    p, _ = provider(sdk)
    out, residual, repaired = _gen(p)
    assert repaired and out.items == [] and len(sdk.calls) == 2
    assert "Output is not valid JSON" in sdk.calls[1]["messages"][1]["content"]


def test_pydantic_failure_then_failed_repair_is_controlled():
    sdk = FakeSDK(by_purpose={"extract": [{"items": [{"decision_id": "pages"}]}, {"items": "nope", "vague_terms": []}]})
    p, _ = provider(sdk)
    with pytest.raises(LLMOutputInvalid):
        _gen(p)


def test_provider_schema_rejection_uses_the_single_repair():
    bad = http_error(groq.BadRequestError, 400, "Generated JSON does not match the expected schema.")
    sdk = FakeSDK(by_purpose={"extract": [bad, {"items": [], "vague_terms": []}]})
    p, _ = provider(sdk)
    assert _gen(p)[2] is True
    sdk = FakeSDK(by_purpose={"extract": [bad, bad]})
    p, _ = provider(sdk)
    with pytest.raises(LLMOutputInvalid):
        _gen(p)


# ------------------------------------------------------------------ all AI capabilities through one Groq client

def test_all_five_capabilities_use_the_central_groq_client(client, use_provider):
    sdk = FakeSDK(by_purpose={
        "extract": [{"items": [{"decision_id": "deadline", "quote": "launch before 1 March"},
                               {"decision_id": "budget", "quote": "Budget not too high"}], "vague_terms": ["not too high"]}],
        "project_type": [{"project_type": "booking_website", "quote": "online booking"}],
        "draft": [GOOD],
        "clarify": [{"matches": [{"decision_id": "pages", "quote": "five pages: home, services, prices, gallery, contact"},
                                 {"decision_id": "budget", "quote": "up to INR 40,000"}],
                     "new_scope": [{"text": "Blog", "quote": "Maybe a blog later"}]}],
        "scope": [{"findings": [{"kind": "new", "decision_id": "features", "quote": "Can we also add a shopping cart?"}]}],
    })
    p, _ = provider(sdk)
    use_provider(p)

    ws = analyse(client, SALON)
    pid = ws["project"]["id"]
    assert ws["analysis"]["mode"] == "ai" and dec(ws, "deadline")["status"] == "confirmed" and dec(ws, "budget")["status"] == "unclear"
    assert ws["project"]["suggested_project_type"] == "booking_website" and ws["project"]["project_type"] is None
    assert ws["analysis"]["verification"]["project_type_source"] == "ai"

    d = client.post("/api/draft", json={"project_id": pid}).json()
    assert d["mode"] == "ai" and [v["tone"] for v in d["variants"]] == ["short", "friendly", "formal", "plain"]

    body = client.post("/api/clarify", json={"project_id": pid, "reply_text": SALON_REPLY}).json()
    assert body["mode"] == "ai"
    assert any(f["quote"] == "Maybe a blog later" and f["severity"] == "low" for f in body["workspace"]["findings"])

    body = client.post("/api/scope-check", json={"project_id": pid, "text": "Can we also add a shopping cart?"}).json()
    assert body["semantic"]["status"] == "ai"

    names = [c["response_format"]["json_schema"]["name"] for c in sdk.calls]
    assert names == ["briefready_extract", "briefready_project_type", "briefready_draft", "briefready_clarify", "briefready_scope"]
    assert all(c["model"] == "openai/gpt-oss-120b" and c["response_format"]["json_schema"]["strict"] for c in sdk.calls)
    # Privacy Shield still runs before the provider sees anything.
    assert all("Priya" not in c["messages"][1]["content"] for c in sdk.calls)


def test_project_type_ai_failure_falls_back_to_keywords(client, use_provider):
    sdk = FakeSDK(by_purpose={"extract": [{"items": [], "vague_terms": []}], "project_type": []})  # project_type -> 503s
    p, _ = provider(sdk, retries=0)
    use_provider(p)
    ws = analyse(client, SALON)
    assert ws["project"]["suggested_project_type"] == "booking_website"
    assert ws["analysis"]["verification"]["project_type_source"] == "rule_fallback"


def test_project_type_unsupported_quote_is_dropped(client, use_provider):
    bad = {"project_type": "ecommerce", "quote": "sells shoes online"}
    sdk = FakeSDK(by_purpose={"extract": [{"items": [], "vague_terms": []}], "project_type": [bad, bad]})
    p, _ = provider(sdk)
    use_provider(p)
    ws = analyse(client, SALON)
    assert ws["project"]["suggested_project_type"] == "booking_website"  # keyword rule, not the unsupported AI claim
    assert ws["analysis"]["verification"]["project_type_source"] == "rule"


def test_groq_outage_drafter_falls_back_and_analysis_fails_cleanly(client, use_provider):
    analysed = analyse(client)  # rules-only project
    sdk = FakeSDK(by_purpose={})  # every call -> 503
    p, _ = provider(sdk, retries=1)
    use_provider(p)
    d = client.post("/api/draft", json={"project_id": analysed["project"]["id"]}).json()
    assert d["mode"] == "template" and d["ai_error"] and [v["tone"] for v in d["variants"]] == ["plain"]
    r = client.post("/api/analyse", json={"text": SALON})
    assert r.status_code == 503 and r.json()["error"]["code"] == "AI_UNAVAILABLE"
    pid = r.json()["error"]["details"]["project_id"]
    ws = client.get(f"/api/projects/{pid}").json()
    assert all(x["status"] == "missing" for x in ws["decisions"])  # nothing fabricated
