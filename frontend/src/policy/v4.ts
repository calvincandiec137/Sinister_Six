import type {
  PolicyHistoryVersion,
  PolicyQuestionField,
  PolicyQuestionMode,
  PolicyV4,
} from '../types/api';

export const POLICY_QUESTION_FIELDS: { key: PolicyQuestionField; label: string }[] = [
  { key: 'pages_scope', label: 'Pages / scope' },
  { key: 'features', label: 'Features' },
  { key: 'content', label: 'Content (text, images)' },
  { key: 'deadline', label: 'Deadline' },
  { key: 'definition_of_done', label: 'Definition of done' },
  { key: 'domain_hosting', label: 'Domain / hosting' },
  { key: 'integrations', label: 'Integrations' },
  { key: 'references', label: 'References / examples' },
  { key: 'budget', label: 'Budget' },
];

export const DEFAULT_QUESTION_BANK: Record<PolicyQuestionField, PolicyQuestionMode> = {
  pages_scope: 'if_missing',
  features: 'if_missing',
  content: 'if_missing',
  deadline: 'always',
  definition_of_done: 'always',
  domain_hosting: 'if_missing',
  integrations: 'if_missing',
  references: 'if_missing',
  budget: 'never',
};

const DEFAULT_TEMPLATES = {
  t_follow: 'Just checking in. Did you get a chance to look at my questions?',
  t_thanks: 'Thank you! I will review your answers and get back to you.',
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function isQuestionMode(value: unknown): value is PolicyQuestionMode {
  return value === 'always' || value === 'if_missing' || value === 'never';
}

function isPolicyV4(value: Record<string, unknown>): value is Record<string, unknown> & PolicyV4 {
  const rules = value.rules;
  const questionBank = value.question_bank;
  const limits = value.limits;
  const channels = value.channels;
  const templates = value.templates;
  if (!isRecord(rules) || !isRecord(questionBank) || !isRecord(limits) ||
      !isRecord(limits.quiet_hours) || !isRecord(channels) || !isRecord(templates)) return false;
  const quietHours = limits.quiet_hours;
  return (
    (value.autonomy === 'suggest_only' || value.autonomy === 'send_after_approval' || value.autonomy === 'auto_send_safe') &&
    (rules.money === 'block' || rules.money === 'send_to_me') &&
    (rules.commitments === 'block' || rules.commitments === 'send_to_me') &&
    (rules.non_question === 'block' || rules.non_question === 'send_to_me' || rules.non_question === 'allow') &&
    POLICY_QUESTION_FIELDS.every(({ key }) => isQuestionMode(questionBank[key])) &&
    Number.isInteger(limits.questions_per_message) &&
    Number.isInteger(limits.followups_before_handback) &&
    typeof quietHours.start === 'string' &&
    typeof quietHours.end === 'string' &&
    typeof quietHours.timezone === 'string' &&
    typeof channels.gmail === 'boolean' &&
    typeof channels.whatsapp === 'boolean' &&
    typeof templates.t_follow === 'string' &&
    typeof templates.t_thanks === 'string'
  );
}

export function toPolicyV4(input: object, version?: number): PolicyV4 {
  if (!isRecord(input)) throw new TypeError('Policy history contains an unsupported policy shape.');
  const value = input;
  const policyVersion = version ?? Number(value.version ?? 4);
  if (isPolicyV4(value)) {
    return {
      version: policyVersion,
      autonomy: value.autonomy,
      rules: { ...value.rules },
      question_bank: { ...value.question_bank },
      limits: {
        ...value.limits,
        quiet_hours: { ...value.limits.quiet_hours },
      },
      channels: { ...value.channels },
      templates: { ...value.templates },
    };
  }

  const block = isRecord(value.block) ? value.block : {};
  const oldQuiet = isRecord(value.quiet_hours) ? value.quiet_hours : {};
  const oldMax = Number(value.max_questions ?? 3);
  const questionsPerMessage = Number.isFinite(oldMax) ? Math.min(5, Math.max(1, Math.trunc(oldMax))) : 3;
  const channels = isRecord(value.channels) ? value.channels : {};

  if (!('actions' in value || 'block' in value || 'max_questions' in value)) {
    throw new TypeError('Policy history contains an unsupported policy shape.');
  }

  return {
    version: policyVersion,
    autonomy: 'send_after_approval',
    rules: {
      money: block.price !== false || block.discount !== false ? 'block' : 'send_to_me',
      commitments: block.legal_promise !== false || block.unconfirmed_deadline !== false ? 'block' : 'send_to_me',
      non_question: value.questions_only !== false ? 'send_to_me' : 'allow',
    },
    question_bank: { ...DEFAULT_QUESTION_BANK },
    limits: {
      questions_per_message: questionsPerMessage,
      followups_before_handback: 2,
      quiet_hours: {
        start: typeof oldQuiet.start === 'string' ? oldQuiet.start : '21:00',
        end: typeof oldQuiet.end === 'string' ? oldQuiet.end : '09:00',
        timezone: typeof oldQuiet.timezone === 'string' ? oldQuiet.timezone : 'client',
      },
    },
    channels: {
      gmail: typeof channels.gmail === 'boolean' ? channels.gmail : true,
      whatsapp: typeof channels.whatsapp === 'boolean' ? channels.whatsapp : true,
    },
    templates: { ...DEFAULT_TEMPLATES },
  };
}

export function askedFieldsCount(policy: PolicyV4): { filled: number; total: number } {
  return {
    filled: 0,
    total: POLICY_QUESTION_FIELDS.filter(({ key }) => policy.question_bank[key] !== 'never').length,
  };
}

export interface PolicyChange {
  setting: string;
  before: string;
  after: string;
}

const labels: Record<string, string> = {
  autonomy: 'Autonomy',
  'rules.money': 'Money',
  'rules.commitments': 'Commitments',
  'rules.non_question': 'Non-question messages',
  ...Object.fromEntries(POLICY_QUESTION_FIELDS.map(({ key, label }) => [`question_bank.${key}`, label])),
  'limits.questions_per_message': 'Questions per message',
  'limits.followups_before_handback': 'Follow-ups before hand-back',
  'limits.quiet_hours.start': 'Quiet hours start',
  'limits.quiet_hours.end': 'Quiet hours end',
  'limits.quiet_hours.timezone': 'Quiet hours timezone',
  'channels.gmail': 'Gmail',
  'channels.whatsapp': 'WhatsApp',
  'templates.t_follow': 'Follow-up template',
  'templates.t_thanks': 'Thank-you template',
};

function printable(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  return JSON.stringify(value);
}

export function diffPolicyVersions(before: object, after: object): PolicyChange[] {
  const oldPolicy = toPolicyV4(before);
  const newPolicy = toPolicyV4(after);
  const changes: PolicyChange[] = [];

  const addIfChanged = (path: string, oldValue: unknown, newValue: unknown) => {
    if (JSON.stringify(oldValue) !== JSON.stringify(newValue)) {
      changes.push({
        setting: labels[path] ?? path.replace(/_/g, ' ').replace(/\./g, ' / '),
        before: printable(oldValue),
        after: printable(newValue),
      });
    }
  };

  addIfChanged('autonomy', oldPolicy.autonomy, newPolicy.autonomy);
  for (const key of ['money', 'commitments', 'non_question'] as const) {
    addIfChanged(`rules.${key}`, oldPolicy.rules[key], newPolicy.rules[key]);
  }
  for (const { key } of POLICY_QUESTION_FIELDS) {
    addIfChanged(`question_bank.${key}`, oldPolicy.question_bank[key], newPolicy.question_bank[key]);
  }
  addIfChanged('limits.questions_per_message', oldPolicy.limits.questions_per_message, newPolicy.limits.questions_per_message);
  addIfChanged('limits.followups_before_handback', oldPolicy.limits.followups_before_handback, newPolicy.limits.followups_before_handback);
  for (const key of ['start', 'end', 'timezone'] as const) {
    addIfChanged(`limits.quiet_hours.${key}`, oldPolicy.limits.quiet_hours[key], newPolicy.limits.quiet_hours[key]);
  }
  for (const key of ['gmail', 'whatsapp'] as const) {
    addIfChanged(`channels.${key}`, oldPolicy.channels[key], newPolicy.channels[key]);
  }
  for (const key of ['t_follow', 't_thanks'] as const) {
    addIfChanged(`templates.${key}`, oldPolicy.templates[key], newPolicy.templates[key]);
  }
  return changes;
}

export function historyEntryAsPolicy(entry: PolicyHistoryVersion): PolicyV4 {
  return toPolicyV4(entry.policy, entry.version);
}
