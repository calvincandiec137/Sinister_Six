# Architecture

```
Browser (React)  ──/api──▶  FastAPI routes  ──▶  services (transactions, audit)
                                               ├─▶ engine/   deterministic rules (no I/O)
                                               ├─▶ llm/      four agents, structured output
                                               └─▶ models    SQLAlchemy ─▶ SQLite / PostgreSQL
```

## Layers

| Layer | Location | Responsibility |
|---|---|---|
| Frontend | `frontend/src` | Dashboard, project workspace (Overview, Brief, Requirements, Questions, Replies, Drafts, Scope, Timeline), demo inbox/clients/policy/security screens. Holds no authoritative project state: every mutation calls the API and re-renders from the returned workspace. |
| API | `backend/app/routes` | Request validation (strict Pydantic, `extra="forbid"`), auth, rate limit, commit per request, error envelope. |
| Services | `backend/app/services` | Orchestrate each workflow in one transaction; write `AuditEvent`, `DecisionHistory`, `BriefVersion`. |
| Engine | `backend/app/engine` | Evidence Lock, classification, Missing Information Engine, question selection, reply numbering, scope comparison, severity, wrapper/policy checks, masking. Pure functions. |
| LLM | `backend/app/llm` | `client.py` (single provider config), `prompts.py`, `structured.py` (validate + one repair), agents `analyse.py`, `clarify.py`, `draft.py`, `scope.py`. |
| Registry | `backend/app/registry` | The 12 canonical decisions, question bank, project templates, fixed copy (fallback wording, suggested exclusions, cost sentence). |
| Persistence | `backend/app/models.py`, `backend/alembic` | 15 tables, Alembic migrations. |

## Key design decisions

* **One decision registry.** `registry/decisions.py` holds the 12 canonical decisions with the IDs,
  labels, gates and weights that already existed in the frontend fixtures. Every agent, engine
  function and UI reads from it. Template items and user-added items live in the same `decisions`
  table (`kind = canonical | template | custom`) so the whole pipeline treats them uniformly.
* **The model interprets; code decides.** Models return evidence (quotes) only. The engine verifies
  every quote is an exact substring, decides Confirmed vs Unclear, computes severity, and refuses
  unknown IDs. Model output is never written to a decision without a human applying it, except the
  initial extraction, which can only produce Confirmed through the code classifier.
* **Rules-only mode.** If no provider is configured (or the SDK cannot load), the same pipeline runs
  with deterministic extractors, so the paste-and-review experience never depends on the AI.
* **Shared state.** All four agents read the same project, decisions, question round and exclusions.
  Reply new-scope items become `ScopeFinding` rows, so the Scope tab is the single place to act on them.
* **No sending.** Approval and transmission are separate. The app only marks a message as sent when
  the user says they sent it manually.

## Model and provider

**Groq** via the official `groq` Python SDK (sync `Groq` client, since the API routes are synchronous),
configured only in `llm/client.py`. See [ai-provider.md](ai-provider.md) for the model choice,
structured-output modes, generation parameters, retries and fallbacks.

## Existing features preserved

The demo Inbox, Clients, Policy and Connections screens, the Privacy Shield preview, the client-side
policy rules (`policy/check.ts`), the design system, theme toggle and sample messages are unchanged
in behaviour. The mock API (`mock/api.ts`) and canned analysis fixtures were removed and replaced by
the backend.
