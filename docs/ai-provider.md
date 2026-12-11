# AI provider: Groq

All AI calls go through one place: `backend/app/llm/client.py` (`GroqProvider`, created once per
process by `get_provider()`). Agents only call `provider.complete_json(...)` via
`llm/structured.generate`, and never name a model or build a request.

## Capabilities using the client
| Capability | Module | Purpose key |
|---|---|---|
| Extractor | `llm/analyse.py: propose_items` | `extract` |
| Project-type suggestion (Missing Information Engine) | `llm/project_type.py: propose_project_type` | `project_type` |
| Reply Matcher | `llm/clarify.py: propose_matches` | `clarify` |
| Drafter | `llm/draft.py: propose_wrapper` | `draft` |
| Scope Guard | `llm/scope.py: propose_scope_findings` | `scope` |

The project-type suggestion is new in this migration. It is evidence-locked (the quote must appear in
the request), stays a suggestion until the user confirms it, and falls back to the keyword rule when
the AI is uncertain or fails. `analysis.verification.project_type_source` records `ai`, `rule` or
`rule_fallback`. Template loading and the checklist itself remain deterministic.

## Model
`BRIEFREADY_MODEL` (default `openai/gpt-oss-120b`). As of 2026-12-11 Groq's docs list it as a
**Production** model with JSON Schema mode (including strict mode), 131,072-token context and
65,536 max completion tokens. **Account availability has not been verified yet** (no key was available).
Run `python -m app.cli check-ai` to confirm. If the model is unavailable to your account, set
`BRIEFREADY_MODEL=openai/gpt-oss-20b` (also strict-capable) or any other Groq model; unknown models
automatically use JSON Object mode.

## Structured output
* `strict` (auto for `openai/gpt-oss-120b` / `-20b`): `response_format={"type": "json_schema",
  "json_schema": {"name", "strict": true, "schema"}}`. The Pydantic schema is converted for strict mode:
  every object is closed (`additionalProperties: false`), every property is required (nullable fields
  stay as `anyOf [.., null]`), and `minLength`/`maxLength`/`title`/etc. are stripped from the wire
  schema (Pydantic still enforces them).
* `json_object` (other models): `{"type": "json_object"}` with the JSON Schema embedded in the system prompt.
* Override with `BRIEFREADY_LLM_OUTPUT_MODE=strict|json_schema|json_object`.

Constrained decoding is not trusted as evidence. Every response is still parsed with the existing
Pydantic schemas (field names unchanged), checked by the Evidence Lock, and given the single repair
retry. A Groq 400 "does not match the expected schema" counts as invalid output and uses that same repair.

## Generation parameters (`GENERATION_PROFILES`)
| Purpose | temperature | reasoning_effort |
|---|---|---|
| extract, clarify, scope, project_type | 0.0 | low |
| draft | 0.3 | low |

These are only sent for models known to support them (`KNOWN_MODELS`). Unknown models receive neither.
`max_completion_tokens` has a floor of 4096 because gpt-oss reasoning tokens count toward it.

## Retries and errors
The SDK's own retries are disabled (`max_retries=0`). `GroqProvider` owns one bounded policy:
`BRIEFREADY_LLM_MAX_RETRIES` (default 2) retries with exponential backoff and jitter (0.5 s base,
8 s cap). It honours `retry-after-ms` / `retry-after`, and fails fast if Retry-After exceeds 20 s.

| Condition | Retried? | Result |
|---|---|---|
| 429 rate limit | yes | then `LLMUnavailable` → 503 `AI_UNAVAILABLE` / fallback |
| timeout, connection error, 5xx | yes | then `LLMUnavailable` |
| 401/403 key, 404 model, other 400 | no | `LLMUnavailable` |
| 400 schema mismatch, empty content | no (repair instead) | `LLMBadOutput` → one repair → `LLMOutputInvalid` |
| `finish_reason=length` | no | `LLMUnavailable` |
| `finish_reason=content_filter` | no | `LLMRefused` |

## How results are labelled
| Situation | What the API / UI shows |
|---|---|
| AI result | `analysis.mode = "ai"`, draft `mode = "ai"`, scope `semantic.status = "ai"`, timeline actor `ai` |
| Rules-only (no key) | `mode = "rules_only"`, health `ai.mode = "rules_only"` with reason |
| Fallback after AI failure | Drafter: `mode = "template"` with `ai_error`; Scope: `semantic.status = "unavailable"` with deterministic findings; project type: `project_type_source = "rule_fallback"` |
| Provider failure (no safe fallback) | Extractor / Reply Matcher: 503 `AI_UNAVAILABLE`, input saved, nothing fabricated; UI offers retry or rules-only |

## Key loading and errors
`GROQ_API_KEY` is read from the environment, with `backend/.env` loaded by **python-dotenv**
(real environment variables take precedence). The key is never logged, printed or returned by the API.
* Missing key: the app starts in rules-only mode, and `/api/health` reports
  `"No GROQ_API_KEY configured (set it in backend/.env and restart)"`.
* Invalid key: every AI call fails fast (no retries) with
  `"Groq rejected the API key (401). Check GROQ_API_KEY in backend/.env, then restart the backend."`.
  That text appears in the 503 response and the UI error banner, and as `ai.last_error` in `/api/health`.
* Each retry is logged as `Groq retry purpose=... reason=rate limited (429) attempt=1/3 wait=...s`.

## Verifying live calls
```bash
cd backend
python -m app.cli check-ai                      # key accepted? model listed? one strict JSON call
BRIEFREADY_LIVE_TESTS=1 python -m pytest tests/test_live_groq.py -v   # all agents + full workflow (bash)
# PowerShell:  $env:BRIEFREADY_LIVE_TESTS=1; python -m pytest tests/test_live_groq.py -v
```
Live tests are opt-in, so a plain `python -m pytest` never uses the network or your quota.

**Verified 2026-12-11** with a real key: `openai/gpt-oss-120b` is listed for the account, strict mode
works, all 7 live tests passed (model, Extractor, project type, Reply Matcher, Drafter, Scope Guard,
complete workflow), and the full workflow ran in AI mode through the real servers. Back-to-back runs
hit Groq 429s (account per-minute limits). The client waited the Retry-After time and every call succeeded.

Note: `models.retrieve("openai/gpt-oss-120b")` returns 404 because the SDK percent-encodes the `/`.
`GroqProvider.model_available()` uses `models.list()` instead.
