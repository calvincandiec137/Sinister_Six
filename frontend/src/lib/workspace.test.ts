import { describe, expect, it } from 'vitest';
import type { Approval, Decision, Workspace } from '../types/api';
import { canonicalProgress, checklistProgress } from './readiness';
import { nextAction } from '../screens/project/nextAction';
import { resolveTab } from '../screens/project/context';
import { approvalStage } from '../components/Tracks';

function dec(id: string, status: Decision['status'], kind: Decision['kind'] = 'canonical', removed = false): Decision {
  return {
    decision_id: id, kind, source: '', label: id, description: '', category: '', status, current_value: null, user_value: null,
    quote: null, start: null, end: null, source_message_id: null, reason: '', flags: [], origin: 'none', edited: false,
    gate: 'quote', gate_state: 'blocking', weight: 1, priority: 'important', blocking: false, applicable: status !== 'not_applicable',
    removed, suggested_question: null, version: 1, updated_at: null, confirmed_at: null,
  };
}

function ws(over: Partial<Workspace> = {}): Workspace {
  return {
    project: {} as Workspace['project'],
    client: { id: 1, name: 'Priya', business: 'salon', contact_email: null },
    analysis: { status: 'done', mode: 'ai', error: null, injection_suspected: false, vague_terms: [], verification: {} },
    messages: [], decisions: [],
    readiness: { ready_to_quote: false, ready_to_build: false, blocking_quote_ids: [], blocking_build_ids: [], counts: { confirmed: 0, unclear: 0, missing: 0, not_applicable: 0 } },
    missing: [], question_round: null, proposals: [], findings: [], exclusions: [], approvals: [],
    ...over,
  };
}

describe('readiness denominators', () => {
  const ds = [
    dec('pages', 'confirmed'), dec('budget', 'unclear'), dec('domain', 'not_applicable'), dec('hosting', 'missing'),
    dec('booking_flow', 'missing', 'template'), dec('custom_x', 'confirmed', 'custom'), dec('old', 'missing', 'template', true),
  ];
  it('canonical progress counts only canonical decisions and excludes N/A from applicable', () => {
    expect(canonicalProgress(ds)).toEqual({ confirmed: 1, unclear: 1, missing: 1, notApplicable: 1, applicable: 3, total: 4 });
  });
  it('checklist progress counts template + custom items, ignoring removed ones', () => {
    expect(checklistProgress(ds)).toMatchObject({ confirmed: 1, missing: 1, applicable: 2, total: 2 });
  });
});

describe('tab aliases', () => {
  it('maps legacy tab ids to the consolidated tabs', () => {
    expect(resolveTab('overview')).toBe('review');
    expect(resolveTab('requirements')).toBe('review');
    expect(resolveTab('questions')).toBe('ask');
    expect(resolveTab('drafts')).toBe('ask');
    expect(resolveTab('timeline')).toBe('history');
    expect(resolveTab('scope')).toBe('scope');
    expect(resolveTab(null)).toBe('review');
    expect(resolveTab('nonsense')).toBe('review');
  });
});

describe('nextAction', () => {
  const approval = (status: Approval['status']) => ({ id: 1, status } as Approval);
  it('prioritises failure, then replies, then approvals', () => {
    expect(nextAction(ws({ analysis: { ...ws().analysis, status: 'failed' } })).target).toBe('retry');
    const p = { id: 1, state: 'pending' } as Workspace['proposals'][number];
    expect(nextAction(ws({ proposals: [p], approvals: [approval('pending')] })).label).toBe('Review reply (1)');
    expect(nextAction(ws({ approvals: [approval('pending')] })).target).toBe('ask');
    expect(nextAction(ws({ approvals: [approval('approved')] })).label).toBe('Copy and mark sent');
  });
  it('asks the client when a draft round has selected questions, otherwise waits for a reply or guards scope', () => {
    const round = (status: 'draft' | 'sent') => ({ id: 1, status, created_at: '', sent_at: null, questions: [{ selected: true }] } as Workspace['question_round']);
    expect(nextAction(ws({ question_round: round('draft') })).label).toBe('Ask the client');
    expect(nextAction(ws({ question_round: round('sent') })).label).toBe('Add client reply');
    expect(nextAction(ws()).target).toBe('scope');
  });
});

describe('approvalStage', () => {
  const a = (status: Approval['status']) => ({ status } as Approval);
  it('reflects the latest submission unless a newer local draft exists', () => {
    expect(approvalStage(undefined, false, false)).toBe('none');
    expect(approvalStage(undefined, true, false)).toBe('draft');
    expect(approvalStage(a('pending'), true, false)).toBe('pending');
    expect(approvalStage(a('pending'), true, true)).toBe('draft');
    expect(approvalStage(a('approved'), false, false)).toBe('approved');
    expect(approvalStage(a('sent_manually'), false, false)).toBe('sent_manually');
    expect(approvalStage(a('rejected'), false, false)).toBe('none');
  });
});

import { revealDuration } from '../components/AnalysisReveal';

describe('analysis reveal timing', () => {
  it('stays short and is capped at 12 evidence quotes', () => {
    expect(revealDuration(0)).toBeLessThan(2500);
    expect(revealDuration(5)).toBeLessThan(3500);
    expect(revealDuration(40)).toBe(revealDuration(12));
  });
});
