export type Status = 'confirmed' | 'unclear' | 'missing';

export interface Flag {
  kind: 'vague' | 'hedge' | 'conflict';
  text: string;
  start: number;
  end: number;
}

export interface Decision {
  id: string;
  label: string;
  status: Status;
  quote: string | null;
  start: number | null;
  end: number | null;
  reason: string;
  gate: 'quote' | 'build' | 'neither';
  gate_state: 'passing' | 'warning' | 'blocking';
  weight: number;
  flags: Flag[];
  origin: 'request' | 'reply' | 'edit';
  edited_value: string | null;
}

export interface Readiness {
  ready_to_quote: boolean;
  ready_to_build: boolean;
  blocking_quote_ids: string[];
  blocking_build_ids: string[];
  counts: {
    confirmed: number;
    unclear: number;
    missing: number;
  };
}

export interface Question {
  n: number;
  id: string;
  text: string;
  options: string[];
  closes: string[];
  score: number;
}

export interface Change {
  decision_id: string;
  before_status: Status;
  after_status: Status;
  before_quote: string | null;
  after_quote: string | null;
  reply_start: number;
  reply_end: number;
}

export interface ScopeItem {
  text: string;
  quote: string;
  start: number;
  end: number;
  reason: string;
}

export interface AnalyseResponse {
  mode: 'ai' | 'rules_only';
  decisions: Decision[];
  readiness: Readiness;
  questions: Question[];
  vague_terms: { text: string; start: number; end: number }[];
  verification: {
    quotes_proposed: number;
    quotes_verified: number;
    quotes_failed: number;
  };
  injection_suspected: boolean;
}

export interface ClarifyResponse {
  mode: 'ai' | 'rules_only';
  decisions: Decision[];
  changes: Change[];
  scope_drift: ScopeItem[];
  readiness: Readiness;
  questions: Question[];
  verification: AnalyseResponse['verification'];
  injection_suspected: boolean;
}

export interface ApiError {
  error: {
    code: 'EMPTY_INPUT' | 'INPUT_TOO_LONG' | 'NOT_A_REQUEST' | 'UNSUPPORTED_SAMPLE';
    message: string;
    retry_after_seconds?: number;
  };
}
