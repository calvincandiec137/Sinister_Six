# BriefReady

BriefReady turns vague client requests ("Build a modern website for my business, quickly") into
evidence-backed, editable project briefs. It extracts only what the client actually said, flags
vague language, computes what is still missing for this kind of project, drafts clarification
messages, matches the client's replies, and guards the agreed scope afterwards.

**AI proposes, code verifies, humans decide.** No model output becomes a confirmed requirement
without a deterministic check and a human action, and nothing is ever sent to a client automatically.

## Repository layout

| Path | What it is |
|---|---|
| `frontend/` | React 18 + Vite + TypeScript UI (dashboard, 8-tab project workspace, demo inbox/clients/policy screens) |
| `backend/` | FastAPI + Pydantic + SQLAlchemy 2 + Alembic API, four AI agents, deterministic engine |
| `docs/` | Architecture, agent workflows, API contract, schema, security, testing, status |

## Quick start (local)

Prerequisites: Python 3.11+ and Node 20+.

```bash
# 1. Backend  (http://127.0.0.1:8000, OpenAPI docs at /docs)
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate      macOS/Linux: source .venv/bin/activate
pip install -r requirements-dev.txt
#   If your machine blocks native extensions (Windows Application Control), use instead:
#   DISABLE_SQLALCHEMY_CEXT=1 pip install --no-binary sqlalchemy -r requirements-dev.txt
cp .env.example .env            # optional: add GROQ_API_KEY for AI mode
python -m app.cli check-ai       # optional: verify key + model (needs a key)
python -m uvicorn app.main:app --reload   # runs Alembic migrations on start (SQLite file by default)
#   Use "python -m uvicorn", not "uvicorn": Windows Application Control can block the uvicorn.exe launcher.

# 2. Frontend (http://localhost:5173, proxies /api to :8000)
cd ../frontend
npm install
npm run dev
```

Without `GROQ_API_KEY` the app runs in **rules-only mode**: analysis, reply matching and
scope checks use deterministic rules, and drafts use the plain template. Every workflow still works.

## Tests

```bash
cd backend && python -m pytest          # 78 offline tests (live Groq tests are opt-in, see docs/ai-provider.md)
cd frontend && npm test                 # 12 tests: text helpers and API client
cd frontend && npm run build            # type-check + production build
```

## Configuration

All settings are environment variables (see `backend/.env.example`): `DATABASE_URL`,
`GROQ_API_KEY`, `BRIEFREADY_MODEL` (default `openai/gpt-oss-120b`), `BRIEFREADY_LLM_MAX_RETRIES`,
`BRIEFREADY_LLM_OUTPUT_MODE`, `BRIEFREADY_AUTH_MODE`
(`dev` or `token`), `BRIEFREADY_CORS_ORIGINS`, `BRIEFREADY_RATE_LIMIT_PER_MINUTE`, and others.

## Deployment notes

* Use PostgreSQL in production: set `DATABASE_URL=postgresql+psycopg://...` and `pip install "psycopg[binary]"`.
  Run `python -m app.cli migrate` (or keep `BRIEFREADY_AUTO_MIGRATE=true`).
* Set `BRIEFREADY_AUTH_MODE=token` and create users with `python -m app.cli create-user "Name"`.
* Build the frontend with `npm run build` and serve `frontend/dist` from the same origin as the API
  (reverse proxy `/api` to uvicorn), or set `VITE_API_BASE` at build time and add the origin to
  `BRIEFREADY_CORS_ORIGINS`.
* Run uvicorn with one worker, or replace the in-process rate limiter with a shared store.

AI provider details: [docs/ai-provider.md](docs/ai-provider.md).
See [docs/implementation-status.md](docs/implementation-status.md) for what is done and what is not.
