// Types mirroring the backend API contract (backend/app/schemas/api.py). See docs/api-contract.md.

export type Status = 'confirmed' | 'unclear' | 'missing' | 'not_applicable';
export type Priority = 'critical' | 'important' | 'optional';
export type ChannelId = 'whatsapp' | 'gmail';

export interface Flag {
  kind: 'vague' | 'hedge' | 'conflict';
  text: string;
  start: number;
  end: number;
}

export interface Decision {
  decision_id: string;
  kind: 'canonical' | 'template' | 'custom';
  source: string;
  label: string;
  description: string;
  category: string;
  status: Status;
  current_value: string | null;
  user_value: string | null;
  quote: string | null;
  start: number | null;
  end: number | null;
  source_message_id: number | null;
  reason: string;
  flags: Flag[];
  origin: 'none' | 'request' | 'reply' | 'edit' | 'scope';
  edited: boolean;
  gate: 'quote' | 'build' | 'neither';
  gate_state: 'passing' | 'warning' | 'blocking';
  weight: number;
  priority: Priority;
  blocking: boolean;
  applicable: boolean;
  removed: boolean;
  suggested_question: string | null;
  version: number;
  updated_at: string | null;
  confirmed_at: string | null;
}

export interface Readiness {
  ready_to_quote: boolean;
  ready_to_build: boolean;
  blocking_quote_ids: string[];
  blocking_build_ids: string[];
  counts: { confirmed: number; unclear: number; missing: number; not_applicable: number };
}

export interface MissingItem {
  requirement_id: string;
  label: string;
  description: string;
  category: string;
  status: Status;
  priority: Priority;
  source: 'Canonical Decision' | 'Project Template' | 'User Added' | 'AI Suggested';
  applicable: boolean;
  blocking: boolean;
  suggested_question: string | null;
  evidence_quote: string | null;
}

export interface Question {
  id: number;
  n: number;
  text: string;
  original_text: string;
  closes: string[];
  options: string[];
  selected: boolean;
  edited: boolean;
  source: 'bank' | 'template' | 'scope' | 'custom';
  score: number;
  stale: boolean;
}

export interface QuestionRound {
  id: number;
  status: 'draft' | 'sent' | 'superseded';
  created_at: string;
  sent_at: string | null;
  questions: Question[];
}

export interface ProjectMessage {
  id: number;
  kind: 'request' | 'reply' | 'later' | 'outbound';
  masked_text: string;
  raw_text: string;
  mask_map: Record<string, string>;
  created_at: string;
}

export interface Proposal {
  id: number;
  message_id: number;
  decision_id: string;
  quote: string | null;
  start: number | null;
  end: number | null;
  proposed_status: 'confirmed' | 'unclear';
  reason: string;
  question_n: number | null;
  state: 'pending' | 'applied' | 'rejected' | 'unresolved';
  source: 'ai' | 'rule';
  created_at: string;
}

export interface Finding {
  id: number;
  message_id: number;
  kind: 'new' | 'changed' | 'contradiction' | 'excluded';
  decision_id: string | null;
  quote: string;
  start: number;
  end: number;
  brief_value: string | null;
  severity: 'high' | 'medium' | 'low';
  hedged: boolean;
  explanation: string;
  source: 'rule' | 'ai' | 'reply';
  status: 'open' | 'asked' | 'added' | 'ignored';
  exclusion_id: number | null;
  created_at: string;
  action_at: string | null;
  project_id?: number;
  project_name?: string;
}

export interface Exclusion {
  id: number;
  text: string;
  source: 'user' | 'suggested_default';
}

export interface PolicyVerdict {
  allowed: boolean;
  results: { rule: string; pass: boolean; reason: string }[];
  unchecked_lines?: string[];
}

export interface Approval {
  id: number;
  project_id: number;
  draft_id: number | null;
  channel: ChannelId;
  subject: string | null;
  tone: string;
  final_text: string;
  edited: boolean;
  policy: PolicyVerdict;
  status: 'pending' | 'approved' | 'rejected' | 'sent_manually' | 'sent';
  created_at: string;
  decided_at: string | null;
  project_name?: string | null;
  client_name?: string | null;
  recipient?: string | null;
}

export interface Workspace {
  project: {
    id: number;
    name: string;
    channel: ChannelId;
    thread_subject: string | null;
    signature: string | null;
    project_type: string | null;
    project_type_label: string | null;
    suggested_project_type: string | null;
    suggested_project_type_label: string | null;
    status_label: string;
    brief_version: number;
    created_at: string;
    updated_at: string;
  };
  client: { id: number; name: string; business: string; contact_email: string | null };
  analysis: {
    status: 'pending' | 'done' | 'failed';
    mode: 'ai' | 'rules_only' | null;
    error: string | null;
    injection_suspected: boolean;
    vague_terms: { text: string; start: number; end: number }[];
    verification: {
      quotes_proposed?: number; quotes_verified?: number; quotes_failed?: number; repaired?: boolean;
      project_type_source?: 'ai' | 'rule' | 'rule_fallback' | null; project_type_quote?: string | null;
    };
  };
  messages: ProjectMessage[];
  decisions: Decision[];
  readiness: Readiness;
  missing: MissingItem[];
  question_round: QuestionRound | null;
  proposals: Proposal[];
  findings: Finding[];
  exclusions: Exclusion[];
  approvals: Approval[];
}

export interface DraftVariant {
  tone: 'short' | 'friendly' | 'formal' | 'plain';
  source: 'ai' | 'template';
  subject: string | null;
  greeting: string;
  intro: string;
  closing: string;
  body: string;
  verdict: PolicyVerdict;
}

export interface DraftResponse {
  draft_id: number;
  mode: 'ai' | 'template';
  channel: ChannelId;
  subject: string | null;
  variants: DraftVariant[];
  dropped: { tone: string; errors: string[] }[];
  ai_error: string | null;
  fallback_copy_status: string;
  questions: { id: number; text: string }[];
  placeholders: Record<string, string>;
}

export interface Brief {
  summary: string;
  project_type: string | null;
  version: number;
  confirmed: BriefRow[];
  deliverables: BriefRow[];
  constraints: BriefRow[];
  responsibilities: BriefRow[];
  missing: { decision_id: string; label: string; status: Status; priority: Priority }[];
  exclusions: Exclusion[];
  definition_of_done: string;
  markdown: string;
}

export interface ProposalSource {
  decision_id: string;
  label: string | null;
  quote: string | null;
}

export interface ProposalSuggestion {
  key: string;
  name: string;
  quantity: number | null;
  complexity: 'low' | 'medium' | 'high';
  supporting: boolean;
  repeatable: boolean;
  unit: string;
  source: ProposalSource | null;
  tasks: string[];
}

export interface ProposalFeature {
  key: string | null;
  name: string;
  quantity: number | null;
  complexity: 'low' | 'medium' | 'high';
  source: ProposalSource | null;
  custom_hours?: string | null;
  supporting?: boolean;
  repeatable?: boolean;
  unit?: string;
  tasks?: string[];
}

export interface ProposalTask {
  id: number;
  key: string;
  name: string;
  component: string;
  source_kind: 'requirement' | 'supporting' | 'manual';
  source_text: string;
  source: ProposalSource | null;
  base_hours: string;
  complexity: string;
  quantity: number;
  hours: string;
  cost: string | null;
  is_manually_edited: boolean;
}

export interface ProposalComponent {
  name: string;
  hours: string;
  cost: string | null;
  custom: boolean;
  tasks: ProposalTask[];
}

export interface ProposalBreakdown {
  generated: boolean;
  revision: number;
  generated_at: string | null;
  brief_version: number | null;
  fingerprint: string | null;
  components: ProposalComponent[];
  total_hours: string;
  total: string | null;
  has_customisations: boolean;
}

export interface ProposalState {
  brief: {
    version: number;
    fingerprint: string;
    ready_to_quote: boolean;
    blockers: string[];
    approval: { status: 'none' | 'approved' | 'stale'; approved_at: string | null; brief_version: number | null; changes: string[] };
    can_approve: boolean;
    confirmed_scope: { decision_id: string; label: string; value: string | null; quote: string | null }[];
    constraints: { decision_id: string; label: string; status: Status; value: string | null }[];
    exclusions: Exclusion[];
  };
  blocked_reasons: string[];
  suggestions: ProposalSuggestion[];
  open_questions: { decision_id: string; label: string; status: Status; question: string }[];
  features: { status: 'none' | 'confirmed' | 'stale'; items: ProposalFeature[]; confirmed_at: string | null };
  settings: { hourly_rate: string | null; hours_per_day: string; workdays: number[]; start_date: string | null; deadline_date: string | null };
  deadline_suggestion: { date: string | null; text: string | null };
  proposal: ProposalBreakdown | null;
  deadline: { status: string; fits: boolean | null; message: string; available_days?: number; required_days?: string; short_by_hours?: string };
  brief_changed: boolean;
  changes: string[];
}

export interface InvoiceDetails {
  invoice_number: string;
  invoice_date: string;
  due_date: string;
  payment_terms: string;
  currency: string;
  client_address: string;
  client_email: string;
  client_phone: string;
  client_gstin: string;
  title: string;
  description: string;
  deliverables: string;
  notes: string;
  account_holder: string;
  bank_name: string;
  account_number: string;
  ifsc_code: string;
  branch_name: string;
  upi_id: string;
  payment_instructions: string;
}

export interface InvoiceRecord {
  id: number;
  project_id: number;
  proposal_id: number;
  invoice_number: string;
  amount: string;
  proposal_revision: number;
  currency: string;
  details: Omit<InvoiceDetails, 'invoice_number' | 'currency'> & { client_name: string; project_name: string };
  created_at: string;
  updated_at: string;
}

export interface InvoiceState {
  invoice: InvoiceRecord | null;
  freelancer: { name: string; business_name: string; email: string; phone: string; address: string; gstin: string };
  client_name: string;
  project_name: string;
  proposal_available: boolean;
  current_proposal_amount: string | null;
  current_proposal_revision: number | null;
  amount_changed: boolean;
  can_create: boolean;
  unavailable_reason: string | null;
}

export interface BriefRow {
  decision_id: string;
  label: string;
  value: string;
  status: Status;
  quote: string | null;
  edited: boolean;
}

export interface TimelineEvent {
  id: number;
  type: string;
  actor: 'user' | 'ai' | 'system';
  summary: string;
  data: Record<string, unknown>;
  created_at: string;
}

export interface QuoteProposal {
  project_id: number;
  project_name: string;
  client_name: string;
  business: string;
  brief_version: number;
  ready_to_quote: boolean;
  generated_at: string;
  valid_until: string;
  quoted_amount: string;
  timeline_target: string;
  payment_terms: string;
  deliverables: BriefRow[];
  constraints: BriefRow[];
  responsibilities: BriefRow[];
  exclusions: Exclusion[];
  open_items: { decision_id: string; label: string; status: Status; priority: Priority }[];
  definition_of_done: string;
  markdown: string;
  html: string;
}

export interface DashboardProject {
  id: number;
  name: string;
  client_name: string;
  business: string;
  channel: ChannelId;
  status_label: string;
  analysis_mode: 'ai' | 'rules_only' | null;
  counts: Readiness['counts'];
  ready_to_quote: boolean;
  ready_to_build: boolean;
  missing_critical: number;
  pending_proposals: number;
  pending_approvals: number;
  open_findings: number;
  updated_at: string;
}

export interface Dashboard {
  totals: { projects: number; pending_clarifications: number; missing_critical: number; pending_approvals: number; open_findings: number };
  projects: DashboardProject[];
  recent_findings: Finding[];
  approvals: Approval[];
}

export interface Registry {
  decisions: { id: string; label: string; description: string; gate: string; weight: number }[];
  project_types: { id: string; label: string; items: string[] }[];
  suggested_exclusions: string[];
  suggested_exclusions_status: string;
}

export interface Health {
  ok: boolean;
  database: string;
  ai: {
    mode: 'ai' | 'rules_only';
    provider: string | null;
    model: string | null;
    output_mode?: string | null;
    reason: string | null;
    last_error?: string | null;
  };
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
  retry_after_seconds?: number;
}

export interface GmailConnectionStatus {
  configured: boolean;
  connected: boolean;
  status: 'connected' | 'needs_reauth' | 'disconnected';
  account_email: string | null;
  last_sync_at: string | null;
  mcp_endpoint: string;
  push_notifications_enabled: boolean;
}

export interface GmailMessage {
  id: number;
  project_id: number | null;
  provider_message_id: string;
  thread_id: string;
  direction: 'inbound' | 'outbound';
  sender: string;
  recipients: string[];
  subject: string;
  snippet: string;
  body_text: string;
  received_at: string | null;
  is_unread: boolean;
  labels: string[];
  gmail_url: string | null;
}

export interface InboxNotifications {
  unread_count: number;
  items: { id: number; gmail_message_id: number; title: string; preview: string; created_at: string; read: boolean }[];
}

export interface GmailSendResult {
  id: number;
  status: 'awaiting_google_approval' | 'sending' | 'sent' | 'failed' | 'unknown';
  recipient: string;
  subject: string;
  body: string;
  provider_message_id: string | null;
  provider_thread_id: string | null;
  error_code?: string | null;
  requires_google_approval: boolean;
  google_approval?: { message: string; question: string; options: { value: 'ALLOW_ONCE' | 'DENY_ONCE'; label: string }[] };
}

export type PolicyAutonomy = 'suggest_only' | 'send_after_approval' | 'auto_send_safe';
export type PolicyRuleMode = 'block' | 'send_to_me';
export type PolicyNonQuestionMode = PolicyRuleMode | 'allow';
export type PolicyQuestionMode = 'always' | 'if_missing' | 'never';
export type PolicyQuestionField =
  | 'pages_scope'
  | 'features'
  | 'content'
  | 'deadline'
  | 'definition_of_done'
  | 'domain_hosting'
  | 'integrations'
  | 'references'
  | 'budget';

export interface PolicyV4 {
  version: number;
  autonomy: PolicyAutonomy;
  rules: {
    money: PolicyRuleMode;
    commitments: PolicyRuleMode;
    non_question: PolicyNonQuestionMode;
  };
  question_bank: Record<PolicyQuestionField, PolicyQuestionMode>;
  limits: {
    questions_per_message: number;
    followups_before_handback: number;
    quiet_hours: { start: string; end: string; timezone: string };
  };
  channels: { gmail: boolean; whatsapp: boolean };
  templates: { t_follow: string; t_thanks: string };
}

export interface PolicyResponse {
  policy: PolicyV4;
  legacy_daily_cap: number;
}

export interface PolicyHistoryVersion {
  version: number;
  summary: string;
  created_at: string;
  policy: Record<string, unknown>;
  legacy_daily_cap: number;
}

export interface PolicyHistoryResponse {
  versions: PolicyHistoryVersion[];
}

export interface LegacyPolicyHistoryInput {
  version: number;
  summary: string;
  policy: Record<string, unknown>;
}

export interface PolicyTestRequest {
  channel: ChannelId;
  message: string;
  policy?: PolicyV4;
  thread?: { from: 'client' | 'freelancer'; text: string }[];
}

export interface PolicyTestResult {
  verdict: 'pass' | 'blocked' | 'needs_approval';
  rule: string | null;
  reason: string;
  suggested_rewrite: string | null;
}

export interface PolicyAgentDraftRequest {
  channel: ChannelId;
  client: { id: string; timezone?: string; technical?: boolean };
  thread: { from: 'client' | 'freelancer'; text: string }[];
  messages_sent_today?: number;
  followups_sent?: number;
  last_client_reply_at?: string | null;
  last_outbound_at?: string | null;
  now?: string | null;
}

export interface PolicyAgentDraftResponse {
  brief: Record<PolicyQuestionField, string | null>;
  completeness: { filled: number; total: number };
  draft: string;
  questions_asked: PolicyQuestionField[];
  status:
    | 'awaiting_approval'
    | 'sent'
    | 'held_quiet_hours'
    | 'held_rate_limit'
    | 'handed_back'
    | 'complete'
    | 'needs_approval';
  send_after: string | null;
}
