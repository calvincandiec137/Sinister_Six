import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorMessage } from './client';
import type { PolicyV4 } from '../types/api';

function policyFixture(): PolicyV4 {
  return {
    version: 4,
    autonomy: 'send_after_approval',
    rules: { money: 'block', commitments: 'block', non_question: 'send_to_me' },
    question_bank: {
      pages_scope: 'if_missing', features: 'if_missing', content: 'if_missing', deadline: 'always',
      definition_of_done: 'always', domain_hosting: 'if_missing', integrations: 'if_missing',
      references: 'if_missing', budget: 'never',
    },
    limits: {
      questions_per_message: 3,
      followups_before_handback: 2,
      quiet_hours: { start: '21:00', end: '09:00', timezone: 'client' },
    },
    channels: { gmail: true, whatsapp: true },
    templates: { t_follow: 'Follow up?', t_thanks: 'Thanks!' },
  };
}

function mockFetch(status: number, body: unknown) {
  const fn = vi.fn().mockResolvedValue({ ok: status < 400, status, text: async () => (body === undefined ? '' : JSON.stringify(body)) });
  vi.stubGlobal('fetch', fn);
  return fn;
}

afterEach(() => vi.unstubAllGlobals());

describe('api client', () => {
  it('sends JSON and returns the parsed body', async () => {
    const fn = mockFetch(200, { ok: true });
    await api.updateDecisions(3, [{ decision_id: 'pages', value: '5 pages' }]);
    const [url, init] = fn.mock.calls[0];
    expect(url).toBe('/api/projects/3/decisions');
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(init.body)).toEqual({ updates: [{ decision_id: 'pages', value: '5 pages' }] });
  });

  it('turns the backend error envelope into ApiError (no fake success)', async () => {
    mockFetch(503, { error: { code: 'AI_UNAVAILABLE', message: 'AI analysis is unavailable.', details: { project_id: 9 } } });
    await expect(api.analyse({ text: 'x y z' })).rejects.toMatchObject({ status: 503, code: 'AI_UNAVAILABLE', details: { project_id: 9 } });
  });

  it('reports policy blocks with their verdict details', async () => {
    mockFetch(422, { error: { code: 'POLICY_BLOCKED', message: 'blocked', details: { allowed: false, results: [] } } });
    const err = await api.submitApproval(1, { draft_id: 1, tone: 'plain', final_text: 'x', edited: true }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).details).toEqual({ allowed: false, results: [] });
  });

  it('maps network failures to an actionable message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const err = await api.dashboard().catch((e) => e);
    expect((err as ApiError).code).toBe('NETWORK_ERROR');
    expect(errorMessage(err)).toMatch(/backend is running/);
  });

  it('handles non-JSON error bodies', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 500, text: async () => '<html>oops</html>' }));
    const err = await api.health().catch((e) => e);
    expect((err as ApiError).status).toBe(500);
  });

  it('loads, saves, lists, and restores v4 policy using the documented contracts', async () => {
    const policy = policyFixture();
    const fn = mockFetch(200, { policy, legacy_daily_cap: 3 });

    await api.policy();
    await api.savePolicy(policy);
    await api.policyHistory();
    await api.restorePolicy(3);

    expect(fn.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
      ['/api/policy', 'GET'],
      ['/api/policy', 'PUT'],
      ['/api/policy/history', 'GET'],
      ['/api/policy/restore', 'POST'],
    ]);
    expect(JSON.parse(fn.mock.calls[1][1].body)).toEqual({ policy });
    expect(JSON.parse(fn.mock.calls[3][1].body)).toEqual({ version: 3 });
  });

  it('sends each policy-tester example to the shared test route and returns rewrite details', async () => {
    const result = {
      verdict: 'blocked',
      rule: 'money',
      reason: 'Money must not be committed to the client.',
      suggested_rewrite: 'Do you have a budget range in mind?',
    };
    const fn = mockFetch(200, result);
    const examples = [
      'Do you already have a domain?',
      'I can do it for INR 15,000.',
      'I guarantee it will be live in 2 weeks.',
      'Can I offer you a 10% off?',
      'Please send your hosting password.',
      'Sending the design soon.',
    ];

    for (const message of examples) {
      await expect(api.testPolicy({ channel: 'gmail', message })).resolves.toEqual(result);
    }

    expect(fn).toHaveBeenCalledTimes(examples.length);
    expect(fn.mock.calls.map(([, init]) => JSON.parse(init.body).message)).toEqual(examples);
    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({ channel: 'gmail', message: examples[0] });
  });

  it('posts the unsaved draft to the tester and imports legacy history', async () => {
    const policy = policyFixture();
    const fn = mockFetch(200, { imported_versions: [1, 2, 3] });
    await api.testPolicy({ channel: 'whatsapp', message: 'Hello?', policy });
    await api.importPolicyHistory([{ version: 3, summary: 'v3 settings', policy: { version: 3, max_questions: 3 } }]);

    expect(JSON.parse(fn.mock.calls[0][1].body)).toEqual({ channel: 'whatsapp', message: 'Hello?', policy });
    expect(fn.mock.calls[1][0]).toBe('/api/policy/history/import');
    expect(JSON.parse(fn.mock.calls[1][1].body)).toEqual({
      versions: [{ version: 3, summary: 'v3 settings', policy: { version: 3, max_questions: 3 } }],
    });
  });

  it('surfaces policy validation errors from the server', async () => {
    mockFetch(400, { error: { code: 'INVALID_POLICY', message: 'rules.money cannot be allow.' } });
    await expect(api.savePolicy(policyFixture())).rejects.toMatchObject({
      status: 400,
      code: 'INVALID_POLICY',
      message: 'rules.money cannot be allow.',
    });
  });
});
