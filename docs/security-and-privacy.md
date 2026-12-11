# Security and privacy

## Privacy Shield
* `engine/privacy.py` (a port of `frontend/src/shield/mask.ts`) masks emails, links, phone numbers,
  @handles and the project's client name (`[NAME_1]`, `[EMAIL_1]`, `[PHONE_1]`, ...) **before any model
  call**. Quotes are verified against the masked text.
* The placeholder→original mapping is stored server-side (`messages.mask_map`) and returned only to
  the project owner so the browser can restore names. It is never included in a prompt.
* Limits: organisation names and unusual formats are not detected automatically. The UI says
  masking is best-effort and lets the user view the masked text the AI saw.

## Prompt injection
Every agent prompt states that client text is untrusted data, wraps it in tags, and gives the model no
tools. Outputs are schema-validated and evidence-locked, so injected instructions cannot create
decisions, change status or add IDs. A heuristic flags likely injections (`injection_suspected`) and
the UI shows a warning.

## API security
* Secrets only from environment variables. `.env` is gitignored. The frontend never sees API keys.
* Auth: `dev` mode (single local user) for local use. `token` mode requires `Authorization: Bearer`;
  tokens are random 32-byte values stored as SHA-256 hashes.
* Authorization: every project-scoped call checks ownership. Other users' projects return 404.
* All bodies are validated with strict Pydantic schemas (unknown fields rejected; length limits;
  6000-character input cap).
* Rate limit on AI-backed endpoints (`BRIEFREADY_RATE_LIMIT_PER_MINUTE`, per user, in-process).
* Client responses never include stack traces. Application log lines record the agent purpose and
  provider request ID, not client text; unhandled-error tracebacks go to the server log only.
* No HTML rendering of user or model text (React escapes everything; no `dangerouslySetInnerHTML`).
* CORS is restricted to configured origins; the dev setup uses a same-origin proxy.

## Human oversight (enforced in code)
* AI suggestions never confirm a decision without a code rule; reply proposals and scope findings
  require explicit user actions (`Add to brief` also requires `confirm=true`).
* No agent can approve a brief, add scope, send a message, state prices, promise dates or guarantee
  outcomes. The wrapper and final-message policy checks block these. The only cost sentence is
  code-defined.
* Approval is separate from transmission, and BriefReady has no sending integration.
* The timeline distinguishes `ai`, `system` and `user` actors.
