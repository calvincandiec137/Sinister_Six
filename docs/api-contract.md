# API contract

Interactive OpenAPI: `http://127.0.0.1:8000/docs` (schemas in `backend/app/schemas/api.py`).
All request bodies reject unknown fields. Most project mutations return the full `Workspace`
so the UI always renders server state.

## Errors

```json
{ "error": { "code": "AI_UNAVAILABLE", "message": "...", "details": {}, "retry_after_seconds": 30 } }
```

| Status | Codes |
|---|---|
| 400 | `EMPTY_INPUT`, `INPUT_TOO_LONG`, `NOT_A_REQUEST`, `VALUE_REQUIRED`, `CONFIRMATION_REQUIRED`, `CANNOT_REMOVE`, `NO_QUESTIONS_SELECTED`, `INVALID_*` |
| 401 | `UNAUTHENTICATED` (token mode) |
| 404 | `NOT_FOUND`. Other users' projects also return 404 |
| 409 | `ALREADY_ANALYSED`, `NOT_ANALYSED`, `ROUND_NOT_EDITABLE`, `INVALID_STATE`, `ALREADY_RESOLVED`, `DUPLICATE` |
| 422 | `VALIDATION_ERROR` (schema), `POLICY_BLOCKED` (details = policy verdict) |
| 429 | `RATE_LIMITED` (+ `Retry-After`) |
| 500 | `INTERNAL_ERROR` (no stack traces) |
| 503 | `AI_UNAVAILABLE` (input preserved; `details.project_id` / `details.message_id`) |

## Endpoints

| Method & path | Purpose |
|---|---|
| `GET /api/health` | DB check + AI mode (`ai` / `rules_only`) |
| `GET /api/registry` | 12 decisions, project types, suggested exclusions |
| `GET /api/dashboard` | Totals, projects, approvals, recent findings |
| `POST /api/analyse` | **Agent 1.** `{text, client_name, business, project_name, channel, thread_subject, mode}` creates a project; `{project_id, mode}` retries a failed analysis. 201 → Workspace |
| `GET /api/projects/{id}` | Workspace |
| `PATCH /api/projects/{id}` | name, channel, thread_subject, signature, `project_type` / `clear_project_type` |
| `GET /api/projects/{id}/brief` | Composed brief + Markdown (confirmed info only, else "To be confirmed") |
| `GET /api/projects/{id}/missing` | Missing-information checklist |
| `PATCH /api/projects/{id}/decisions` | `{updates: [{decision_id, status?, value?, removed?, label?, ...}]}` |
| `POST /api/projects/{id}/requirements` | Add a custom requirement |
| `PUT /api/projects/{id}/questions` | Ordered list `[{id, text?, selected?}]` (draft round only) |
| `POST /api/projects/{id}/questions` | Add own question |
| `POST /api/projects/{id}/questions/regenerate` | New draft round from open items |
| `POST /api/clarify` | **Agent 2.** `{project_id, reply_text, mode}` → `{message_id, mode, verification, unanswered, workspace}`; creates pending proposals only |
| `POST /api/projects/{id}/proposals/apply` | `{proposal_ids}`; applies reviewed proposals |
| `POST /api/projects/{id}/proposals/{pid}/reject` | Reject a proposal |
| `POST /api/draft` | **Agent 3.** `{project_id, channel?, question_ids?, use_template?}` → variants with assembled body + verdict, `placeholders` |
| `POST /api/projects/{id}/approval` | `{draft_id, tone, final_text, edited}` → pending Approval (422 if policy blocks) |
| `GET /api/approvals?status=` | Approval queue across your projects |
| `POST /api/approvals/{id}` | `{action: approve \| reject \| mark_sent}` |
| `POST /api/scope-check` | **Agent 4.** `{project_id, text}` → `{message_id, semantic, finding_ids, workspace}` |
| `POST /api/projects/{id}/findings/{fid}/action` | `{action: ask \| add \| ignore, confirm, decision_id, value}` |
| `POST/PATCH/DELETE /api/projects/{id}/exclusions[/{eid}]` | Not Included editor (delete is soft) |
| `GET /api/projects/{id}/timeline` | Audit events, chronological, `actor: user \| ai \| system` |
| `GET /api/me` | Current user |
| `GET /api/policy` | Current v4 account policy (+ separate legacy daily-cap compatibility value) |
| `PUT /api/policy` | Save a v4 policy; legacy v1-v3 settings are translated at the API boundary |
| `GET /api/policy/history` | Version history, including imported v1-v3 browser history |
| `POST /api/policy/history/import` | Import previously browser-stored v1-v3 policy snapshots |
| `POST /api/policy/restore` | Restore a history version as a new current version |
| `POST /api/policy/test` | `{channel, message, policy? , thread?}` → shared guardrail verdict |
| `POST /api/agent/draft` | `{channel, client, thread, messages_sent_today, followups_sent}` → policy-controlled brief and draft |

The original intended contract from the brief is fully covered. The paths match it except that approvals
also have a queue (`/api/approvals`) and decision endpoints, and proposals, findings and questions
have their own action endpoints.

The policy tester returns `{verdict, rule, reason, suggested_rewrite}`. The agent draft returns
`brief`, `completeness`, `draft`, `questions_asked`, `status`, and `send_after`. Because this backend
has no Gmail/WhatsApp dispatch adapters or background scheduler, auto-send-safe drafts are not
reported as transmitted: they remain awaiting approval unless a sender is injected by the deployment.
Follow-up and quiet-hour decisions are persisted in the agent log and evaluated when the pipeline runs.
