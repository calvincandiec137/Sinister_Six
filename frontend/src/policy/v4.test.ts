import { describe, expect, it } from 'vitest';
import { askedFieldsCount, diffPolicyVersions, toPolicyV4 } from './v4';

const legacyPolicy = (maxQuestions: number): Record<string, unknown> => ({
  version: 3,
  actions: { read: true, draft: true, send: true },
  require_approval: true,
  block: { price: true, discount: true, legal_promise: true, unconfirmed_deadline: true },
  questions_only: true,
  max_questions: maxQuestions,
  max_messages_per_client_per_day: 3,
  quiet_hours: { start: '21:00', end: '09:00' },
  channels: { gmail: true, whatsapp: false },
  mask: { email: true, phone: true, link: true, handle: true },
  tone: 'plain',
  language: 'en',
});

describe('v4 policy compatibility helpers', () => {
  it('adapts v3 values and applies v4 question defaults and clamping', () => {
    const policy = toPolicyV4(legacyPolicy(8), 3);

    expect(policy).toMatchObject({
      version: 3,
      autonomy: 'send_after_approval',
      rules: { money: 'block', commitments: 'block', non_question: 'send_to_me' },
      question_bank: {
        deadline: 'always',
        definition_of_done: 'always',
        budget: 'never',
        pages_scope: 'if_missing',
      },
      limits: {
        questions_per_message: 5,
        quiet_hours: { start: '21:00', end: '09:00', timezone: 'client' },
      },
      channels: { gmail: true, whatsapp: false },
    });
  });

  it('computes completeness from question-bank fields other than Never', () => {
    const policy = toPolicyV4(legacyPolicy(3));
    expect(askedFieldsCount(policy)).toEqual({ filled: 0, total: 8 });
  });

  it('shows changed settings across v3 and v4 snapshots', () => {
    const before = legacyPolicy(3);
    const after = toPolicyV4(before);
    after.limits.questions_per_message = 5;
    after.question_bank.budget = 'always';

    expect(diffPolicyVersions(before, after)).toEqual(expect.arrayContaining([
      { setting: 'Questions per message', before: '3', after: '5' },
      { setting: 'Budget', before: 'never', after: 'always' },
    ]));
  });

  it('rejects unknown policy history shapes rather than inventing settings', () => {
    expect(() => toPolicyV4({ version: 1, something_else: true })).toThrow(/unsupported policy shape/);
  });
});
