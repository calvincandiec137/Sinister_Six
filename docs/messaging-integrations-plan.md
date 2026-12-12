# Gmail and WhatsApp Messaging Integrations

## Purpose

This document describes the messaging architecture and tracks what is implemented. Gmail integration is in progress; WhatsApp remains planned.

## Product decisions

| Area | Decision |
|---|---|
| Gmail | Use Google's hosted Gmail MCP server as the Gmail tool interface, with user-authorized OAuth. BriefReady's backend is the MCP client. |
| WhatsApp | Use Meta's WhatsApp Business Platform Cloud API for a business number. Receive inbound messages through Meta webhooks and send through the Graph API. |
| In-app notifications | New inbound messages create persistent notifications in BriefReady and update the open website. Offline users see unread alerts when they return. |
| Human control | Reading and analysis can be automated after connection. The freelancer reviews the exact message and destination, then explicitly clicks a destination-labeled **Send** button. That click is both the approval and dispatch authorization. There is no automatic reply mode. |
| AI boundary | Models may propose classifications and draft text. They do not receive provider credentials or call provider tools directly. Backend code enforces permissions, policies, and the send state machine. |
| Data boundary | Connections and messages belong to a BriefReady user. The frontend never receives provider access or refresh tokens. |

Google documents a remote Gmail MCP server that can search and read messages, create drafts, and send or reply to mail. BriefReady must connect as an MCP host/client and authorize through Google OAuth; the MCP endpoint alone is not a user connection. See Google's [Gmail MCP setup guide](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server) and [Workspace MCP tool reference](https://developers.google.com/workspace/guides/mcp-server-tools).

Meta's Cloud API is for WhatsApp Business Platform accounts and business phone numbers. Its messaging API sends messages and its webhook integration delivers subscribed events. It is not a bridge to a personal WhatsApp account or a general import of personal chat history. See Meta's [WhatsApp Business Platform overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview) and [webhook setup guide](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/).

Gmail MCP provides Gmail tool calls, but it is not itself the mailbox push-notification mechanism. To surface new mail promptly, the backend also needs Gmail API `watch` with Cloud Pub/Sub, followed by history sync to fetch the changed messages. Google says push notifications are typically delivered within seconds but may be delayed or dropped; watches must be renewed at least every seven days (daily renewal is recommended), and reconciliation is needed. See Google's [push notification guide](https://developers.google.com/workspace/gmail/api/guides/push) and [synchronization guide](https://developers.google.com/workspace/gmail/api/guides/sync).

## Current project baseline and delivery status

The app already has project analysis, reply proposals, draft generation, policy checks, approval records, and audit history. The existing project-draft approval workflow remains manual. Gmail replies in the connected Inbox use a separate explicit preview-and-send flow.

The Gmail implementation is in progress in this repository. It has backend OAuth routes and encrypted token storage, a Gmail MCP client, bounded recent-message sync, Gmail API Watch/Pub/Sub ingestion, persistent in-app notifications, a site-wide unread badge/toast, and an explicit email reply preview/send action. Watch registration begins on the first manual sync, and a backend task renews active watches daily. The site checks for new notifications every 15 seconds; it does not yet use SSE/WebSockets. Without Pub/Sub configuration, new mail is only picked up by manual sync.

WhatsApp remains a simulated UI with no live Meta connection. The frontend does not have a sign-in experience; local development auth maps requests to one local user and is not suitable for multi-user deployment. The Gmail OAuth flow and send path still require setup and live-account validation with Google credentials.

Useful existing code includes:

- `backend/app/routes/draft.py` and `backend/app/services/drafts.py`: draft approval flow.
- `backend/app/models.py`: users, projects, messages, approvals, and audit events.
- `backend/app/engine/privacy.py`: mask data before model calls.
- `backend/app/services/common.py`: ownership checks, serialization, and audit helpers.
- `frontend/src/screens/InboxScreen.tsx` and `frontend/src/screens/SecurityScreen.tsx`: simulated UI surfaces to connect to backend state.

## Target architecture

```mermaid
flowchart LR
  UI[React app] -->|OAuth start, sync, review, send| API[FastAPI routes]
  Google[Google OAuth and Gmail MCP] <-->|OAuth and MCP calls| GMCP[Gmail MCP adapter]
  Google -->|Gmail watch via Cloud Pub/Sub| GH[Gmail event receiver]
  Meta[Meta WhatsApp Cloud API] -->|signed HTTPS webhook| WH[Webhook route]
  GH --> SVC[Integration and message services]
  WH --> SVC
  API --> SVC
  SVC --> DB[(SQL database)]
  SVC --> PRIV[Masking and analysis workflow]
  SVC --> N[Persistent in-app notifications]
  N -->|15-second inbox polling| UI
  PRIV --> DB
  SVC -->|reviewed payload after explicit Send click| SEND[Provider send adapters]
  SEND --> GMCP
  SEND --> Meta
```

### Components and responsibilities

| Component | Responsibility |
|---|---|
| Integration routes | Start and complete OAuth, list connection status, disconnect, request Gmail sync, and initiate a user-reviewed send. Never return credentials. |
| Gmail MCP adapter | Establish an authorized MCP session, call only the Gmail operations required by the product, normalize results, and map provider errors. It owns no policy or approval decisions. |
| Gmail event receiver | Accept authenticated Cloud Pub/Sub notifications, map a mailbox to its connection, and run incremental history sync. The notification signals mailbox changes; it does not contain the message body. |
| WhatsApp adapter and webhook | Verify webhook setup/signatures, parse supported inbound message events, deduplicate deliveries, send approved payloads, and process status callbacks. |
| Notification service | Persist unread notifications and let the open Inbox poll for changes; Inbox state comes from the API/database, so reconnecting recovers missed events. SSE/WebSocket delivery is a later improvement. |
| Integration service | Enforce current-user ownership, connection status, channel availability, and safe state transitions. |
| Message ingestion service | Normalize provider identifiers, sender, recipient, subject, body, timestamps, and attachments metadata; persist idempotently; mask content before AI processing. |
| Existing analysis services | Receive normalized, user-selected message text through the current evidence-locked analysis/reply workflows. AI proposals remain unconfirmed until the user applies them. |
| Review/send service | Bind the exact preview payload to the user's Send action, enforce channel checks, create one send attempt, call the provider, and record approval, outcome, and audit event. |
| Database and secret store | Persist connection metadata and normalized messages. Encrypt OAuth refresh tokens and long-lived provider tokens with a managed key or equivalent envelope encryption. |

Provider-specific details stay behind adapters. The rest of BriefReady works with normalized messages and an interface such as `list_new_messages`, `get_message`, `send_message`, and `get_connection_status`. Gmail MCP and WhatsApp Cloud API must not be coupled to project-analysis rules.

## Message and approval flow

### Inbound Gmail and website alerts

1. A user connects Gmail using OAuth from the BriefReady Connections screen.
2. The backend stores connection metadata and encrypted tokens, then displays the connected account and granted access.
3. The backend registers and renews Gmail API `watch` for the selected mailbox/labels. Pub/Sub notifications trigger incremental history sync; the sync fetches changed messages and stores them idempotently by provider message ID.
4. Each newly synced inbound message creates an unread notification in BriefReady. The open site checks every 15 seconds and shows a toast plus an Inbox badge; if the user is offline, the notification remains unread and appears on their next visit. The notification contains a sender and subject snippet and links to the message.
5. The Inbox lists new messages. The user chooses a message and confirms the client/project match; an AI match may be shown as a suggestion only.
6. The user starts analysis or reply matching. The Privacy Shield runs before any model call, and proposed brief changes remain reviewable.

Gmail MCP provides tool calls but not mailbox push notifications. Gmail push only signals a mailbox history change, so the backend then calls history sync and fetches message details. The implementation renews watches daily and provides **Sync Gmail**. A periodic mailbox reconciliation job is still needed to recover a notification that Pub/Sub permanently drops. The UI should say new mail usually appears within seconds, not promise instantaneous delivery.

### Inbound WhatsApp

1. An administrator configures the Meta app, business account, phone number, webhook URL, and subscribed message/status fields.
2. Meta verifies the webhook endpoint. The backend validates event authenticity, acknowledges promptly, and queues or persists message events idempotently.
3. New messages create persistent in-app notifications and update the open website through the same live channel as Gmail. Offline users see unread notifications on return.
4. The Inbox displays incoming messages from the connected business number. The user confirms project/client association before analysis or response drafting.
5. Media is initially represented by metadata and a secure provider reference; downloading and storing media is a separate, explicitly scoped feature.

### Outbound email or WhatsApp

1. The user generates a draft from the selected conversation/project and edits it if needed.
2. The user opens the send preview, which shows client, channel, email address or WhatsApp number, Gmail subject or WhatsApp destination, exact final message, source conversation, connection status, and provider send constraints. Recipient and message remain editable before sending.
3. The user clicks one clear destination-labeled action such as **Send email to name@example.com** or **Send WhatsApp to +91…**. That deliberate click records the human's approval of the exact rendered payload and authorizes dispatch. There is no unattended send path.
4. The backend rechecks user ownership, connected provider, destination, policy result, content version/hash, and channel constraints immediately before dispatch. It sends only the exact payload shown in the preview.
5. The backend stores the provider response and delivery status. The UI shows sent, failed, or unknown outcome and the audit timeline records the actor, approved content hash, destination, and send result.

Changing the message, recipient, subject, channel, or connection before the click changes the payload that is reviewed; the final rendered values are the ones bound to the send request. The frontend must not call Gmail or Meta directly. Existing queued/manual approvals remain supported, but they do not authorize a connected send on their own.

WhatsApp sends must also respect the current platform rules, including the customer-service window and approved templates where required. The backend should expose the applicable status/reason in the UI and fail closed when it cannot determine whether a send is allowed. Check Meta's current [messaging and template documentation](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview) during implementation because provider policies can change.

## Proposed data model changes

Use Alembic migrations; do not store provider credentials in `User`, `Project`, frontend storage, or plaintext `.env` values belonging to individual users.

### `integration_connections`

Suggested fields:

- `id`, `owner_id`, `provider` (`gmail_mcp` or `whatsapp_cloud`), `status` (`connected`, `needs_reauth`, `disconnected`, `error`).
- Provider account identifiers and non-secret configuration (Google email, Meta business account ID, phone number ID, display number).
- Granted scopes, token expiry, encrypted credential payload/key version, `connected_at`, `last_sync_at`, and safe error code.
- Unique constraint on owner/provider/account identity as appropriate.

Never return the encrypted credential payload through API serialization. A disconnect operation should revoke credentials where supported, clear stored secrets, and stop sync/webhook routing for that connection.

### Message identity and provenance

Extend `messages` or add a provider-ingestion table with nullable `connection_id`, `provider_message_id`, `provider_thread_id`/conversation ID, direction, sender/recipient, received/sent timestamps, and attachment metadata. Add a uniqueness constraint for `(connection_id, provider_message_id)` to make webhook retries and repeated sync safe. Continue using the existing `project_id` after the user associates a message with a project; keep unassigned messages visible in the Inbox without inventing a project.

Raw external text is sensitive. Store only the amount needed for the feature, keep the existing masked representation for AI use, restrict raw text to the owning user, and define retention/deletion behavior before production rollout.

### In-app notifications

Add a `notifications` table with `id`, `owner_id`, nullable `message_id`, type, safe display metadata, `created_at`, `read_at`, and an optional destination key. Create the notification in the same transaction as first persistence of an inbound message. Provider-message uniqueness prevents duplicate notifications. Add unread list/count and mark-read API actions. Use authenticated SSE for live, one-way updates; on reconnect, the site loads unread notifications from the database. Browser/system notifications are optional later work and should not expose full message bodies by default.

### Approval and send attempts

Extend the approval/send state machine with provider outcomes, for example:

`ready -> sending -> sent`

`ready -> cancelled`

`ready -> failed` for a definitive provider rejection; allow a user-initiated retry only after displaying the reason and requiring the user to re-review the destination and body.

`sending -> unknown` for a timeout where the provider may have accepted the message. Do not blindly retry an unknown outcome. Reconcile by provider message ID/status or ask the user to resolve it.

When the destination-labeled Send button is clicked, store an immutable snapshot/hash of the body, recipient, subject, provider connection, and relevant policy/version data as the user's approval record, then create a `send_attempts` record with idempotency key, actor, attempt timestamp, provider request/message ID, safe response code, and outcome. Never put access tokens or full provider responses containing message content in audit logs.

## API surface (proposed)

Exact routes and schemas will be aligned with the existing API conventions during implementation.

| Method and route | Purpose |
|---|---|
| `GET /api/integrations` | List current user's provider connection status and safe metadata. |
| `POST /api/integrations/gmail/connect` | Start OAuth; issue one-use state and redirect to Google. PKCE remains a hardening item. |
| `GET /api/integrations/gmail/callback` | Validate OAuth state, exchange the authorization code, store encrypted credentials. |
| `POST /api/integrations/gmail/sync` | Start bounded incremental sync for the connected Gmail account. |
| `POST /api/webhooks/gmail/pubsub` | Receive Pub/Sub push notifications, validate the service identity, and run Gmail history sync. |
| `POST /api/integrations/whatsapp/connect` | Store/complete Meta business connection setup or begin supported embedded signup. |
| `GET|POST /api/webhooks/whatsapp` | Meta webhook verification and event delivery; unauthenticated by user token but protected by verify token/signature validation. |
| `POST /api/integrations/{id}/disconnect` | Revoke/clear credentials and disable the connection. |
| `POST /api/messages/{id}/send` or `POST /api/approvals/{id}/send` | Bind the exact reviewed content/destination to a human approval record and dispatch in response to the user's explicit Send click. Server validates the current payload; no prior background approval is accepted as send authorization. |
| `GET /api/inbox` | List normalized messages and their assignment/review status. |
| `POST /api/messages/{id}/assign` | Associate an inbound message with a client/project after user confirmation. |
| `GET /api/notifications?unread=true` | Load persisted in-app notifications and unread count. |
| `POST /api/notifications/{id}/read` | Mark a notification read for its owner. |
| `GET /api/events` | Proposed authenticated SSE stream for a future live-update implementation. |

All user routes require authenticated ownership checks. Webhook routes are the only exception and use provider verification, signature validation, strict payload parsing, replay/idempotency controls, and rate limits.

## Human-in-the-loop and policy restraints

- No provider send tool is exposed to the LLM or prompt context.
- No auto-reply, auto-follow-up, autonomous broadcast, or background send is in scope.
- Syncing and message analysis may run in the background only within configured, user-visible bounds.
- New inbound messages may generate alerts and analysis proposals, but must never trigger an automatic client-facing reply.
- Every send requires an explicit Send action by an authenticated user after the website displays the exact message, channel, recipient, and destination. This action records approval and dispatch authorization together.
- The backend, not browser state, is authoritative for approval status, policy verdict, destination, and provider dispatch.
- Exact approved content is immutable. Any change to text, recipient, subject, channel, or connection invalidates approval.
- Duplicate webhook events and repeated browser requests must not create duplicate messages. Use provider IDs and idempotency keys.
- A network timeout can leave delivery uncertain. Mark this clearly; do not auto-retry an ambiguous send.
- The system must not silently choose a recipient or project based only on AI matching.
- Respect opt-in, platform policy, message templates, rate limits, and user blocks/opt-outs. Do not build scraping or unofficial WhatsApp Web automation.
- The existing deterministic policy checks remain in force for all outbound messages. Provider capability does not bypass the policy engine.

## Security and privacy requirements

1. **Authentication first for multi-user use.** Replace or constrain development-mode auth before enabling real per-user accounts in a shared deployment. Add a user-facing sign-in and session model or a deliberate single-owner deployment boundary.
2. **Least privilege.** Request only the Gmail MCP/Gmail scopes needed to search/read and send/reply. Google classifies Gmail message-reading scopes as restricted; public use can require verification and a security assessment when restricted data is stored or transmitted. See Google's [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) and [restricted-scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification).
3. **OAuth protection.** Validate OAuth state, use PKCE where applicable, exact redirect URI allowlists, secure callback handling, and refresh-token rotation/revocation handling.
4. **Credential encryption.** Encrypt refresh and long-lived tokens at rest using envelope encryption backed by a managed key in deployment. Keep key material outside the database and source tree. Redact secrets from exceptions, logs, telemetry, and API responses.
5. **Webhook protection.** Require HTTPS, verify Meta signatures using the app secret, validate the challenge handshake, limit payload size, deduplicate event IDs, and return quickly before slower processing.
6. **Data minimization.** Fetch only the message history needed; do not sync entire mailboxes by default. Avoid persisting attachments until their use, access controls, malware handling, and retention are designed.
7. **Model boundary.** Mask personal data before model calls as the existing pipeline does. Do not send provider headers, access tokens, OAuth metadata, or unrelated mailbox content to an AI provider.
8. **Audit.** Record connect/disconnect, message assignment, review, approval, send initiation, and provider outcomes with actor and timestamp. Audit metadata must not include tokens or unnecessary message text.
9. **Retention and deletion.** Define what disconnect does to imported messages, what project deletion does to linked provider records, and how users can delete synced content. Honor provider deletion/revocation semantics.

## Constraints and known limitations

### Gmail

- Gmail MCP is a protocol endpoint and needs an MCP client plus OAuth setup; it is not simply a static API key. The backend must support the MCP transport/authentication documented by Google and handle tool errors and schema changes.
- The product must verify the exact available tools, scopes, supported pagination, and account types against Google's live documentation before implementation. Do not assume every MCP operation is available to every account or OAuth configuration.
- Message-reading access is highly sensitive and creates Google verification/security obligations for a public app. Development testing and production approval are separate milestones.
- Gmail MCP does not automatically imply inbox push notifications. Gmail API watch/Cloud Pub/Sub is separate setup; notification delivery can be delayed or dropped, so history sync and periodic reconciliation are required. Gmail watches need renewal.
- Sync must be bounded and incremental. A default full-mailbox import is out of scope.

### WhatsApp

- Requires a WhatsApp Business Account, eligible business phone number, Meta app, permissions, webhook configuration, and production access/review as applicable.
- Provides business-number conversations supported by the Business Platform, not a user's personal WhatsApp inbox. Do not promise historical personal chat import.
- A public webhook requires an HTTPS endpoint reachable by Meta. Local development needs a secure tunnel or deployed test endpoint.
- Inbound media retrieval, voice transcription, groups, phone-number coexistence details, campaigns, templates administration, and bulk messaging are out of the initial scope unless separately approved and designed.
- Outbound messaging rules, user opt-in, template status, and applicable service windows must be checked against current Meta rules. These may change over time.

### Existing application

- Current `dev` auth maps all local requests to one local user. It is acceptable for local development only; it cannot safely isolate multiple people's provider connections.
- Current inbox and connection controls are browser-side demo state; they do not represent backend security or provider permissions.
- The SQLite default is convenient for local development. A shared production deployment needs a production database, backups, secret management, HTTPS, and operational monitoring.
- Current approval workflow can be migrated, but existing `approved` records were intended for manual copy/send. They must not be treated as authorized provider sends automatically. New connected-send permission should apply only to an explicit send action after implementation.

## Delivery plan

### Phase 0: Foundation

- Decide the supported account model: single owner first or multi-user from launch.
- Add integration connection and send-attempt models/migrations, credential encryption interface, ownership checks, and provider adapter interfaces.
- Add backend feature flags/configuration for provider credentials and callback URLs. Keep all secrets server-side.
- Define retention, initial mailbox query/window, notification preview privacy, and whether the first Gmail sync is user-triggered or scheduled.

### Phase 1: Gmail read and review

- Implement OAuth connect/disconnect and safe connection status.
- Implement Gmail MCP client for thread/message actions and a bounded initial **Sync now** operation.
- Add Gmail API watch + Cloud Pub/Sub receiver, incremental history sync, watch renewal, and periodic reconciliation so new mail appears on the site without manual refresh. Watch/Pub/Sub and renewal are implemented; reconciliation remains.
- Normalize/deduplicate imported messages and expose them in a backend-backed Inbox.
- Add persistent unread notifications and authenticated SSE for live Inbox/badge/toast updates; restore unread state after reconnect. Persistent alerts are implemented; the current UI polls every 15 seconds.
- Let the user assign a message to a project and invoke the existing analysis/reply workflows.

### Phase 2: Gmail send with approval

- Implement provider send adapter and an explicit `/send` action for reviewed messages. Gmail reply send via MCP is implemented; general project-draft send integration remains.
- Add destination-labeled Send UI, immutable reviewed payload, idempotency, send attempt/status, and timeline events. The send click records approval and dispatch authorization together.
- Verify Gmail MCP send behavior, OAuth scopes, and error/timeout reconciliation.

### Phase 3: WhatsApp read and review

- Configure Meta app/webhook, verification challenge, signature validation, inbound persistence, deduplication, and status events.
- Link business number/connection and display inbound events in the same Inbox.
- Create in-app notifications from inbound webhook events and deliver them through the shared SSE channel.
- Add supported media metadata without downloading attachments by default.

### Phase 4: WhatsApp send and production readiness

- Implement send with recipient, opt-in, template/window, and connection checks.
- Add provider status tracking and ambiguous-send reconciliation.
- Complete auth hardening, Google verification, Meta app review/access requirements, retention/deletion controls, monitoring, and deployment configuration.

## Completion criteria

- A user can connect and disconnect their own Gmail and WhatsApp Business accounts without exposing credentials to the browser.
- Each inbound Gmail or WhatsApp message creates one persistent in-app notification; an open website updates without the user opening the provider app, and offline unread notifications appear on return. Gmail delivery is near-real-time best effort with recovery sync, not a hard latency guarantee.
- Inbound messages are deduplicated, attributed to a provider and connection, and can remain unassigned until a person confirms the project.
- AI-generated updates remain suggestions until a user applies them.
- A message cannot be sent without a user clicking Send after reviewing its exact version, channel, recipient, and destination.
- The send attempt records the reviewed payload hash and destination; changes require a new review and a new explicit Send action.
- Duplicate requests do not send duplicate messages; unknown provider outcomes are visible and never silently retried.
- Each message and send attempt can be traced in the project timeline without leaking secrets.
- Disconnect, retention, and deletion behavior is documented and works consistently.
- Local development works with provider test credentials, while production launch gates account for Google scope verification and Meta requirements.

## Local Gmail setup

1. In Google Cloud, enable Gmail API and Gmail MCP API. Configure OAuth consent and add the Google accounts that will test the app while it is in testing mode.
2. Create an OAuth **Web application** client. Enable the Gmail MCP client option, including Google's “Use this client for an AI-powered agent” setting, and register this exact redirect URI: `http://127.0.0.1:8000/api/integrations/gmail/callback`.
3. Copy `backend/.env.example` to `backend/.env`. Set `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, and `GMAIL_TOKEN_ENCRYPTION_KEY`. Generate the key using the command shown beside that setting in the example file. Keep the key stable: changing it makes stored credentials unreadable.
4. Start the backend and frontend. Open **Connections & security**, choose **Connect Gmail**, grant the requested access, then open **Inbox** and choose **Sync Gmail**. The first sync imports up to 25 recent inbox threads from the last 14 days. The current UI reads and stores message bodies in the local application database; account disconnect clears tokens but preserves already synced mail.
5. To receive automatic new-mail notifications, configure a Google Cloud Pub/Sub topic and push subscription targeting `https://<public-host>/api/webhooks/gmail/pubsub`. Grant Gmail permission to publish to the topic and configure authenticated push with an OIDC service account. Set `GMAIL_PUBSUB_TOPIC`, `GMAIL_PUBSUB_AUDIENCE` (the exact audience configured on the subscription), and `GMAIL_PUBSUB_SERVICE_ACCOUNT` (the OIDC token identity) in the backend environment. A local-only server is not reachable by Pub/Sub; use a secure HTTPS development endpoint. Restart the backend after changing environment values.

The Gmail MCP scopes include message read, compose, and modify access. Google may require OAuth verification for a public app using restricted Gmail data scopes. Review Google's [MCP setup guide](https://developers.google.com/workspace/gmail/api/guides/configure-mcp-server), [scope classifications](https://developers.google.com/workspace/gmail/api/auth/scopes), and [restricted-scope verification requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification) before production use.

## Initial implementation assumptions

- Start with one connected account per provider per BriefReady user; allow multiple accounts only if the UI and ownership model need them.
- Use Gmail MCP for Gmail actions and Gmail API watch/Cloud Pub/Sub for mailbox change signals, followed by history sync and periodic reconciliation.
- Website alerts are persistent; the site polls every 15 seconds and raises an in-app toast. SSE and native browser notifications are future improvements.
- WhatsApp inbound starts with text messages and status notifications; media content is deferred.
- Keep the existing human review and evidence-lock workflow. This plan adds transport and inbox capabilities; it does not let AI make confirmed brief changes or send messages by itself.
- Before coding the provider-specific pieces, validate Google's current Gmail MCP transport, OAuth scope, and tool contract, and Meta's current webhook and send requirements.
