// Landing-page copy. Edit here to change the flow, architecture or Round 3 cards.

export interface FlowStep { title: string; body: string; tag?: string; gate?: boolean }

export const FLOW: FlowStep[] = [
  { title: 'Paste the message', body: 'The client’s WhatsApp or email text, exactly as sent. No forms for the client to fill in.' },
  { title: 'Privacy Shield', body: 'Emails, phone numbers and the client’s name are masked on the server before any AI call.', tag: 'Deterministic' },
  { title: 'Extractor agent', body: 'Proposes a value for each decision, with the exact words that support it.', tag: 'Groq · gpt-oss-120b, or rules' },
  { title: 'Evidence Lock', body: 'Code checks every quote appears word for word. No quote, no confirmation. Vague words become “unclear”.', tag: 'Deterministic' },
  { title: 'Missing-information engine', body: 'Twelve canonical decisions plus a checklist for the project type decide “ready to quote” and “ready to build”.', tag: 'Deterministic' },
  { title: 'Review the brief', body: 'Confirm, edit or mark decisions not applicable. Every change is logged.', gate: true },
  { title: 'Drafter agent', body: 'Writes up to five clear questions in your tone, then a policy check runs on the draft.', tag: 'Groq · gpt-oss-120b, or template' },
  { title: 'Approve and send yourself', body: 'Copy the approved message into WhatsApp or Gmail. BriefReady never auto-sends.', gate: true },
  { title: 'Reply Matcher agent', body: 'Maps the client’s reply to decisions as proposed updates, each with its quote.', tag: 'Groq, or rules' },
  { title: 'Apply the updates', body: 'Accept or reject each proposed change. Readiness updates instantly.', gate: true },
  { title: 'Scope Guard agent', body: 'Later messages are checked against the agreed brief. New requests are flagged before they become free work.', tag: 'Groq, or rules' },
];

export const ARCH = [
  { layer: 'Browser', title: 'React app', items: ['React 18 · Vite · TypeScript', 'Review, questions, replies, scope', 'Never holds API keys'] },
  { layer: 'Server', title: 'FastAPI', items: ['Strict Pydantic v2 schemas', 'Rate limits · token auth mode', 'Privacy Shield before AI'] },
  { layer: 'Engine', title: 'Agents + rules', items: ['4 agents, strict JSON output', 'Evidence Lock · readiness', 'Rules-only fallback, no key needed'] },
  { layer: 'Data and AI', title: 'Storage · Groq', items: ['SQLAlchemy 2 · Alembic', 'SQLite locally, Postgres in production', 'Groq openai/gpt-oss-120b'] },
];

export const ROUND3 = [
  {
    title: 'Live inbox connections',
    today: 'The Inbox and the Gmail and WhatsApp connections are simulated; messages are pasted in.',
    next: 'Read Gmail and WhatsApp Business threads directly, so each brief starts from the real conversation and follows it as replies arrive.',
    impact: 'No copy and paste. Sending stays a separate, explicit action that you take.',
  },
  {
    title: 'Quote and proposal builder',
    today: 'A ready brief stops at “Ready to quote”, and the quote itself is written elsewhere.',
    next: 'Turn the confirmed decisions and the “Not included” list into a priced proposal, exported as a PDF and tied to the brief version it was built from.',
    impact: 'The quote and the scope come from the same evidence, so disputes have an answer.',
  },
  {
    title: 'Multilingual and industry templates',
    today: 'Rules-only extraction is English-only, and checklists are a provisional starter set.',
    next: 'Understand Hindi, Marathi and Hinglish messages, with owner-reviewed checklists for salons, gyms, restaurants and online stores.',
    impact: 'Works with how clients in India actually write, and asks the right questions for each trade.',
  },
];
