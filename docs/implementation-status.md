# Implementation status

_Last updated: 2026-12-11 (LLM provider migrated from Anthropic to Groq)_

## Starting point (audit)
The repository held only a frontend (React 18, Vite 6, TypeScript, react-router, custom CSS design
system) backed by `mock/api.ts`, which returned canned fixtures for three sample messages, with all
state in `sessionStorage`. It already defined the 12 canonical decisions, gates, weights, the
question bank, Privacy Shield masking, policy rules R1–R11, and the demo Inbox, Clients, Policy and
Connections screens. There was no backend, database, LLM integration, auth or tests. No fallback
wording or exclusion defaults attributed to Chintan were found.

## Done and tested
| Area | Status |
|---|---|
| Canonical 12-decision registry (reused IDs/labels/gates/weights) | Done |
| Agent 1 Extractor: schema, Evidence Lock, one repair, controlled failure, code classification | Done, tested with fake provider + rules-only |
| Dynamic Missing Information Engine: 6 templates + "other", N/A defaults, custom items, priorities | Done, tested |
| Agent 2 Reply Matcher: numbered + free text, persisted numbering, hedges never confirmed, proposals need review, new_scope → findings | Done, tested |
| Agent 3 Drafter: 3 tones, wrapper checks, deterministic assembly, Gmail subject/signature, plain template, final policy check, approval queue, manual send | Done, tested |
| Agent 4 Scope Guard: deterministic-first, semantic model, Evidence Lock, code severity, stored brief values, ask/add/ignore, Not Included editor | Done, tested |
| Persistence: 15 tables, Alembic migration, history, brief versions, audit | Done, tested (migration test) |
| API contract + OpenAPI, error envelope, status codes | Done |
| Auth (dev / token), ownership checks, rate limit | Done, tested |
| Frontend: dashboard, approval queue, 8-tab workspace, all actions wired to the API, loading/empty/error states | Done; type-checked, built, helper/client unit tests, API-level end-to-end run |
| Rules-only mode (no API key) for every workflow | Done, tested |

## Known limitations / decisions needing an owner
1. **Live Groq verified (2026-12-11).** With a real key in `backend/.env`, the key was accepted,
   `openai/gpt-oss-120b` is available, and all agents plus the full workflow passed live. Watch the
   account's Groq rate limits: busy periods cause 429 retries (handled) and could cause 503s if
   Retry-After exceeds 20 s.
2. **Generation parameters** are centralised (temperature 0.0 for extraction/classification, 0.3 for the
   Drafter; reasoning_effort low), and sent only to models known to support them.
3. **Pending approval:** plain-template wording reuses the existing app copy
   (`registry/copy.py: FALLBACK_WRAPPER`), and the suggested exclusions are a starter list. Both are
   labelled pending until Chintan supplies approved text.
4. **Provisional:** decision descriptions, detection patterns, template contents, vague/hedge lexicons
   and the severity policy (`engine/scope.py: SEVERITY_POLICY`) need owner review.
5. Rules-only extraction is intentionally conservative and English-only. It will miss phrasing the
   patterns don't cover. It never invents values.
6. Masking does not detect organisation names, and other names only when they match the client name.
7. The rate limiter is per process. Use one worker or a shared store.
8. No browser-automation (click-through) or responsive tests yet. UI verification so far is type-check,
   build, unit tests and the API-level end-to-end run.
9. The demo Inbox, Clients, Policy and Connections screens remain client-side simulations (as before).
   The client-side policy settings do not configure the backend policy, which uses fixed defaults
   (max 5 questions, R7–R10 always on).
10. Token-mode auth has no UI for signing in yet. The frontend reads a token from
    `localStorage['briefready:token']` if present.

## Suggested next steps
Live-key smoke tests, owner review of provisional content, Playwright UI tests, a sign-in screen,
PostgreSQL in CI, and an optional sending integration behind a separate explicit send action.

## Frontend reimagination: "the brief fills in" (2026-12-11)
Frontend-only; no API, schema or backend changes.
* Signature visual language: each decision is a slot. Missing = dashed, Unclear = hatched, Confirmed = solid,
  N/A = muted. It's used in the Brief Map, the ledger, the dashboard meters and the brand mark.
* Workspace tabs consolidated 8 → 6: Review, Ask client, Replies, Scope, Brief, History. Legacy `?tab=` values
  (overview, requirements, questions, drafts, timeline) and in-app `goTab()` calls resolve via `TAB_ALIASES`.
* Readiness has two named denominators: "N of M applicable decisions confirmed" (the 12 canonical decisions)
  and a separate "Checklist: x of y". Ready to quote/build always come from the server.
* The landing page has the working composer in the first viewport. The illustration is captioned as not live,
  and its finished state is the default (animation is an opt-in enhancement that respects reduced motion).
* No mobile sticky action bar: one in-flow contextual action from `nextAction()`.

Known UI limitations:
* Brief versions are stored but have no list endpoint. The Brief tab says so and links to History (a change log).
* Inbox, Clients, Connections, kill switch, demo audit log and the Policy tester are browser-side simulations,
  labelled as such. Policy edits do not change server checks.
* Keyboard navigation was built with native buttons, aria-expanded/aria-pressed and focus rings. No automated
  keyboard or screen-reader test was run.
