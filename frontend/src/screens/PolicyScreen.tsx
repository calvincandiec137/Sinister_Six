import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  ChannelId,
  LegacyPolicyHistoryInput,
  PolicyHistoryVersion,
  PolicyQuestionField,
  PolicyQuestionMode,
  PolicyV4,
  PolicyTestResult,
} from '../types/api';
import type { PolicyHistoryEntry as LegacyPolicyHistoryEntry } from '../types/ui';
import { useDemo } from '../store/demoStore';
import { api, ApiError, errorMessage } from '../api/client';
import { Badge } from '../components/Badge';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Input, Select, Textarea } from '../components/Field';
import { PageHeader, LoadingBlock } from '../components/Layout';
import { SegmentedControl } from '../components/SegmentedControl';
import { Switch } from '../components/Switch';
import { Table } from '../components/Table';
import { askedFieldsCount, diffPolicyVersions, POLICY_QUESTION_FIELDS } from '../policy/v4';
import { JudgeTip } from '../components/JudgeTip';
import { getDict } from '../i18n/translations';

const TEST_EXAMPLES = [
  'Do you already have a domain?',
  'I can do it for INR 15,000.',
  'I guarantee it will be live in 2 weeks.',
  'Can I offer you a 10% off?',
  'Please send your hosting password.',
  'Sending the design soon.',
];

const AUTONOMY_OPTIONS = [
  { value: 'suggest_only', label: 'Suggest only' },
  { value: 'send_after_approval', label: 'Send after approval' },
  { value: 'auto_send_safe', label: 'Auto-send safe' },
] as const;

const RULE_OPTIONS = [
  { value: 'block', label: 'Block' },
  { value: 'send_to_me', label: 'Send to me' },
  { value: 'allow', label: 'Allow' },
] as const;

const LOCKED_RULE_OPTIONS = [
  { value: 'block', label: 'Block' },
  { value: 'send_to_me', label: 'Send to me' },
  { value: 'allow', label: 'Allow', disabled: true },
] as const;

const QUESTION_OPTIONS = [
  { value: 'always', label: 'Always' },
  { value: 'if_missing', label: 'If missing' },
  { value: 'never', label: 'Never' },
] as const;

const AUTONOMY_DESCRIPTIONS: Record<PolicyV4['autonomy'], string> = {
  suggest_only: 'The agent drafts; you copy and send yourself.',
  send_after_approval: 'Every message waits for your approval.',
  auto_send_safe: 'Messages that pass every rule go out automatically. Flagged ones wait for you.',
};

const VERDICT_LABELS: Record<PolicyTestResult['verdict'], string> = {
  pass: 'Pass',
  needs_approval: 'Needs your approval',
  blocked: 'Blocked',
};

type RuleField = 'money' | 'commitments' | 'non_question';
type ValidationErrors = Partial<Record<RuleField, string>>;
type DisplayPolicyHistoryVersion = PolicyHistoryVersion & { displayDate?: string; displayAuthor?: string };

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
}

function ruleFieldFromError(error: unknown): RuleField | null {
  if (!(error instanceof ApiError)) return null;
  const match = error.message.match(/rules\.(money|commitments|non_question)/);
  return match ? match[1] as RuleField : null;
}

function addLocalHistoryMetadata(
  versions: PolicyHistoryVersion[],
  localHistory: LegacyPolicyHistoryEntry[],
): DisplayPolicyHistoryVersion[] {
  const localByVersion = new Map(localHistory.map((entry) => [entry.version, entry]));
  return versions.map((entry) => {
    const localEntry = localByVersion.get(entry.version);
    return localEntry
      ? { ...entry, displayDate: localEntry.date, displayAuthor: localEntry.author }
      : entry;
  });
}

export const PolicyScreen: React.FC = () => {
  const { state, lang } = useDemo();
  const dict = getDict(lang);
  const [savedPolicy, setSavedPolicy] = useState<PolicyV4 | null>(null);
  const [draft, setDraft] = useState<PolicyV4 | null>(null);
  const [history, setHistory] = useState<DisplayPolicyHistoryVersion[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState<number | null>(null);
  const [loadingError, setLoadingError] = useState('');
  const [actionError, setActionError] = useState('');
  const [historyWarning, setHistoryWarning] = useState('');
  const [validationErrors, setValidationErrors] = useState<ValidationErrors>({});
  const [testChannel, setTestChannel] = useState<ChannelId>('whatsapp');
  const [testMessage, setTestMessage] = useState(TEST_EXAMPLES[0]);
  const [testResult, setTestResult] = useState<PolicyTestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [testError, setTestError] = useState('');
  const [selectedDiff, setSelectedDiff] = useState<number | null>(null);
  const dirty = Boolean(savedPolicy && draft && JSON.stringify(savedPolicy) !== JSON.stringify(draft));
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadingError('');
    setHistoryWarning('');
    try {
      const [policyResponse, historyResponse] = await Promise.all([api.policy(), api.policyHistory()]);
      let versions = historyResponse.versions;
      const importedVersions = new Set(versions.map((entry) => entry.version));
      const legacyVersions: LegacyPolicyHistoryInput[] = state.policyHistory
        .filter((entry) => entry.version >= 1 && entry.version <= 3 && !importedVersions.has(entry.version))
        .map((entry) => ({
          version: entry.version,
          summary: entry.summary,
          policy: { ...entry.policy },
        }));
      if (legacyVersions.length > 0) {
        try {
          await api.importPolicyHistory(legacyVersions);
          versions = (await api.policyHistory()).versions;
        } catch (error) {
          setHistoryWarning(`Saved policy loaded, but earlier browser history could not be imported: ${errorMessage(error)}`);
        }
      }
      setSavedPolicy(policyResponse.policy);
      setDraft(structuredClone(policyResponse.policy));
      setHistory(addLocalHistoryMetadata(versions, state.policyHistory));
    } catch (error) {
      setLoadingError(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [state.policyHistory]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const warnBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };

    const confirmNavigation = (event: MouseEvent) => {
      if (!dirtyRef.current || !(event.target instanceof Element)) return;
      const anchor = event.target.closest<HTMLAnchorElement>('a[href]');
      if (anchor && !anchor.hasAttribute('download') && anchor.target !== '_blank') {
        const destination = new URL(anchor.href, window.location.href);
        if (destination.origin === window.location.origin && destination.pathname !== window.location.pathname) {
          if (!window.confirm('You have unsaved policy changes. Leave without saving?')) {
            event.preventDefault();
            event.stopPropagation();
          }
          return;
        }
      }

      const button = event.target.closest('button');
      if (!button) return;
      const label = button.textContent?.trim() ?? '';
      const dialog = button.closest('[role="dialog"]');
      const dialogTitle = dialog?.querySelector('h2')?.textContent?.trim() ?? '';
      const destinations: Record<string, string> = {
        'Clients (demo)': '/clients',
        'Policy & guardrails': '/policy',
        'Connections & security': '/security',
      };
      const destinationPath = destinations[label];
      const signsOut = label === 'Sign out' || button.classList.contains('account-action');
      const resetsDemo = label === 'Reset demo' && dialogTitle === 'Reset demo data?';
      if (
        (destinationPath && destinationPath !== window.location.pathname) ||
        signsOut ||
        resetsDemo
      ) {
        if (!window.confirm('You have unsaved policy changes. Leave without saving?')) {
          event.preventDefault();
          event.stopPropagation();
        }
      }
    };

    window.addEventListener('beforeunload', warnBeforeUnload);
    document.addEventListener('click', confirmNavigation, true);
    return () => {
      window.removeEventListener('beforeunload', warnBeforeUnload);
      document.removeEventListener('click', confirmNavigation, true);
    };
  }, []);

  const completeness = useMemo(() => draft ? askedFieldsCount(draft) : { filled: 0, total: 0 }, [draft]);
  const changes = useMemo(() => {
    if (selectedDiff === null) return [];
    const oldVersion = history.find((entry) => entry.version === selectedDiff);
    if (!oldVersion) return [];
    const nextVersion = history
      .filter((entry) => entry.version > oldVersion.version)
      .sort((a, b) => a.version - b.version)[0];
    const currentSnapshot = savedPolicy && savedPolicy.version > oldVersion.version
      ? { ...savedPolicy }
      : null;
    const nextPolicy = nextVersion?.policy ?? currentSnapshot;
    return nextPolicy ? diffPolicyVersions(oldVersion.policy, nextPolicy) : [];
  }, [history, savedPolicy, selectedDiff]);

  const updatePolicy = (transform: (current: PolicyV4) => PolicyV4, field?: RuleField) => {
    setDraft((current) => current ? transform(current) : current);
    setActionError('');
    if (field) {
      setValidationErrors((current) => ({ ...current, [field]: undefined }));
    } else {
      setValidationErrors({});
    }
  };

  const handleSave = async () => {
    if (!draft || !dirty) return;
    setSaving(true);
    setActionError('');
    setValidationErrors({});
    try {
      const response = await api.savePolicy(draft);
      setSavedPolicy(response.policy);
      setDraft(structuredClone(response.policy));
      try {
        setHistory(addLocalHistoryMetadata((await api.policyHistory()).versions, state.policyHistory));
      } catch (error) {
        setActionError(`Policy saved as v${response.policy.version}, but history could not be refreshed: ${errorMessage(error)}`);
      }
    } catch (error) {
      const field = ruleFieldFromError(error);
      if (field) setValidationErrors({ [field]: errorMessage(error) });
      setActionError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    if (!savedPolicy) return;
    setDraft(structuredClone(savedPolicy));
    setValidationErrors({});
    setActionError('');
  };

  const handleRestore = async (version: number) => {
    if (dirty && !window.confirm('Restore this version and discard your unsaved changes?')) return;
    if (!window.confirm(`Restore policy v${version}? This creates a new saved version.`)) return;
    setRestoring(version);
    setActionError('');
    try {
      await api.restorePolicy(version);
      await loadData();
      setValidationErrors({});
      setSelectedDiff(null);
    } catch (error) {
      setActionError(errorMessage(error));
    } finally {
      setRestoring(null);
    }
  };

  const runTest = async () => {
    if (!draft || !testMessage.trim()) return;
    setTesting(true);
    setTestError('');
    setTestResult(null);
    try {
      const result = await api.testPolicy({
        channel: testChannel,
        message: testMessage,
        ...(dirty ? { policy: draft } : {}),
      });
      setTestResult(result);
    } catch (error) {
      setTestError(errorMessage(error));
    } finally {
      setTesting(false);
    }
  };

  const setQuestionMode = (field: PolicyQuestionField, value: PolicyQuestionMode) => {
    updatePolicy((current) => ({
      ...current,
      question_bank: { ...current.question_bank, [field]: value },
    }));
  };

  const headerActions = (
    <div className="row" style={{ alignItems: 'center', flexWrap: 'wrap' }}>
      <span className="muted" aria-live="polite">
        {loading ? 'Loading policy…' : dirty ? 'Unsaved changes' : savedPolicy ? `Saved as v${savedPolicy.version}` : 'Policy unavailable'}
      </span>
      <Button variant="primary" disabled={!dirty || saving || loading} onClick={() => void handleSave()}>
        {saving ? 'Saving…' : 'Save policy'}
      </Button>
      <Button disabled={!dirty || saving || loading} onClick={handleDiscard}>
        Discard changes
      </Button>
    </div>
  );

  return (
    <div className="stack-5">
      <PageHeader
        eyebrow={dict.settings}
        title={dict.policyTitle}
        subtitle={dict.policySub}
        actions={headerActions}
      />
      <JudgeTip tipKey="tip_policy" />

      {loadingError && (
        <Banner tone="danger">
          <strong>Could not load policy.</strong> {loadingError}
          <Button size="sm" onClick={() => void loadData()}>Retry</Button>
        </Banner>
      )}
      {actionError && <Banner tone="danger">{actionError}</Banner>}
      {historyWarning && <Banner tone="warning">{historyWarning}</Banner>}

      {loading ? (
        <LoadingBlock label="Loading saved policy" cards={4} />
      ) : draft ? (
        <div className="stack-5">
        <div className="policy-grid">
          <div className="stack-5">
            <Card className="stack-4">
              <h2>Autonomy</h2>
              <SegmentedControl
                label="Autonomy"
                value={draft.autonomy}
                options={[...AUTONOMY_OPTIONS]}
                onChange={(value) => updatePolicy((current) => ({ ...current, autonomy: value }))}
              />
              <p className="muted">{AUTONOMY_DESCRIPTIONS[draft.autonomy]}</p>
            </Card>

            <Card className="stack-4">
              <div className="stack-1">
                <h2>Commitment rules</h2>
                <p className="muted">Money and Commitments can never be set to Allow.</p>
              </div>
              {([
                { key: 'money', label: 'Money (prices, discounts)' },
                { key: 'commitments', label: 'Commitments (deadlines, guarantees)' },
                { key: 'non_question', label: 'Non-question messages' },
              ] as const).map(({ key, label }) => (
                <div className="question-row" key={key}>
                  <div className="stack-1">
                    <strong>{label}</strong>
                    {validationErrors[key] && (
                      <span role="alert" style={{ color: 'var(--missing)' }}>{validationErrors[key]}</span>
                    )}
                  </div>
                  <SegmentedControl
                    label={label}
                    value={draft.rules[key]}
                    options={[...(key === 'non_question' ? RULE_OPTIONS : LOCKED_RULE_OPTIONS)]}
                    onChange={(value) => {
                      if (key === 'non_question') {
                        updatePolicy((current) => ({
                          ...current,
                          rules: { ...current.rules, non_question: value },
                        }), key);
                      } else if (value !== 'allow') {
                        updatePolicy((current) => ({
                          ...current,
                          rules: { ...current.rules, [key]: value },
                        }), key);
                      }
                    }}
                  />
                </div>
              ))}
            </Card>

            <Card className="stack-4">
              <div className="stack-1">
                <h2>Question bank</h2>
                <p className="muted">Default: ask only what the brief is missing.</p>
              </div>
              {POLICY_QUESTION_FIELDS.map(({ key, label }) => (
                <div className="question-row" key={key}>
                  <strong>{label}</strong>
                  <SegmentedControl
                    label={label}
                    value={draft.question_bank[key]}
                    options={[...QUESTION_OPTIONS]}
                    onChange={(value) => setQuestionMode(key, value)}
                  />
                </div>
              ))}
            </Card>

          </div>

          <div className="stack-4">
            <Card className="stack-4">
              <div className="row-between">
                <h2>Policy tester</h2>
                <Badge tone={dirty ? 'unclear' : 'neutral'}>
                  {dirty ? 'Testing unsaved policy' : 'Testing saved policy'}
                </Badge>
              </div>
              <Select
                id="tester-channel"
                label="Channel"
                value={testChannel}
                onChange={(event) => setTestChannel(event.target.value as ChannelId)}
              >
                <option value="gmail">Gmail</option>
                <option value="whatsapp">WhatsApp</option>
              </Select>
              <Textarea
                id="tester-message"
                label="Message to test"
                value={testMessage}
                onChange={(event) => setTestMessage(event.target.value)}
              />
              <div className="stack-2">
                <strong>Examples</strong>
                <div className="row" style={{ flexWrap: 'wrap' }}>
                  {TEST_EXAMPLES.map((example) => (
                    <Button key={example} size="sm" onClick={() => setTestMessage(example)}>
                      {example}
                    </Button>
                  ))}
                </div>
              </div>
              <Button variant="primary" disabled={testing || !testMessage.trim()} onClick={() => void runTest()}>
                {testing ? 'Testing…' : 'Test message'}
              </Button>
              {testError && <Banner tone="danger">{testError}</Banner>}
              {testResult && (
                <div className="stack-3" aria-live="polite">
                  <div className="row">
                    <Badge tone={testResult.verdict === 'pass' ? 'confirmed' : testResult.verdict === 'needs_approval' ? 'unclear' : 'missing'}>
                      {VERDICT_LABELS[testResult.verdict]}
                    </Badge>
                  </div>
                  <div className="stack-1">
                    <strong>Rule</strong>
                    <span>{testResult.rule ?? 'No rule fired'}</span>
                  </div>
                  <div className="stack-1">
                    <strong>Reason</strong>
                    <span>{testResult.reason}</span>
                  </div>
                  {testResult.suggested_rewrite && (
                    <div className="stack-2">
                      <strong>Suggested rewrite</strong>
                      <p>{testResult.suggested_rewrite}</p>
                      <Button size="sm" onClick={() => setTestMessage(testResult.suggested_rewrite ?? '')}>
                        Use rewrite
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </Card>

            <Card className="stack-3">
              <h2>Brief completeness</h2>
              <p>{completeness.filled} of {completeness.total} asked fields filled</p>
              <div
                className="meter"
                role="progressbar"
                aria-label="Brief completeness"
                aria-valuemin={0}
                aria-valuemax={completeness.total}
                aria-valuenow={completeness.filled}
              />
              <p className="muted">No active brief is loaded; the total counts question-bank fields not set to Never.</p>
            </Card>

            <Card className="stack-4">
              <h2>Limits</h2>
              <div className="grid-2">
                <Input
                  id="questions-per-message"
                  label="Questions per message"
                  type="number"
                  min={1}
                  max={5}
                  value={draft.limits.questions_per_message}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (event.target.value && Number.isInteger(value) && value >= 1 && value <= 5) {
                      updatePolicy((current) => ({
                        ...current,
                        limits: { ...current.limits, questions_per_message: value },
                      }));
                    }
                  }}
                />
                <Input
                  id="followups-before-handback"
                  label="Follow-ups before hand-back"
                  type="number"
                  min={0}
                  max={5}
                  value={draft.limits.followups_before_handback}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (event.target.value && Number.isInteger(value) && value >= 0 && value <= 5) {
                      updatePolicy((current) => ({
                        ...current,
                        limits: { ...current.limits, followups_before_handback: value },
                      }));
                    }
                  }}
                />
                <Input
                  id="quiet-hours-start"
                  label="Quiet hours start"
                  type="time"
                  value={draft.limits.quiet_hours.start}
                  onChange={(event) => updatePolicy((current) => ({
                    ...current,
                    limits: { ...current.limits, quiet_hours: { ...current.limits.quiet_hours, start: event.target.value } },
                  }))}
                />
                <Input
                  id="quiet-hours-end"
                  label="Quiet hours end"
                  type="time"
                  value={draft.limits.quiet_hours.end}
                  onChange={(event) => updatePolicy((current) => ({
                    ...current,
                    limits: { ...current.limits, quiet_hours: { ...current.limits.quiet_hours, end: event.target.value } },
                  }))}
                />
              </div>
              <p className="muted">Quiet hours use the client&apos;s timezone.</p>
            </Card>

            <Card className="stack-4">
              <h2>Channels and templates</h2>
              <div className="stack-2">
                <Switch
                  id="channel-gmail"
                  label="Gmail"
                  checked={draft.channels.gmail}
                  onChange={(value) => updatePolicy((current) => ({
                    ...current,
                    channels: { ...current.channels, gmail: value },
                  }))}
                />
                <Switch
                  id="channel-whatsapp"
                  label="WhatsApp"
                  checked={draft.channels.whatsapp}
                  onChange={(value) => updatePolicy((current) => ({
                    ...current,
                    channels: { ...current.channels, whatsapp: value },
                  }))}
                />
              </div>
              <Textarea
                id="template-follow"
                label="Follow-up template (t_follow)"
                value={draft.templates.t_follow}
                onChange={(event) => updatePolicy((current) => ({
                  ...current,
                  templates: { ...current.templates, t_follow: event.target.value },
                }))}
              />
              <Textarea
                id="template-thanks"
                label="Thank-you template (t_thanks)"
                value={draft.templates.t_thanks}
                onChange={(event) => updatePolicy((current) => ({
                  ...current,
                  templates: { ...current.templates, t_thanks: event.target.value },
                }))}
              />
            </Card>

            <Card className="stack-3">
              <div className="row-between">
                <h2>Hard rules</h2>
                <Badge tone="neutral">Always on</Badge>
              </div>
              <ul className="stack-2">
                <li>Never ask for passwords, OTPs, payment or ID details</li>
                <li>Never ask about tech-stack choices</li>
                <li>No jargon for non-technical clients</li>
                <li>Never re-ask an answered question</li>
              </ul>
            </Card>
          </div>
        </div>

        <Card className="stack-4">
              <h2>Policy history</h2>
              {history.length === 0 ? (
                <p className="muted">No saved versions yet.</p>
              ) : (
                <Table headers={['Version', 'Date', 'Author', 'Change summary', 'Actions']}>
                  {[...history].sort((a, b) => b.version - a.version).map((entry) => (
                    <tr key={entry.version}>
                      <td data-label="Version">v{entry.version}</td>
                      <td data-label="Date">{entry.displayDate ?? formatDate(entry.created_at)}</td>
                      <td data-label="Author">{entry.displayAuthor ?? 'You'}</td>
                      <td data-label="Change summary">{entry.summary}</td>
                      <td data-label="Actions">
                        <div className="row" style={{ flexWrap: 'wrap' }}>
                          <Button size="sm" onClick={() => setSelectedDiff(entry.version)}>View diff</Button>
                          <Button
                            size="sm"
                            disabled={restoring !== null}
                            onClick={() => void handleRestore(entry.version)}
                          >
                            {restoring === entry.version ? 'Restoring…' : 'Restore'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </Table>
              )}
              {selectedDiff !== null && (
                <div className="stack-3" aria-live="polite">
                  <div className="row-between">
                    <h3>Changes from v{selectedDiff}</h3>
                    <Button size="sm" onClick={() => setSelectedDiff(null)}>Close diff</Button>
                  </div>
                  {changes.length === 0 ? (
                    <p className="muted">No changed settings found for this version.</p>
                  ) : (
                    <Table headers={['Setting', 'Old value', 'New value']}>
                      {changes.map((change) => (
                        <tr key={change.setting}>
                          <td data-label="Setting">{change.setting}</td>
                          <td data-label="Old value">{change.before}</td>
                          <td data-label="New value">{change.after}</td>
                        </tr>
                      ))}
                    </Table>
                  )}
                </div>
              )}
            </Card>
        </div>
      ) : null}
    </div>
  );
};
