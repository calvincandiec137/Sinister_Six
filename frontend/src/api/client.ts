// Real API client. All state-changing operations go through the backend; nothing is mocked.
import type {
  ApiErrorBody, Approval, Brief, ChannelId, Dashboard, DraftResponse, GmailConnectionStatus, GmailMessage, GmailSendResult, Health, InboxNotifications, LegacyPolicyHistoryInput, MissingItem,
  PolicyAgentDraftRequest, PolicyAgentDraftResponse, PolicyHistoryResponse, PolicyResponse, PolicyTestRequest,
  PolicyTestResult, PolicyV4, QuoteProposal, Registry, Status, TimelineEvent, Workspace,
  ProposalState, InvoiceDetails, InvoiceState,
} from '../types/api';

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';
const TOKEN_KEY = 'briefready:token';

export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;
  retryAfter?: number;

  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.status = status;
    this.code = body.code;
    this.details = body.details;
    this.retryAfter = body.retry_after_seconds;
  }
}

export function getToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) window.localStorage.setItem(TOKEN_KEY, token);
    else window.localStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage blocked: token lives for this page only
  }
}

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError(0, { code: 'NETWORK_ERROR', message: 'Cannot reach the BriefReady server. Check that the backend is running, then try again.' });
  }
  const text = await res.text();
  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    const err = (data as { error?: ApiErrorBody } | null)?.error;
    throw new ApiError(res.status, err ?? { code: 'HTTP_' + res.status, message: `Request failed (${res.status}).` });
  }
  return data as T;
}

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  if (err instanceof Error) return err.message;
  return 'Something went wrong.';
}

export interface DecisionUpdate {
  decision_id: string;
  status?: Status;
  value?: string;
  removed?: boolean;
}

export const api = {
  health: () => request<Health>('GET', '/api/health'),
  gmailStatus: () => request<GmailConnectionStatus>('GET', '/api/integrations/gmail/status'),
  gmailConnect: () => request<{ authorization_url: string }>('POST', '/api/integrations/gmail/connect'),
  gmailDisconnect: () => request<GmailConnectionStatus>('POST', '/api/integrations/gmail/disconnect'),
  gmailSync: () => request<{ threads_checked: number; messages_checked: number; filter_keywords?: string[]; filter_scope?: string; messages_added: number; messages_updated: number; last_sync_at: string }>('POST', '/api/integrations/gmail/sync'),
  gmailMessages: (limit = 50) => request<GmailMessage[]>('GET', `/api/integrations/gmail/messages?limit=${limit}`),
  gmailNotifications: (unread = true) => request<InboxNotifications>('GET', `/api/integrations/gmail/notifications?unread=${unread}`),
  markGmailNotificationRead: (id: number) => request<{ ok: boolean }>('POST', `/api/integrations/gmail/notifications/${id}/read`),
  gmailReply: (messageId: number, body: string, requestId: string) =>
    request<GmailSendResult>('POST', `/api/integrations/gmail/messages/${messageId}/reply`, { body, request_id: requestId }),
  gmailResolveSend: (sendId: number, choice: 'ALLOW_ONCE' | 'DENY_ONCE') =>
    request<GmailSendResult>('POST', `/api/integrations/gmail/sends/${sendId}/google-approval`, { choice }),
  sendApprovedGmail: (approvalId: number) =>
    request<GmailSendResult>('POST', `/api/approvals/${approvalId}/send-gmail`),
  registry: () => request<Registry>('GET', '/api/registry'),
  dashboard: () => request<Dashboard>('GET', '/api/dashboard'),
  project: (id: number) => request<Workspace>('GET', `/api/projects/${id}`),
  analyse: (body: {
    text?: string; project_id?: number; gmail_message_id?: number; client_name?: string; contact_email?: string | null; business?: string; project_name?: string;
    channel?: ChannelId; thread_subject?: string | null; mode?: 'auto' | 'rules_only';
  }) => request<Workspace>('POST', '/api/analyse', body),
  patchProject: (id: number, body: Record<string, unknown>) => request<Workspace>('PATCH', `/api/projects/${id}`, body),
  brief: (id: number) => request<Brief>('GET', `/api/projects/${id}/brief`),
  missing: (id: number) => request<MissingItem[]>('GET', `/api/projects/${id}/missing`),
  updateDecisions: (id: number, updates: DecisionUpdate[]) =>
    request<Workspace>('PATCH', `/api/projects/${id}/decisions`, { updates }),
  addRequirement: (id: number, body: { label: string; description?: string; priority: string; suggested_question?: string; blocking?: boolean }) =>
    request<Workspace>('POST', `/api/projects/${id}/requirements`, body),
  putQuestions: (id: number, questions: { id: number; text?: string; selected?: boolean }[]) =>
    request<Workspace>('PUT', `/api/projects/${id}/questions`, { questions }),
  addQuestion: (id: number, text: string) => request<Workspace>('POST', `/api/projects/${id}/questions`, { text }),
  regenerateQuestions: (id: number) => request<Workspace>('POST', `/api/projects/${id}/questions/regenerate`),
  clarify: (project_id: number, reply_text: string, mode: 'auto' | 'rules_only' = 'auto') =>
    request<{ message_id: number; mode: string; unanswered: string[]; verification: Record<string, unknown>; workspace: Workspace }>(
      'POST', '/api/clarify', { project_id, reply_text, mode }),
  applyProposals: (id: number, proposal_ids: number[]) =>
    request<Workspace>('POST', `/api/projects/${id}/proposals/apply`, { proposal_ids }),
  rejectProposal: (id: number, proposalId: number) =>
    request<Workspace>('POST', `/api/projects/${id}/proposals/${proposalId}/reject`),
  draft: (project_id: number, opts: { channel?: ChannelId; question_ids?: number[]; use_template?: boolean } = {}) =>
    request<DraftResponse>('POST', '/api/draft', { project_id, ...opts }),
  submitApproval: (id: number, body: { draft_id: number; tone: string; final_text: string; edited: boolean }) =>
    request<Approval>('POST', `/api/projects/${id}/approval`, body),
  approvals: (status?: string) => request<Approval[]>('GET', `/api/approvals${status ? `?status=${status}` : ''}`),
  decideApproval: (approvalId: number, action: 'approve' | 'reject' | 'mark_sent') =>
    request<Approval>('POST', `/api/approvals/${approvalId}`, { action }),
  scopeCheck: (project_id: number, text: string) =>
    request<{ message_id: number; semantic: { status: string; reason?: string | null }; finding_ids: number[]; workspace: Workspace }>(
      'POST', '/api/scope-check', { project_id, text }),
  findingAction: (id: number, findingId: number, body: { action: 'ask' | 'add' | 'ignore'; confirm?: boolean; decision_id?: string; value?: string }) =>
    request<Workspace>('POST', `/api/projects/${id}/findings/${findingId}/action`, body),
  addExclusion: (id: number, text: string, source: 'user' | 'suggested_default' = 'user') =>
    request<Workspace>('POST', `/api/projects/${id}/exclusions`, { text, source }),
  editExclusion: (id: number, exclusionId: number, text: string) =>
    request<Workspace>('PATCH', `/api/projects/${id}/exclusions/${exclusionId}`, { text }),
  deleteExclusion: (id: number, exclusionId: number) =>
    request<Workspace>('DELETE', `/api/projects/${id}/exclusions/${exclusionId}`),
  generateQuote: (
    id: number,
    body: { quoted_amount?: string; validity_days?: number; payment_terms?: string; notes?: string } = {}
  ) => request<QuoteProposal>('POST', `/api/projects/${id}/quote`, body),
  deleteProject: (id: number) =>
    request<{ deleted: boolean; project_id: number }>('DELETE', `/api/projects/${id}`),
  timeline: (id: number) => request<TimelineEvent[]>('GET', `/api/projects/${id}/timeline`),
  policy: () => request<PolicyResponse>('GET', '/api/policy'),
  savePolicy: (policy: PolicyV4) => request<PolicyResponse>('PUT', '/api/policy', { policy }),
  policyHistory: () => request<PolicyHistoryResponse>('GET', '/api/policy/history'),
  importPolicyHistory: (versions: LegacyPolicyHistoryInput[]) =>
    request<{ imported_versions: number[] }>('POST', '/api/policy/history/import', { versions }),
  restorePolicy: (version: number) =>
    request<PolicyResponse>('POST', '/api/policy/restore', { version }),
  testPolicy: (body: PolicyTestRequest) => request<PolicyTestResult>('POST', '/api/policy/test', body),
  agentDraft: (body: PolicyAgentDraftRequest) =>
    request<PolicyAgentDraftResponse>('POST', '/api/agent/draft', body),
  proposal: (id: number) => request<ProposalState>('GET', `/api/projects/${id}/proposal`),
  approveBrief: (id: number) => request<ProposalState>('POST', `/api/projects/${id}/brief/approve`),
  confirmProposalFeatures: (id: number, items: unknown[]) =>
    request<ProposalState>('PUT', `/api/projects/${id}/proposal/features`, { items }),
  generateProposal: (id: number, replaceCustomisations = false) =>
    request<ProposalState>('POST', `/api/projects/${id}/proposal/generate`, { replace_customisations: replaceCustomisations }),
  patchProposal: (id: number, body: Record<string, unknown>) =>
    request<ProposalState>('PATCH', `/api/projects/${id}/proposal`, body),
  addProposalTask: (id: number, body: { component: string; name: string; hours: string }) =>
    request<ProposalState>('POST', `/api/projects/${id}/proposal/tasks`, body),
  patchProposalTask: (id: number, taskId: number, body: Record<string, unknown>) =>
    request<ProposalState>('PATCH', `/api/projects/${id}/proposal/tasks/${taskId}`, body),
  deleteProposalTask: (id: number, taskId: number) =>
    request<ProposalState>('DELETE', `/api/projects/${id}/proposal/tasks/${taskId}`),
  addProposalComponent: (id: number, name: string) =>
    request<ProposalState>('POST', `/api/projects/${id}/proposal/components`, { name }),
  renameProposalComponent: (id: number, oldName: string, newName: string) =>
    request<ProposalState>('PATCH', `/api/projects/${id}/proposal/components`, { old: oldName, new: newName }),
  deleteProposalComponent: (id: number, name: string) =>
    request<ProposalState>('DELETE', `/api/projects/${id}/proposal/components?name=${encodeURIComponent(name)}`),
  proposalPdf: async (id: number, acknowledgeChanges = false): Promise<Blob> => {
    const headers: Record<string, string> = {};
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${BASE}/api/projects/${id}/proposal/pdf?acknowledge_changes=${acknowledgeChanges}`, { headers });
    if (!res.ok) {
      let body: ApiErrorBody = { code: `HTTP_${res.status}`, message: `Request failed (${res.status}).` };
      try { body = ((await res.json()) as { error?: ApiErrorBody }).error ?? body; } catch { /* non-JSON error */ }
      throw new ApiError(res.status, body);
    }
    return res.blob();
  },
  invoice: (id: number) => request<InvoiceState>('GET', `/api/projects/${id}/invoice`),
  createInvoice: (id: number, details: InvoiceDetails) => request<InvoiceState>('POST', `/api/projects/${id}/invoice`, details),
  patchInvoice: (id: number, details: InvoiceDetails) => request<InvoiceState>('PATCH', `/api/projects/${id}/invoice`, details),
  refreshInvoiceAmount: (id: number) => request<InvoiceState>('POST', `/api/projects/${id}/invoice/refresh-amount`, { confirm: true }),
  invoicePdf: async (id: number): Promise<Blob> => {
    const headers: Record<string, string> = {};
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${BASE}/api/projects/${id}/invoice/pdf`, { headers });
    if (!res.ok) {
      let body: ApiErrorBody = { code: `HTTP_${res.status}`, message: `Request failed (${res.status}).` };
      try { body = ((await res.json()) as { error?: ApiErrorBody }).error ?? body; } catch { /* non-JSON error */ }
      throw new ApiError(res.status, body);
    }
    return res.blob();
  },
};
