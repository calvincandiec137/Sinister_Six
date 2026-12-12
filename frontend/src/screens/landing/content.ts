// Landing-page copy: concise, glanceable flow of events, architecture, and Round 3 roadmap.

export interface FlowStep {
  title: string;
  body: string;
  tag: string;
  gate?: boolean;
}

export const FLOW: FlowStep[] = [
  {
    title: 'Paste message',
    body: 'Drop any WhatsApp or email text as-is.',
    tag: 'Input',
  },
  {
    title: 'Mask PII',
    body: 'Names, phones & emails stripped before AI.',
    tag: 'Privacy Shield',
  },
  {
    title: 'Lock evidence',
    body: 'AI extracts facts; code verifies exact quotes.',
    tag: 'Evidence Lock',
  },
  {
    title: 'Approve & ask',
    body: 'Pick from 12 decisions and send up to 5 questions.',
    tag: 'Human Gate',
    gate: true,
  },
  {
    title: 'Guard scope',
    body: 'Match replies and flag out-of-scope asks.',
    tag: 'Scope Guard',
  },
];

export const ARCH = [
  { layer: 'Browser', title: 'React app', items: ['React 18 · Vite · TypeScript', 'Review, questions, replies, scope', 'Never holds API keys'] },
  { layer: 'Server', title: 'FastAPI', items: ['Strict Pydantic v2 schemas', 'Rate limits · token auth mode', 'Privacy Shield before AI'] },
  { layer: 'Engine', title: 'Agents + rules', items: ['4 agents, strict JSON output', 'Evidence Lock · readiness', 'Rules-only fallback, no key needed'] },
  { layer: 'Data & AI', title: 'Storage · Groq', items: ['SQLAlchemy 2 · Alembic', 'SQLite locally, Postgres in prod', 'Groq openai/gpt-oss-120b'] },
];

export const ROUND3 = [
  {
    title: 'Live inbox connections',
    today: 'Gmail connection, inbox sync and reviewed replies are being implemented. WhatsApp is still simulated.',
    next: 'Add reliable push reconciliation, live site-wide alerts and WhatsApp Business messaging.',
    impact: 'Gmail replies require reviewing the exact destination and clicking Send.',
  },
  {
    title: 'Quote & proposal builder',
    today: 'A ready brief stops at “Ready to quote”; pricing happens elsewhere.',
    next: 'Export confirmed decisions and exclusions into a priced PDF tied to brief version.',
    impact: 'Quote and scope share the exact same evidence trail.',
  },
  {
    title: 'Multilingual & trade templates',
    today: 'Rules fallback is English-only with a starter checklist set.',
    next: 'Support Hindi, Marathi & Hinglish with owner-reviewed checklists per trade.',
    impact: 'Matches how clients write and asks trade-accurate questions.',
  },
];
