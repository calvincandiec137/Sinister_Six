import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, errorMessage } from './client';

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
});
