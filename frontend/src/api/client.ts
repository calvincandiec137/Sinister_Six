import type {
  ApprovalOut,
  BriefOut,
  Channel,
  ClarifyResponse,
  DraftResponse,
  RegistryResponse,
  ScopeCheckResponse,
  TimelineEvent,
  Workspace,
} from '../types/api';

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) || '/api';

export class ClientRequestError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    const token = (() => {
      try {
        return localStorage.getItem('briefready:token');
      } catch {
        return null;
      }
    })();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init?.headers as Record<string, string> | undefined),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    res = await fetch(`${BASE}${path}`, { ...init, headers });
  } catch {
    throw new ClientRequestError(
      'NETWORK',
      'We could not reach BriefReady. Check your connection and try again.'
    );
  }

  if (!res.ok) {
    let code = 'ERROR';
    let msg = 'We could not analyse this message. Try again.';
    try {
      const body = await res.json();
      if (body?.error?.code) code = body.error.code;
      if (body?.error?.message) msg = body.error.message;
    } catch {
      // ignore parse failure
    }
    throw new ClientRequestError(code, msg);
  }

  return res.json() as Promise<T>;
}

export function analyseText(params: {
  text: string;
  client_name?: string;
  business?: string;
  channel?: Channel;
}): Promise<Workspace> {
  return request<Workspace>('/analyse', {
    method: 'POST',
    body: JSON.stringify({
      text: params.text,
      client_name: params.client_name || 'Client',
      business: params.business || '',
      channel: params.channel || 'whatsapp',
    }),
  });
}

export function getProject(projectId: number): Promise<Workspace> {
  return request<Workspace>(`/projects/${projectId}`);
}

export function patchProject(
  projectId: number,
  patch: { name?: string; project_type?: string; clear_project_type?: boolean; channel?: Channel }
): Promise<Workspace> {
  return request<Workspace>(`/projects/${projectId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function patchDecisions(
  projectId: number,
  updates: Array<{ decision_id: string; status?: string; value?: string }>
): Promise<Workspace> {
  return request<Workspace>(`/projects/${projectId}/decisions`, {
    method: 'PATCH',
    body: JSON.stringify({ updates }),
  });
}

export function addQuestion(projectId: number, text: string): Promise<Workspace> {
  return request<Workspace>(`/projects/${projectId}/questions`, {
    method: 'POST',
    body: JSON.stringify({ text }),
  });
}

export function putQuestions(
  projectId: number,
  questions: Array<{ id: number; text?: string; selected?: boolean }>
): Promise<Workspace> {
  return request<Workspace>(`/projects/${projectId}/questions`, {
    method: 'PUT',
    body: JSON.stringify({ questions }),
  });
}

export function createDraft(params: {
  project_id: number;
  channel?: Channel;
  question_ids?: number[];
  use_template?: boolean;
}): Promise<DraftResponse> {
  return request<DraftResponse>('/draft', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

export function submitApproval(
  projectId: number,
  payload: { draft_id: number; tone: string; final_text: string; edited?: boolean }
): Promise<ApprovalOut> {
  return request<ApprovalOut>(`/projects/${projectId}/approval`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function decideApproval(
  approvalId: number,
  action: 'approve' | 'reject' | 'mark_sent'
): Promise<ApprovalOut> {
  return request<ApprovalOut>(`/approvals/${approvalId}`, {
    method: 'POST',
    body: JSON.stringify({ action }),
  });
}

export function clarifyReply(projectId: number, reply_text: string): Promise<ClarifyResponse> {
  return request<ClarifyResponse>('/clarify', {
    method: 'POST',
    body: JSON.stringify({ project_id: projectId, reply_text }),
  });
}

export function applyProposals(projectId: number, proposal_ids: number[]): Promise<Workspace> {
  return request<Workspace>(`/projects/${projectId}/proposals/apply`, {
    method: 'POST',
    body: JSON.stringify({ proposal_ids }),
  });
}

export function checkScope(projectId: number, text: string): Promise<ScopeCheckResponse> {
  return request<ScopeCheckResponse>('/scope-check', {
    method: 'POST',
    body: JSON.stringify({ project_id: projectId, text }),
  });
}

export function getBrief(projectId: number): Promise<BriefOut> {
  return request<BriefOut>(`/projects/${projectId}/brief`);
}

export function getTimeline(projectId: number): Promise<TimelineEvent[]> {
  return request<TimelineEvent[]>(`/projects/${projectId}/timeline`);
}

export function getRegistry(): Promise<RegistryResponse> {
  return request<RegistryResponse>('/registry');
}
