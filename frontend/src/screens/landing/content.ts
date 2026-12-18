// Landing-page copy: concise flow of events, architecture, and unique wow factors.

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

export interface WowFeature {
  title: string;
  others: string;
  ours: string;
  impact: string;
}

export const WOW_FEATURES: WowFeature[] = [
  {
    title: 'Catches scope creep early',
    others: 'Treat follow-up chats like ordinary notes until work is already done for free.',
    ours: 'Checks every later message against your locked brief and “Not included” list, flagging new asks instantly.',
    impact: 'Stop free extra work before it starts.',
  },
  {
    title: 'Brief to Proposal & Invoice',
    others: 'Stop at a messy summary—leaving pricing and billing in separate spreadsheets.',
    ours: 'Turns confirmed scope into task-level hour estimates, a PDF proposal, and a snapshot-locked PDF invoice.',
    impact: 'One verified trail from first message to final bill.',
  },
  {
    title: 'Live Gmail + Rules backup',
    others: 'Force manual copy-paste or break completely if the AI API goes down.',
    ours: 'Syncs client threads straight from Gmail and falls back to offline deterministic rules when AI is unavailable.',
    impact: 'Works reliably every day, with or without an AI key.',
  },
  {
    title: 'No AI guessing',
    others: 'Guess what the client meant and fill gaps silently.',
    ours: 'A detail is only Confirmed if the client’s exact words appear in the chat. Vague words like “modern” stay Unclear.',
    impact: 'Zero hallucinated scope before you quote.',
  },
  {
    title: 'Privacy Shield built in',
    others: 'Send client names, emails, and phone numbers straight to third-party AI.',
    ours: 'Automatically hides personal details on your server before the AI sees a single word.',
    impact: 'Client data stays safe while AI still reads the context.',
  },
  {
    title: 'Zero auto-send & safety rules',
    others: 'Draft and send messages freely—risking accidental price or deadline promises.',
    ours: 'Policy guardrails block price/commitment slips, and nothing ever sends without your final click.',
    impact: 'AI writes the draft; you keep 100% control.',
  },
];
