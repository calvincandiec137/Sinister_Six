# Testing

## Backend: `cd backend && python -m pytest` (78 offline tests + 7 opt-in live)

Tests run against in-memory SQLite with a scriptable `FakeProvider` (`tests/conftest.py`) that
replaces the model, so every agent path (valid, invalid, repair, outage) is exercised without network.

| File | Covers (spec §16) |
|---|---|
| `test_extractor.py` | Rules-only fixture parity, multiple requirements, masking before the model call, vague/hedge/precision classification, unknown IDs + duplicates → repair, paraphrased quotes dropped, malformed JSON → controlled 503 with text preserved, rules-only retry, provider outage, prompt injection, input validation, no re-analysis |
| `test_missing.py` | Suggested vs confirmed type, template items never confirmed, category differences + retirement, confirmed/N/A exclusion, fully specified project, user-added + removal, prioritisation + no duplicate questions, value required, history + brief versions |
| `test_reply.py` | Numbered mapping by sent order, tentative answers never matched, free text, unmatched reply, open-only matching, proposals need review, AI wrong quote dropped + numbering enforcement, repair → 503 with reply preserved, no overwrite of edited values, reject |
| `test_drafter.py` | Every wrapper rule, three variants + verbatim questions + model never sees question text, invalid variants dropped / all invalid → template, no-LLM template, Gmail subject exactness + signature, missing subject blocked, approval flow + edit tracking + never auto-send, policy blocks edited prices/promises/dates, questions may contain numbers and `?` |
| `test_scope.py` | Deterministic page/budget/deadline changes (high), contradiction, semantic new feature + Evidence Lock, exclusion + hedged request, duplicates + brief repeats dropped, Scope Guard failure → deterministic only, model can't "change" an unconfirmed decision, severity policy, ask/add(confirm)/ignore + timeline, Not Included editor |
| `test_integration.py` | Full AI workflow (each stage's model input asserted) and full rules-only workflow |
| `test_groq_client.py` | Groq client init (one shared client, SDK retries off), missing key → rules-only, strict request shape + strict-schema conversion, generation profiles, unknown model → JSON Object mode, valid response, rate limit (Retry-After, bounded, fail-fast), timeout, connection error, 5xx vs 401/404, schema-400 → repair, finish reasons, invalid JSON / Pydantic failure / failed repair, all five capabilities via the real `GroqProvider` with a fake transport, project-type fallback + Evidence Lock, outage → Drafter template + controlled 503 |
| `test_live_groq.py` | Opt-in (`BRIEFREADY_LIVE_TESTS=1`): model availability, one real call per capability, complete workflow on Groq. 7/7 passed live on 2026-12-11 |
| `test_security.py` | Masking/restore, token auth + cross-project isolation (404), rate limit 429, error envelope, health, Alembic migration creates every table |

## Frontend: `cd frontend && npm test` (12 tests, Vitest)
`lib/text.test.ts` (placeholder restore, highlighting, edit detection, reorder) and
`api/client.test.ts` (request shape, error envelope → `ApiError`, policy details, network failure,
non-JSON errors). `npm run build` runs the TypeScript type-check and production build.

## Manual / end-to-end
The full workflow was driven through the Vite dev proxy against a running backend (analyse →
project type → draft → approval → mark sent → reply → apply → scope check → timeline → brief →
dashboard). Browser-level UI tests (clicking through screens, responsive checks) are **not** automated
yet; see implementation-status.md.
