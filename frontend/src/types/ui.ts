import type { AnalyseResponse, ClarifyResponse, Decision, Readiness } from './api';

export type Channel = 'gmail' | 'whatsapp';
export type ClientStatus = 'Active' | 'Delivered' | 'Lost';
export type BriefStage = 'review' | 'waiting' | 'reply_received' | 'updated';

export interface BriefRecord {
  id: string;
  clientId: string;
  clientName: string;
  business: string;
  channel: Channel;
  rawText: string;
  maskedText: string;
  createdAt: string;
  statusLabel: string;
  analysis: AnalyseResponse;
  replyText?: string;
  clarify?: ClarifyResponse;
  stage: BriefStage;
  suggestedUpdates: Record<string, { quote: string; reason: string }>;
  addedScopeTexts: string[];
  ignoredScopeTexts: string[];
}

export interface BriefVersion {
  id: string;
  label: string;
  date: string;
  project: string;
  counts: { confirmed: number; unclear: number; missing: number };
  readiness: Readiness;
  decisions: Decision[];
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
  briefId?: string;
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
