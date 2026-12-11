# Database schema

SQLAlchemy 2 models in `backend/app/models.py`; migration `backend/alembic/versions/0001_initial_schema.py`.
SQLite (default, foreign keys enforced via `PRAGMA foreign_keys=ON`) or PostgreSQL via `DATABASE_URL`.

| Table | Purpose | Key relations |
|---|---|---|
| `users` | Account; `api_token_hash` (SHA-256) for token mode | — |
| `clients` | Client name, business | `owner_id → users` |
| `projects` | Channel, thread subject, signature, confirmed + suggested project type, analysis status/mode/error, injection flag, vague terms, verification stats, `brief_version` | `owner_id → users`, `client_id → clients` |
| `messages` | `kind = request \| reply \| later \| outbound`; `raw_text`, `masked_text`, `mask_map` (never sent to a model) | `project_id` |
| `decisions` | One requirement item (canonical / template / custom): status, value, exact quote + offsets, reason, flags, origin, priority, gate, blocking, removed, version, confirmed_at. Unique `(project_id, key)` | `project_id`, `source_message_id → messages` |
| `decision_history` | Before/after status and value, actor (`user`, `user_accepted_ai`, `user_accepted_rule`, `system`), version | `decision_id`, `user_id` |
| `brief_versions` | Snapshot JSON per version + reason | `project_id`, unique `(project_id, version)` |
| `question_rounds` | `draft \| sent \| superseded`, `sent_at` | `project_id` |
| `questions` | Position (= numbering), text, original text, `closes` (decision keys), selected, edited, source | `round_id`, `project_id` |
| `reply_proposals` | Clarification responses: proposed status + quote, `pending \| applied \| rejected \| unresolved`, source `ai \| rule`, question number | `message_id`, `project_id` |
| `drafts` | Channel, subject, mode, verbatim question snapshot, variants with verdicts, dropped variants | `round_id`, `project_id` |
| `approvals` | Final text, tone, edited flag, policy verdict, `pending \| approved \| rejected \| sent_manually` | `draft_id`, `created_by`, `decided_by` |
| `scope_findings` | kind, decision key, quote + offsets, stored `brief_value`, code severity, hedged, explanation, source, `open \| asked \| added \| ignored` | `message_id`, `exclusion_id` |
| `exclusions` | Not Included items, soft-deleted | `project_id` |
| `audit_events` | Timeline: actor `user \| ai \| system`, type, summary, data | `project_id`, `user_id` |

Integrity rules enforced in code: every decision change writes `decision_history`; every change to the
confirmed state records a `brief_versions` row; findings and proposals are never deleted; AI outputs
never overwrite user-edited or confirmed values. Compound changes run in one transaction per request.
Project requirement templates are configuration (`registry/templates.py`), not a table; the chosen
template is stored in `projects.project_type` and its items are created as `decisions(kind="template")`.

New migration: `cd backend && alembic revision --autogenerate -m "..."`, then review the file.
