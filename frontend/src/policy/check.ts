import type { Channel, Connector, Policy, Template } from '../types/ui';
import { DEMO_CLOCK_HHMM, STRINGS } from '../copy/strings';
import { QUESTION_BANK } from '../mock/fixtures';

export interface PolicyCheckContext {
  channel: Channel;
  connector: Connector;
  killSwitch: boolean;
  sentTodayCount: number;
  templates: Template[];
  nowHHMM?: string;
}

export interface PolicyRuleResult {
  rule: string;
  pass: boolean;
  reason: string;
}

export interface PolicyCheckResult {
  allowed: boolean;
  results: PolicyRuleResult[];
}

const R7_PRICE = /(₹|\bINR\b|\bRs\.?\s?\d|\$\s?\d|\bprice\b|\bcost\b)/i;
const R8_DISCOUNT = /(\bdiscount\b|\d+\s?% off|\bfree\b)/i;
const R9_LEGAL = /\b(guarantee[ds]?|warranty|legally|refund|we promise|i promise)\b/i;
const R10_DEADLINE =
  /\b(by|before|within|in)\s+(\d+\s*(day|week|month)s?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|\d{1,2}\s+[A-Z][a-z]+)/i;

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((v) => parseInt(v, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function isInsideQuietHours(nowHHMM: string, startHHMM: string, endHHMM: string): boolean {
  if (startHHMM === endHHMM) return false;
  const now = toMinutes(nowHHMM);
  const start = toMinutes(startHHMM);
  const end = toMinutes(endHHMM);
  if (start < end) {
    return now >= start && now < end;
  }
  return now >= start || now < end;
}

function stripApprovedLines(message: string, templates: Template[]): string {
  const greeting = STRINGS.questionGreeting.toLowerCase();
  const closing = STRINGS.questionClosing.toLowerCase();
  const questionTexts = new Set(QUESTION_BANK.map((q) => q.text.toLowerCase()));
  const templateTexts = new Set(templates.map((t) => t.text.trim().toLowerCase()));

  const lines = message.split(/\r?\n/);
  const remaining: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const lower = trimmed.toLowerCase();
    if (lower === greeting || lower === closing) continue;
    if (templateTexts.has(lower)) continue;

    const numbered = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (numbered && questionTexts.has(numbered[1].trim().toLowerCase())) {
      continue;
    }

    remaining.push(trimmed);
  }

  return remaining.join(' ');
}

function splitSentences(text: string): string[] {
  if (!text.trim()) return [];
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function check(
  message: string,
  context: PolicyCheckContext,
  policy: Policy
): PolicyCheckResult {
  const now = context.nowHHMM ?? DEMO_CLOCK_HHMM;
  const results: PolicyRuleResult[] = [];

  // R1 Sending allowed
  const r1Pass = policy.actions.send;
  results.push({
    rule: 'R1 Sending allowed',
    pass: r1Pass,
    reason: r1Pass ? 'Sending is allowed.' : 'Sending is turned off.',
  });

  // R2 Channel allowed
  const r2Pass = policy.channels[context.channel];
  results.push({
    rule: 'R2 Channel allowed',
    pass: r2Pass,
    reason: r2Pass ? 'Channel is allowed.' : 'This channel is turned off.',
  });

  // R3 Connected
  const r3Pass = !context.killSwitch && context.connector.connected && context.connector.tools.send_message;
  results.push({
    rule: 'R3 Connected',
    pass: r3Pass,
    reason: r3Pass ? 'Channel is connected.' : 'This channel is not connected.',
  });

  // R4 Quiet hours
  const inQuiet = isInsideQuietHours(now, policy.quiet_hours.start, policy.quiet_hours.end);
  results.push({
    rule: 'R4 Quiet hours',
    pass: !inQuiet,
    reason: !inQuiet
      ? 'Outside quiet hours.'
      : `Quiet hours. Send after ${policy.quiet_hours.end}.`,
  });

  // R5 Daily limit
  const r5Pass = context.sentTodayCount < policy.max_messages_per_client_per_day;
  results.push({
    rule: 'R5 Daily limit',
    pass: r5Pass,
    reason: r5Pass ? 'Within daily limit.' : 'Daily limit reached for this client.',
  });

  // R6 Question limit
  const numberedLines = message
    .split(/\r?\n/)
    .filter((line) => /^\s*\d+[.)]\s+/.test(line)).length;
  const r6Pass = numberedLines <= policy.max_questions;
  results.push({
    rule: 'R6 Question limit',
    pass: r6Pass,
    reason: r6Pass ? 'Within question limit.' : 'Too many questions.',
  });

  // Strip approved lines before R7 to R11
  const remainingText = stripApprovedLines(message, context.templates);

  // R7 Price
  if (!policy.block.price) {
    results.push({ rule: 'R7 Price', pass: true, reason: 'Rule is off.' });
  } else {
    const r7Fail = R7_PRICE.test(remainingText);
    results.push({
      rule: 'R7 Price',
      pass: !r7Fail,
      reason: r7Fail ? 'Messages cannot state prices.' : 'No prices found.',
    });
  }

  // R8 Discount
  if (!policy.block.discount) {
    results.push({ rule: 'R8 Discount', pass: true, reason: 'Rule is off.' });
  } else {
    const r8Fail = R8_DISCOUNT.test(remainingText);
    results.push({
      rule: 'R8 Discount',
      pass: !r8Fail,
      reason: r8Fail ? 'Messages cannot offer discounts.' : 'No discounts found.',
    });
  }

  // R9 Legal promise
  if (!policy.block.legal_promise) {
    results.push({ rule: 'R9 Legal promise', pass: true, reason: 'Rule is off.' });
  } else {
    const r9Fail = R9_LEGAL.test(remainingText);
    results.push({
      rule: 'R9 Legal promise',
      pass: !r9Fail,
      reason: r9Fail ? 'Messages cannot make legal promises.' : 'No legal promises found.',
    });
  }

  // R10 Deadline
  if (!policy.block.unconfirmed_deadline) {
    results.push({ rule: 'R10 Deadline', pass: true, reason: 'Rule is off.' });
  } else {
    const r10Fail = R10_DEADLINE.test(remainingText);
    results.push({
      rule: 'R10 Deadline',
      pass: !r10Fail,
      reason: r10Fail ? 'Do not promise a date you have not confirmed.' : 'No unconfirmed deadline.',
    });
  }

  // R11 Questions only
  if (!policy.questions_only) {
    results.push({ rule: 'R11 Questions only', pass: true, reason: 'Rule is off.' });
  } else {
    const sentences = splitSentences(remainingText);
    const nonQuestion = sentences.some((s) => !s.endsWith('?'));
    results.push({
      rule: 'R11 Questions only',
      pass: !nonQuestion,
      reason: nonQuestion
        ? 'Only questions or approved templates can be sent.'
        : 'Only questions or approved lines.',
    });
  }

  return {
    allowed: results.every((r) => r.pass),
    results,
  };
}
