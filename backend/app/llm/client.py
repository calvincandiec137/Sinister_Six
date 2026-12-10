"""Centralised LLM provider: Groq via the official `groq` Python SDK.

* One process-wide client, created lazily from GROQ_API_KEY. No key -> rules-only mode.
* Model from BRIEFREADY_MODEL (default openai/gpt-oss-120b). Agents never name a model.
* Structured output: strict JSON Schema for models known to support it, otherwise JSON Object mode
  with the schema in the prompt. Either way the caller still validates with Pydantic and the
  Evidence Lock — constrained decoding is never trusted as evidence.
* Generation parameters are centralised per agent purpose (GENERATION_PROFILES) and only sent when
  the model is known to support them.
* Bounded retries with exponential backoff + jitter, honouring Retry-After / retry-after-ms.
  The SDK's own retries are disabled so this is the single retry policy.
Tests replace the provider with set_provider(FakeProvider(...)).
"""
from __future__ import annotations

import logging
import random
import time
from dataclasses import dataclass
from typing import Any, Callable, Protocol

from ..config import get_settings

log = logging.getLogger("briefready.llm")


class LLMUnavailable(Exception):
    """Provider not configured, unreachable, rate-limited, timed out or erroring (HTTP 503)."""


class LLMRefused(Exception):
    """The provider declined / filtered the request."""


class LLMBadOutput(Exception):
    """The provider rejected or could not produce output matching the schema. Triggers the
    one repair retry in structured.generate (it is a model-output problem, not an outage)."""


class LLMProvider(Protocol):
    name: str

    def complete_json(self, *, purpose: str, system: str, user: str, schema: dict[str, Any],
                      max_tokens: int = 4000, effort: str = "low") -> str: ...


# ------------------------------------------------------------------ model + generation config

@dataclass(frozen=True)
class ModelCaps:
    strict_json_schema: bool
    temperature: bool
    reasoning_efforts: tuple[str, ...] = ()


# Capabilities verified against Groq docs (structured-outputs, reasoning, models) on 2026-12-11.
# Unknown models fall back to JSON Object mode and receive no optional parameters.
KNOWN_MODELS: dict[str, ModelCaps] = {
    "openai/gpt-oss-120b": ModelCaps(True, True, ("low", "medium", "high")),
    "openai/gpt-oss-20b": ModelCaps(True, True, ("low", "medium", "high")),
}
UNKNOWN_MODEL = ModelCaps(False, False, ())

# Low randomness for extraction/classification; modest variation for Drafter tones.
GENERATION_PROFILES: dict[str, dict[str, Any]] = {
    "extract": {"temperature": 0.0, "reasoning_effort": "low"},
    "clarify": {"temperature": 0.0, "reasoning_effort": "low"},
    "scope": {"temperature": 0.0, "reasoning_effort": "low"},
    "project_type": {"temperature": 0.0, "reasoning_effort": "low"},
    "draft": {"temperature": 0.3, "reasoning_effort": "low"},
}
DEFAULT_PROFILE = {"temperature": 0.0, "reasoning_effort": "low"}

# Strict mode needs closed objects with every property required; length/pattern keywords are not
# documented as supported, so they are stripped from the wire schema (Pydantic still enforces them).
_UNSUPPORTED_KEYWORDS = {"minLength", "maxLength", "minItems", "maxItems", "pattern", "format", "default", "title"}


def to_strict_schema(schema: Any) -> Any:
    if isinstance(schema, list):
        return [to_strict_schema(s) for s in schema]
    if not isinstance(schema, dict):
        return schema
    out = {k: to_strict_schema(v) for k, v in schema.items() if k not in _UNSUPPORTED_KEYWORDS}
    if out.get("type") == "object" or "properties" in out:
        out["additionalProperties"] = False
        out["required"] = list(out.get("properties", {}).keys())
    return out


def output_mode(model: str, override: str) -> str:
    if override in ("strict", "json_schema", "json_object"):
        return override
    return "strict" if KNOWN_MODELS.get(model, UNKNOWN_MODEL).strict_json_schema else "json_object"


def build_request(*, model: str, mode: str, purpose: str, system: str, user: str, schema: dict[str, Any],
                  max_tokens: int) -> dict[str, Any]:
    """Pure function: the exact chat.completions.create kwargs (unit-tested)."""
    caps = KNOWN_MODELS.get(model, UNKNOWN_MODEL)
    base = purpose.split(":")[0]
    profile = GENERATION_PROFILES.get(base, DEFAULT_PROFILE)
    sys_text = system
    if mode == "json_object":
        import json as _json
        sys_text = (system + "\n\nRespond with a single JSON object only, matching this JSON Schema exactly "
                    "(same field names, no extra fields):\n" + _json.dumps(schema, ensure_ascii=False))
        response_format: dict[str, Any] = {"type": "json_object"}
    else:
        response_format = {"type": "json_schema", "json_schema": {
            "name": f"briefready_{base}", "strict": mode == "strict",
            "schema": to_strict_schema(schema) if mode == "strict" else schema}}
    kwargs: dict[str, Any] = {
        "model": model,
        "messages": [{"role": "system", "content": sys_text}, {"role": "user", "content": user}],
        "response_format": response_format,
        "max_completion_tokens": max_tokens,
    }
    if caps.temperature and "temperature" in profile:
        kwargs["temperature"] = profile["temperature"]
    if profile.get("reasoning_effort") in caps.reasoning_efforts:
        kwargs["reasoning_effort"] = profile["reasoning_effort"]
    return kwargs


# ------------------------------------------------------------------ retry policy

MAX_RETRY_AFTER_SECONDS = 20.0  # a longer Retry-After is not waited out; we fail fast instead
# gpt-oss reasoning tokens count toward max_completion_tokens, so keep headroom above the JSON size.
MIN_COMPLETION_TOKENS = 4096
# 400 responses that mean "the model's output did not fit the schema" (documented message + error code).
SCHEMA_FAILURE_MARKERS = ("does not match the expected schema", "json_validate_failed", "failed to generate json")


def retry_after_seconds(headers: Any) -> float | None:
    if not headers:
        return None
    try:
        ms = headers.get("retry-after-ms")
        if ms is not None:
            return float(ms) / 1000.0
        s = headers.get("retry-after")
        if s is not None:
            return float(s)
    except (TypeError, ValueError):
        return None
    return None


def backoff_delay(attempt: int, base: float = 0.5, cap: float = 8.0) -> float:
    return min(cap, base * (2 ** attempt)) * (0.75 + random.random() * 0.5)


class GroqProvider:
    name = "groq"

    def __init__(self, api_key: str, model: str, *, timeout: float, max_retries: int, mode_override: str = "auto",
                 sleep: Callable[[float], None] = time.sleep, client: Any = None) -> None:
        try:
            import groq
        except Exception as exc:  # missing package or blocked native dependency
            raise LLMUnavailable(f"Groq SDK could not be loaded: {type(exc).__name__}") from exc
        self._groq = groq
        # SDK retries disabled: this class owns the (single) retry policy.
        self._client = client if client is not None else groq.Groq(api_key=api_key, timeout=timeout, max_retries=0)
        self.model = model
        self.mode = output_mode(model, mode_override)
        self.max_retries = max(0, max_retries)
        self._sleep = sleep
        self.timeout = timeout
        self.last_error: str | None = None  # most recent provider failure (shown by /api/health)

    def _unavailable(self, message: str) -> LLMUnavailable:
        self.last_error = message
        log.warning("Groq call failed: %s", message)  # message never contains the key or client text
        return LLMUnavailable(message)

    def _retry(self, purpose: str, reason: str, attempt: int, delay: float) -> None:
        log.info("Groq retry purpose=%s reason=%s attempt=%d/%d wait=%.2fs",
                 purpose, reason, attempt + 1, self.max_retries + 1, delay)
        self._sleep(delay)

    def model_available(self) -> bool:
        """True if the configured model is listed for this key. Uses models.list() because
        models.retrieve() percent-encodes the '/' in IDs like 'openai/gpt-oss-120b' and 404s."""
        g = self._groq
        try:
            return self.model in {m.id for m in self._client.models.list().data}
        except g.AuthenticationError as exc:
            raise self._unavailable("Groq rejected the API key (401). Check GROQ_API_KEY in backend/.env, "
                                    "then restart the backend.") from exc
        except g.APIError as exc:
            raise self._unavailable(f"Could not list Groq models: {type(exc).__name__}.") from exc

    def complete_json(self, *, purpose: str, system: str, user: str, schema: dict[str, Any],
                      max_tokens: int = 4000, effort: str = "low") -> str:
        g = self._groq
        kwargs = build_request(model=self.model, mode=self.mode, purpose=purpose, system=system, user=user,
                               schema=schema, max_tokens=max(max_tokens, MIN_COMPLETION_TOKENS))
        tries = self.max_retries + 1
        attempt = 0
        while True:
            try:
                resp = self._client.chat.completions.create(**kwargs)
                break
            except g.BadRequestError as exc:
                msg = (str(getattr(exc, "message", "")) + " " + str(getattr(exc, "body", ""))).lower()
                if any(k in msg for k in SCHEMA_FAILURE_MARKERS):
                    raise LLMBadOutput("Groq could not produce output matching the JSON schema") from exc
                raise self._unavailable(f"Groq rejected the request (400) for model '{self.model}'. "
                                        "Check BRIEFREADY_MODEL and BRIEFREADY_LLM_OUTPUT_MODE.") from exc
            except g.AuthenticationError as exc:
                raise self._unavailable("Groq rejected the API key (401). Check GROQ_API_KEY in backend/.env, "
                                        "then restart the backend.") from exc
            except g.PermissionDeniedError as exc:
                raise self._unavailable(f"This Groq API key is not allowed to use model '{self.model}' (403).") from exc
            except g.NotFoundError as exc:
                raise self._unavailable(f"Model '{self.model}' is not available to this Groq account (404). "
                                        "Set BRIEFREADY_MODEL in backend/.env to a model listed in your Groq console.") from exc
            except g.RateLimitError as exc:
                wait = retry_after_seconds(getattr(getattr(exc, "response", None), "headers", None))
                if attempt >= self.max_retries or (wait is not None and wait > MAX_RETRY_AFTER_SECONDS):
                    hint = f" Groq asked to wait {wait:.0f}s." if wait else ""
                    raise self._unavailable(f"Groq rate limit reached after {attempt + 1} of {tries} attempts.{hint} "
                                            "Try again shortly.") from exc
                self._retry(purpose, "rate limited (429)", attempt, wait if wait is not None else backoff_delay(attempt))
            except g.APITimeoutError as exc:
                if attempt >= self.max_retries:
                    raise self._unavailable(f"Groq did not respond within {self.timeout:.0f}s "
                                            f"({tries} attempts).") from exc
                self._retry(purpose, "timeout", attempt, backoff_delay(attempt))
            except g.APIConnectionError as exc:
                if attempt >= self.max_retries:
                    raise self._unavailable(f"Cannot reach Groq (network error, {tries} attempts). "
                                            "Check the internet connection.") from exc
                self._retry(purpose, "connection error", attempt, backoff_delay(attempt))
            except g.APIStatusError as exc:
                if exc.status_code < 500 or attempt >= self.max_retries:
                    raise self._unavailable(f"Groq returned an error ({exc.status_code}) after {attempt + 1} "
                                            "attempt(s).") from exc
                wait = retry_after_seconds(getattr(exc.response, "headers", None))
                self._retry(purpose, f"server error ({exc.status_code})", attempt,
                            wait if wait is not None and wait <= MAX_RETRY_AFTER_SECONDS else backoff_delay(attempt))
            attempt += 1
        self.last_error = None

        choice = resp.choices[0] if getattr(resp, "choices", None) else None
        if choice is None:
            raise LLMBadOutput("AI returned no choices")
        finish = getattr(choice, "finish_reason", None)
        if finish == "content_filter":
            raise LLMRefused("The provider filtered this request")
        if finish == "length":
            raise self._unavailable("Groq's answer was cut off (token limit reached).")
        text = getattr(choice.message, "content", None)
        if not text or not text.strip():
            raise LLMBadOutput("AI returned empty content")
        log.info("llm call purpose=%s model=%s mode=%s request_id=%s attempts=%d",
                 purpose, self.model, self.mode, getattr(resp, "id", None), attempt + 1)
        return text


# ------------------------------------------------------------------ provider registry (one client)

_override: LLMProvider | None = None
_override_set = False
_cached: LLMProvider | None = None
_cached_error: str | None = None


def set_provider(provider: LLMProvider | None) -> None:
    """Test hook / dependency injection. set_provider(None) forces rules-only mode."""
    global _override, _override_set
    _override, _override_set = provider, True


def reset_provider() -> None:
    global _override, _override_set, _cached, _cached_error
    _override, _override_set, _cached, _cached_error = None, False, None, None


def get_provider() -> LLMProvider | None:
    """Return the single configured provider, or None (rules-only mode)."""
    global _cached, _cached_error
    if _override_set:
        return _override
    if _cached is not None:
        return _cached
    s = get_settings()
    if not s.llm_configured or _cached_error:
        return None
    try:
        _cached = GroqProvider(s.groq_api_key or "", s.model, timeout=s.llm_timeout_seconds,
                               max_retries=s.llm_max_retries, mode_override=s.llm_output_mode)
    except LLMUnavailable as exc:
        _cached_error = str(exc)
        log.warning("LLM disabled: %s", exc)
        return None
    return _cached


def provider_status() -> dict[str, Any]:
    p = get_provider()
    s = get_settings()
    return {
        "mode": "ai" if p else "rules_only",
        "provider": getattr(p, "name", None),
        "model": getattr(p, "model", None),
        "output_mode": getattr(p, "mode", None),
        "reason": None if p else (_cached_error or ("No GROQ_API_KEY configured (set it in backend/.env and restart)"
                                                    if not s.groq_api_key else "AI disabled by BRIEFREADY_LLM_ENABLED")),
        "last_error": getattr(p, "last_error", None),
    }
