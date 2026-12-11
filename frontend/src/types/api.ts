export type Status = 'missing' | 'unclear' | 'confirmed' | 'not_applicable';
export type Channel = 'whatsapp' | 'gmail';

export interface Flag {
  kind: string;
  text: string;
  start: number;
  end: number;
}

export interface DecisionOut {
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
  origin: string;
  edited: boolean;
  gate: string;
  gate_state: string;
  weight: number;
  priority: string;
  blocking: boolean;
  applicable: boolean;
  removed: boolean;
  suggested_question: string | null;
  version: number;
  updated_at: string | null;
  confirmed_at: string | null;
}

export interface ReadinessOut {
  ready_to_quote: boolean;
  ready_to_build: boolean;
  blocking_quote_ids: string[];
  blocking_build_ids: string[];
  counts: Record<string, number>;
}

export interface MissingItemOut {
  requirement_id: string;
  label: string;
  description: string;
  category: string;
  status: Status;
  priority: 'critical' | 'important' | 'optional';
  source: string;
  applicable: boolean;
  blocking: boolean;
  suggested_question: string | null;
  evidence_quote: string | null;
}

export interface QuestionOut {
  id: number;
  n: number;
  text: string;
  original_text: string;
  closes: string[];
  options: string[];
  selected: boolean;
  edited: boolean;
  source: string;
  score: number;
  stale: boolean;
}

export interface RoundOut {
  id: number;
  status: string;
  created_at: string;
  sent_at: string | null;
  questions: QuestionOut[];
}

export interface MessageOut {
  id: number;
  kind: string;
  masked_text: string;
  raw_text: string;
  mask_map: Record<string, string>;
  created_at: string;
}

export interface ProposalOut {
  id: number;
  message_id: number;
  decision_id: string;
  quote: string | null;
  start: number | null;
  end: number | null;
  proposed_status: string;
  reason: string;
  question_n: number | null;
  state: string;
  source: string;
  created_at: string;
}

export interface FindingOut {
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
  source: string;
  status: string;
  exclusion_id: number | null;
  created_at: string;
  action_at: string | null;
}

export interface ExclusionOut {
  id: number;
  text: string;
  source: string;
}

export interface ApprovalOut {
  id: intOrNumber;
  project_id: number;
  draft_id: number | null;
  channel: string;
  subject: string | null;
  tone: string;
  final_text: string;
  edited: boolean;
  policy: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'sent_manually';
  created_at: string;
  decided_at: string | null;
  project_name?: string | null;
  client_name?: string | null;
}

type intOrNumber = number;

export interface ProjectInfo {
  id: number;
  name: string;
  channel: Channel;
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
}

export interface AnalysisInfo {
  status: string;
  mode: string | null;
  error: string | null;
  injection_suspected: boolean;
  vague_terms: Array<Record<string, unknown>>;
  verification: Record<string, unknown>;
}

export interface Workspace {
  project: ProjectInfo;
  client: { id?: number; name: string; business: string; [k: string]: unknown };
  analysis: AnalysisInfo;
  messages: MessageOut[];
  decisions: DecisionOut[];
  readiness: ReadinessOut;
  missing: MissingItemOut[];
  question_round: RoundOut | null;
  proposals: ProposalOut[];
  findings: FindingOut[];
  exclusions: ExclusionOut[];
  approvals: ApprovalOut[];
}

export interface DraftVariant {
  tone: string;
  source: 'ai' | 'template';
  subject: string | null;
  greeting: string;
  intro: string;
  closing: string;
  body: string;
  verdict: { allowed?: boolean; violations?: Array<{ rule: string; label?: string; detail?: string }>; [k: string]: unknown };
}

export interface DraftResponse {
  draft_id: number;
  mode: 'ai' | 'template';
  channel: Channel;
  subject: string | null;
  variants: DraftVariant[];
  dropped: Array<Record<string, unknown>>;
  ai_error: string | null;
  fallback_copy_status: string;
  questions: Array<Record<string, unknown>>;
  placeholders: Record<string, string>;
}

export interface ClarifyResponse {
  message_id: number;
  mode: string;
  verification: Record<string, unknown>;
  unanswered: string[];
  workspace: Workspace;
}

export interface ScopeCheckResponse {
  message_id: number;
  semantic: Record<string, unknown>;
  finding_ids: number[];
  workspace: Workspace;
}

export interface BriefOut {
  summary: string;
  project_type: string | null;
  version: number;
  confirmed: Array<Record<string, unknown>>;
  deliverables: Array<Record<string, unknown>>;
  constraints: Array<Record<string, unknown>>;
  responsibilities: Array<Record<string, unknown>>;
  missing: Array<Record<string, unknown>>;
  exclusions: ExclusionOut[];
  definition_of_done: string;
  markdown: string;
}

export interface TimelineEvent {
  id: number;
  type: string;
  actor: 'user' | 'ai' | 'system';
  summary: string;
  data: Record<string, unknown>;
  created_at: string;
}

export interface RegistryResponse {
  decisions: Array<{ id: string; label: string; description: string; gate: string; weight: number }>;
  project_types: Array<{ id: string; label: string; items: string[] }>;
  suggested_exclusions: string[];
}
