// UI-only demo types (simulated inbox, client history, policy, connections).
// Real project/brief data lives in the backend; see types/api.ts.

export type Channel = 'gmail' | 'whatsapp';
export type ClientStatus = 'Active' | 'Delivered' | 'Lost';

/** Historic brief versions shown for demo clients (static sample data). */
export interface LegacyDecision {
  id: string;
  label: string;
  status: 'confirmed' | 'unclear' | 'missing';
  quote: string | null;
}

export interface BriefVersion {
  id: string;
  label: string;
  date: string;
  project: string;
  counts: { confirmed: number; unclear: number; missing: number };
  readiness: { ready_to_quote: boolean; ready_to_build: boolean };
  decisions: LegacyDecision[];
}

export interface Client {
  id: string;
  name: string;
  business: string;
  status: ClientStatus;
  lastContact: string;
  project: string;
  contactEmail: string;
  contactPhone?: string;
  notes: string;
  /** Backend project created from this client's message (set after analysis). */
  projectId?: number;
  versions: BriefVersion[];
}

export interface Message {
  id: string;
  threadId: string;
  sender: 'in' | 'out';
  time: string;
  dateKey: string;
  text: string;
  unread?: boolean;
}

export interface Thread {
  id: string;
  clientId: string;
  clientName: string;
  channel: Channel;
  unread: boolean;
  messages: Message[];
}

export interface Policy {
  version: number;
  actions: {
    read: boolean;
    draft: boolean;
    send: boolean;
  };
  require_approval: boolean;
  block: {
    price: boolean;
    discount: boolean;
    legal_promise: boolean;
    unconfirmed_deadline: boolean;
  };
  questions_only: boolean;
  max_questions: number;
  max_messages_per_client_per_day: number;
  quiet_hours: {
    start: string;
    end: string;
  };
  channels: {
    gmail: boolean;
    whatsapp: boolean;
  };
  mask: {
    email: boolean;
    phone: boolean;
    link: boolean;
    handle: boolean;
  };
  tone: string;
  language: string;
}

export interface PolicyHistoryEntry {
  version: number;
  date: string;
  author: string;
  summary: string;
  policy: Policy;
}

export interface Template {
  id: string;
  label: string;
  text: string;
}

export interface Connector {
  id: Channel;
  name: string;
  connected: boolean;
  account: string;
  tools: {
    read_messages: boolean;
    send_message: boolean;
  };
}

export interface AuditEntry {
  id: string;
  time: string;
  action: string;
  client: string;
  channel: Channel | 'System';
  result: 'Approved' | 'Blocked';
}
