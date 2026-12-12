// @vitest-environment happy-dom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DemoProvider } from '../store/demoStore';
import type { PolicyV4 } from '../types/api';
import { toPolicyV4 } from '../policy/v4';
import { PolicyScreen } from './PolicyScreen';

const policyFixture = (): PolicyV4 => ({
  version: 4,
  autonomy: 'send_after_approval',
  rules: { money: 'block', commitments: 'block', non_question: 'send_to_me' },
  question_bank: {
    pages_scope: 'if_missing',
    features: 'if_missing',
    content: 'if_missing',
    deadline: 'always',
    definition_of_done: 'always',
    domain_hosting: 'if_missing',
    integrations: 'if_missing',
    references: 'if_missing',
    budget: 'never',
  },
  limits: {
    questions_per_message: 3,
    followups_before_handback: 2,
    quiet_hours: { start: '21:00', end: '09:00', timezone: 'client' },
  },
  channels: { gmail: true, whatsapp: true },
  templates: { t_follow: 'Follow up?', t_thanks: 'Thanks!' },
});

let container: HTMLDivElement;
let root: Root;
let policy: PolicyV4;
let history: { version: number; summary: string; created_at: string; policy: Record<string, unknown>; legacy_daily_cap: number }[];
let requests: { path: string; method: string; body: Record<string, unknown> | null }[];
let forceMoneyError: boolean;
let forceLoadError: boolean;
let forceTesterError: boolean;

function entry(version: number, snapshot: Record<string, unknown>, summary: string) {
  return { version, summary, created_at: '2026-01-02T03:04:05Z', policy: snapshot, legacy_daily_cap: 3 };
}

function testResult(message: string) {
  if (/password/i.test(message)) {
    return { verdict: 'blocked', rule: 'credentials', reason: 'Do not ask for passwords.', suggested_rewrite: 'Could you share the project details without passwords?' };
  }
  if (/INR|% off/i.test(message)) {
    return { verdict: 'blocked', rule: 'money', reason: 'Money is blocked.', suggested_rewrite: 'Do you have a budget range in mind?' };
  }
  if (/guarantee/i.test(message)) {
    return { verdict: 'blocked', rule: 'commitments', reason: 'Commitments are blocked.', suggested_rewrite: 'Is there a target date in mind?' };
  }
  if (!message.includes('?')) {
    return { verdict: 'needs_approval', rule: 'non_question', reason: 'The message is not a question.', suggested_rewrite: 'Could you clarify this detail?' };
  }
  return { verdict: 'pass', rule: null, reason: 'No rule fired.', suggested_rewrite: null };
}

function response(body: unknown, status = 200): Response {
  return {
    ok: status < 400,
    status,
    text: async () => JSON.stringify(body),
  } as Response;
}

function button(name: string, scope: ParentNode = container): HTMLButtonElement {
  const found = Array.from(scope.querySelectorAll('button')).find((candidate) => candidate.textContent?.trim() === name);
  if (!found) throw new Error(`Could not find button "${name}".`);
  return found;
}

function group(name: string): HTMLElement {
  const found = container.querySelector<HTMLElement>(`[role="group"][aria-label="${name}"]`);
  if (!found) throw new Error(`Could not find segmented group "${name}".`);
  return found;
}

async function click(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.click();
    await Promise.resolve();
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function waitForText(text: string): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (container.textContent?.includes(text)) return;
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  }
  throw new Error(`Timed out waiting for "${text}".`);
}

function renderScreen(key?: string): void {
  act(() => {
    root.render(React.createElement(DemoProvider, null, React.createElement(PolicyScreen, { key })));
  });
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  policy = policyFixture();
  history = [entry(4, { ...policy }, 'Created')];
  requests = [];
  forceMoneyError = false;
  forceLoadError = false;
  forceTesterError = false;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = String(input);
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : null;
    requests.push({ path, method, body });

    if (path === '/api/policy' && method === 'GET') {
      return forceLoadError
        ? response({ error: { code: 'UNAVAILABLE', message: 'Policy service is unavailable.' } }, 503)
        : response({ policy, legacy_daily_cap: 3 });
    }
    if (path === '/api/policy/history' && method === 'GET') return response({ versions: history });
    if (path === '/api/policy/history/import' && method === 'POST') {
      const imported = body?.versions as { version: number; summary: string; policy: Record<string, unknown> }[];
      for (const version of imported) {
        history.push(entry(version.version, version.policy, version.summary));
      }
      history.sort((a, b) => b.version - a.version);
      return response({ imported_versions: imported.map((version) => version.version) });
    }
    if (path === '/api/policy' && method === 'PUT') {
      if (forceMoneyError) {
        return response({ error: { code: 'INVALID_POLICY', message: 'rules.money cannot be allow.' } }, 400);
      }
      policy = { ...(body?.policy as PolicyV4), version: policy.version + 1 };
      history.unshift(entry(policy.version, { ...policy }, 'Updated settings'));
      return response({ policy, legacy_daily_cap: 3 });
    }
    if (path === '/api/policy/restore' && method === 'POST') {
      const version = Number(body?.version);
      const target = history.find((item) => item.version === version);
      if (!target) return response({ error: { code: 'NOT_FOUND', message: 'Policy version not found.' } }, 404);
      policy = { ...toPolicyV4(target.policy, version), version: policy.version + 1 };
      history.unshift(entry(policy.version, { ...policy }, `Restored policy v${version}`));
      return response({ policy, legacy_daily_cap: 3 });
    }
    if (path === '/api/policy/test' && method === 'POST') {
      return forceTesterError
        ? response({ error: { code: 'TEST_UNAVAILABLE', message: 'Policy test is unavailable.' } }, 503)
        : response(testResult(String(body?.message ?? '')));
    }
    return response({ error: { code: 'NOT_FOUND', message: 'No mock route.' } }, 404);
  }));
  renderScreen();
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('PolicyScreen', () => {
  it('loads the saved policy and imports old v1-v3 history', async () => {
    expect(container.textContent).toContain('Loading policy');
    await waitForText('Saved as v4');
    expect(container.textContent).toContain('Policy tester');
    expect(container.textContent).toContain('v1');
    expect(container.textContent).toContain('v2');
    expect(container.textContent).toContain('v3');
    expect(container.textContent).toContain('1 Nov 2026');
    expect(button('Allow', group('Money (prices, discounts)')).disabled).toBe(true);
    expect(button('Allow', group('Commitments (deadlines, guarantees)')).disabled).toBe(true);
    expect(button('Allow', group('Non-question messages')).disabled).toBe(false);
    expect(requests.some((request) => request.path === '/api/policy/history/import')).toBe(true);
  });

  it('edits and saves policy values using the v4 route', async () => {
    await waitForText('Saved as v4');
    await click(button('Suggest only'));
    expect(container.textContent).toContain('Unsaved changes');
    expect(container.textContent).toContain('Testing unsaved policy');

    await click(button('Save policy'));
    await waitForText('Saved as v5');
    expect(requests.some((request) =>
      request.path === '/api/policy' &&
      request.method === 'PUT' &&
      (request.body?.policy as PolicyV4).autonomy === 'suggest_only'
    )).toBe(true);
  });

  it('shows server validation errors beside the related rule', async () => {
    await waitForText('Saved as v4');
    forceMoneyError = true;
    await click(button('Send to me', group('Money (prices, discounts)')));
    await click(button('Save policy'));
    await waitForText('rules.money cannot be allow.');

    expect(container.querySelector('[role="alert"]')?.textContent).toContain('rules.money cannot be allow.');
  });

  it('shows load and tester request errors and can retry loading', async () => {
    await waitForText('Saved as v4');
    forceLoadError = true;
    renderScreen('load-error');
    await waitForText('Could not load policy.');
    expect(container.textContent).toContain('Policy service is unavailable.');

    forceLoadError = false;
    await click(button('Retry'));
    await waitForText('Saved as v4');
    forceTesterError = true;
    await click(button('Test message'));
    await waitForText('Policy test is unavailable.');
    expect(container.textContent).toContain('Policy test is unavailable.');
  });

  it('discards local edits back to the last saved value', async () => {
    await waitForText('Saved as v4');
    await click(button('Always', group('Pages / scope')));
    expect(button('If missing', group('Pages / scope')).getAttribute('aria-pressed')).toBe('false');
    await click(button('Discard changes'));
    expect(button('If missing', group('Pages / scope')).getAttribute('aria-pressed')).toBe('true');
  });

  it('warns before an internal navigation click when edits are unsaved', async () => {
    await waitForText('Saved as v4');
    await click(button('Suggest only'));
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const link = document.createElement('a');
    link.href = '/new';
    document.body.appendChild(link);
    const event = new MouseEvent('click', { bubbles: true, cancelable: true });

    await act(async () => { link.dispatchEvent(event); });

    expect(confirm).toHaveBeenCalledWith('You have unsaved policy changes. Leave without saving?');
    expect(event.defaultPrevented).toBe(true);
    link.remove();
  });

  it('shows a version diff and restores an imported legacy version', async () => {
    await waitForText('Saved as v4');
    const v2Row = Array.from(container.querySelectorAll('tbody tr')).find((row) => row.textContent?.includes('v2'));
    if (!v2Row) throw new Error('Legacy v2 history is missing.');
    await click(button('View diff', v2Row));
    await waitForText('Changes from v2');
    expect(container.textContent).toContain('Quiet hours start');
    await click(button('Close diff'));

    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const v3Row = Array.from(container.querySelectorAll('tbody tr')).find((row) => row.textContent?.includes('v3'));
    if (!v3Row) throw new Error('Legacy v3 history is missing.');
    await click(button('Restore', v3Row));
    await waitForText('Saved as v5');
    expect(requests.some((request) => request.path === '/api/policy/restore' && request.method === 'POST')).toBe(true);
    expect(requests.filter((request) => request.path === '/api/policy' && request.method === 'GET').length).toBeGreaterThan(1);

    const v1Row = Array.from(container.querySelectorAll('tbody tr')).find((row) => row.textContent?.includes('v1'));
    if (!v1Row) throw new Error('Legacy v1 history is missing.');
    await click(button('Restore', v1Row));
    await waitForText('Saved as v6');
    expect(requests.filter((request) => request.path === '/api/policy/restore' && request.method === 'POST')).toHaveLength(2);
  });

  it('tests all six examples and applies the suggested rewrite', async () => {
    await waitForText('Saved as v4');
    const examples: [string, string, string][] = [
      ['Do you already have a domain?', 'Pass', 'No rule fired'],
      ['I can do it for INR 15,000.', 'Blocked', 'money'],
      ['I guarantee it will be live in 2 weeks.', 'Blocked', 'commitments'],
      ['Can I offer you a 10% off?', 'Blocked', 'money'],
      ['Please send your hosting password.', 'Blocked', 'credentials'],
      ['Sending the design soon.', 'Needs your approval', 'non_question'],
    ];

    for (const [message, verdict, rule] of examples) {
      await click(button(message));
      await click(button('Test message'));
      await waitForText(verdict);
      expect(container.textContent).toContain(rule);
    }

    await click(button('Please send your hosting password.'));
    await click(button('Test message'));
    await waitForText('Use rewrite');
    await click(button('Use rewrite'));
    const message = container.querySelector<HTMLTextAreaElement>('#tester-message');
    expect(message?.value).toBe('Could you share the project details without passwords?');
    expect(requests.filter((request) => request.path === '/api/policy/test').length).toBe(7);
  });
});
