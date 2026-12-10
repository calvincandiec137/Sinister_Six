import React, { useMemo, useState } from 'react';
import type { Channel, Policy } from '../types/ui';
import { useDemo } from '../store/demoStore';
import { STRINGS } from '../copy/strings';
import { check, type PolicyCheckResult } from '../policy/check';
import { Badge } from '../components/Badge';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { PageHeader } from '../components/Layout';
import { Input, Select, Textarea } from '../components/Field';
import { Switch } from '../components/Switch';
import { Table } from '../components/Table';

const TEST_EXAMPLES = [
  'Do you already have a domain?',
  'I can do it for INR 15,000.',
  'I guarantee it will be live in 2 weeks.',
  'Can I offer you a 10% off?',
];

function diffPolicyFields(prev: Policy, next: Policy): string {
  const changed: string[] = [];
  if (prev.actions.read !== next.actions.read) changed.push('actions.read');
  if (prev.actions.draft !== next.actions.draft) changed.push('actions.draft');
  if (prev.actions.send !== next.actions.send) changed.push('actions.send');
  if (prev.block.price !== next.block.price) changed.push('block.price');
  if (prev.block.discount !== next.block.discount) changed.push('block.discount');
  if (prev.block.legal_promise !== next.block.legal_promise) changed.push('block.legal_promise');
  if (prev.block.unconfirmed_deadline !== next.block.unconfirmed_deadline) changed.push('block.unconfirmed_deadline');
  if (prev.questions_only !== next.questions_only) changed.push('questions_only');
  if (prev.max_questions !== next.max_questions) changed.push(`max_questions ${prev.max_questions} -> ${next.max_questions}`);
  if (prev.max_messages_per_client_per_day !== next.max_messages_per_client_per_day) changed.push('daily limit');
  if (prev.quiet_hours.start !== next.quiet_hours.start || prev.quiet_hours.end !== next.quiet_hours.end) {
    changed.push(`quiet_hours ${next.quiet_hours.start}-${next.quiet_hours.end}`);
  }
  if (prev.channels.gmail !== next.channels.gmail) changed.push('channels.gmail');
  if (prev.channels.whatsapp !== next.channels.whatsapp) changed.push('channels.whatsapp');
  if (prev.tone !== next.tone) changed.push(`tone: ${next.tone}`);
  if (prev.language !== next.language) changed.push(`language: ${next.language}`);
  return changed.length > 0 ? changed.join(', ') : 'Updated settings';
}

export const PolicyScreen: React.FC = () => {
  const { state, dispatch, showToast } = useDemo();

  const [draft, setDraft] = useState<Policy>(() => structuredClone(state.policy));
  const [testChannel, setTestChannel] = useState<Channel>('whatsapp');
  const [testText, setTestText] = useState(TEST_EXAMPLES[0]);
  const [testResult, setTestResult] = useState<PolicyCheckResult | null>(null);

  const hasDraftChanges = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(state.policy),
    [draft, state.policy]
  );

  const activePolicyForTester = hasDraftChanges ? draft : state.policy;

  const runTest = (msgText: string) => {
    const res = check(
      msgText,
      {
        channel: testChannel,
        connector: state.connectors[testChannel],
        killSwitch: state.killSwitch,
        sentTodayCount: 0,
        templates: state.templates,
      },
      activePolicyForTester
    );
    setTestResult(res);
  };

  const handleSave = () => {
    const summary = diffPolicyFields(state.policy, draft);
    dispatch({ type: 'SAVE_POLICY', policy: draft, summary });
    setDraft((d) => ({ ...d, version: state.policy.version + 1 }));
    showToast('Saved policy');
  };

  const handleDiscard = () => {
    setDraft(structuredClone(state.policy));
    showToast('Discarded changes');
  };

  return (
    <div className="stack-5">
      <PageHeader
        eyebrow="Settings"
        title={STRINGS.policy.title}
        subtitle={STRINGS.policy.subtitle}
      />
      <Banner tone="info">
        <span>
          <strong>Where these rules apply.</strong> This page configures the send checks for the simulated inbox and the tester, in your browser.
          Drafts made in a project are always checked on the server with fixed rules: at most 5 questions, and no prices, discounts,
          legal promises, unconfirmed deadlines, links or email addresses. Changes here do not change the server’s checks.
        </span>
      </Banner>

      <div className="policy-grid">
        <div className="stack-5">
          <Card className="stack-4">
            <div className="row-between">
              <h2>Rules (v{state.policy.version})</h2>
              {hasDraftChanges && <Badge tone="unclear">Draft changes</Badge>}
            </div>

            <div className="stack-2">
              <h3>Actions</h3>
              <Switch
                id="pol-read"
                label="Read messages"
                checked={draft.actions.read}
                onChange={(v) => setDraft({ ...draft, actions: { ...draft.actions, read: v } })}
              />
              <Switch
                id="pol-draft"
                label="Draft questions"
                checked={draft.actions.draft}
                onChange={(v) => setDraft({ ...draft, actions: { ...draft.actions, draft: v } })}
              />
              <Switch
                id="pol-send"
                label="Send messages"
                checked={draft.actions.send}
                onChange={(v) => setDraft({ ...draft, actions: { ...draft.actions, send: v } })}
              />
              <Switch
                id="pol-approval"
                label="Require approval"
                checked={true}
                disabled={true}
                disabledReason="Always on in this demo."
                onChange={() => {}}
              />
            </div>

            <div className="stack-2">
              <h3>Block rules</h3>
              <Switch
                id="pol-block-price"
                label="Block prices"
                checked={draft.block.price}
                onChange={(v) => setDraft({ ...draft, block: { ...draft.block, price: v } })}
              />
              <Switch
                id="pol-block-discount"
                label="Block discounts"
                checked={draft.block.discount}
                onChange={(v) => setDraft({ ...draft, block: { ...draft.block, discount: v } })}
              />
              <Switch
                id="pol-block-legal"
                label="Block legal promises"
                checked={draft.block.legal_promise}
                onChange={(v) => setDraft({ ...draft, block: { ...draft.block, legal_promise: v } })}
              />
              <Switch
                id="pol-block-deadline"
                label="Block unconfirmed deadlines"
                checked={draft.block.unconfirmed_deadline}
                onChange={(v) =>
                  setDraft({ ...draft, block: { ...draft.block, unconfirmed_deadline: v } })
                }
              />
              <Switch
                id="pol-questions-only"
                label="Questions only"
                checked={draft.questions_only}
                onChange={(v) => setDraft({ ...draft, questions_only: v })}
              />
            </div>

            <div className="grid-2">
              <Input
                id="pol-max-q"
                label="Max questions"
                type="number"
                min={1}
                max={12}
                value={draft.max_questions}
                onChange={(e) =>
                  setDraft({ ...draft, max_questions: Math.max(1, Number(e.target.value) || 1) })
                }
              />
              <Input
                id="pol-daily-limit"
                label="Max messages per client per day"
                type="number"
                min={1}
                max={20}
                value={draft.max_messages_per_client_per_day}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    max_messages_per_client_per_day: Math.max(1, Number(e.target.value) || 1),
                  })
                }
              />
              <Input
                id="pol-quiet-start"
                label="Quiet hours start"
                type="time"
                value={draft.quiet_hours.start}
                onChange={(e) =>
                  setDraft({ ...draft, quiet_hours: { ...draft.quiet_hours, start: e.target.value } })
                }
              />
              <Input
                id="pol-quiet-end"
                label="Quiet hours end"
                type="time"
                value={draft.quiet_hours.end}
                onChange={(e) =>
                  setDraft({ ...draft, quiet_hours: { ...draft.quiet_hours, end: e.target.value } })
                }
              />
            </div>

            <div className="stack-2">
              <h3>Channels</h3>
              <Switch
                id="pol-ch-gmail"
                label="Gmail"
                checked={draft.channels.gmail}
                onChange={(v) => setDraft({ ...draft, channels: { ...draft.channels, gmail: v } })}
              />
              <Switch
                id="pol-ch-wa"
                label="WhatsApp"
                checked={draft.channels.whatsapp}
                onChange={(v) => setDraft({ ...draft, channels: { ...draft.channels, whatsapp: v } })}
              />
            </div>

            <div className="row">
              <Button variant="primary" disabled={!hasDraftChanges} onClick={handleSave}>
                Save policy
              </Button>
              <Button disabled={!hasDraftChanges} onClick={handleDiscard}>
                Discard changes
              </Button>
              {!hasDraftChanges && (
                <span className="muted" style={{ fontSize: 13 }}>
                  No unsaved changes.
                </span>
              )}
            </div>
          </Card>

          <Card className="stack-3">
            <h2>Templates</h2>
            {state.templates.map((tpl) => (
              <Textarea
                key={tpl.id}
                id={`tpl-${tpl.id}`}
                label={`${tpl.label} (${tpl.id})`}
                value={tpl.text}
                onChange={(e) => dispatch({ type: 'UPDATE_TEMPLATE', id: tpl.id, text: e.target.value })}
              />
            ))}
          </Card>

          <Card className="stack-3">
            <h2>Policy history</h2>
            <Table headers={['Version', 'Date', 'Author', 'Changes', 'Action']}>
              {state.policyHistory.map((h) => (
                <tr key={h.version}>
                  <td data-label="Version">v{h.version}</td>
                  <td data-label="Date">{h.date}</td>
                  <td data-label="Author">{h.author}</td>
                  <td data-label="Changes">{h.summary}</td>
                  <td data-label="Action">
                    <Button
                      size="sm"
                      onClick={() => {
                        setDraft(structuredClone(h.policy));
                        showToast(`Loaded v${h.version} as draft`);
                      }}
                    >
                      Restore
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>

        <div className="stack-4">
          <Card className="stack-4">
            <div className="row-between">
              <h2>Policy tester</h2>
              <Badge tone={hasDraftChanges ? 'unclear' : 'confirmed'}>
                {hasDraftChanges ? 'Testing draft' : 'Testing saved policy'}
              </Badge>
            </div>

            <Select
              id="tester-channel"
              label="Channel"
              value={testChannel}
              onChange={(e) => setTestChannel(e.target.value as Channel)}
            >
              <option value="whatsapp">WhatsApp</option>
              <option value="gmail">Gmail</option>
            </Select>

            <Textarea
              id="tester-message"
              label="Message to test"
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
            />

            <div className="stack-2">
              <span style={{ fontWeight: 700, fontSize: 14 }}>Examples</span>
              <div className="stack-2">
                {TEST_EXAMPLES.map((ex) => (
                  <Button
                    key={ex}
                    size="sm"
                    onClick={() => {
                      setTestText(ex);
                      runTest(ex);
                    }}
                  >
                    {ex}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <Button onClick={() => runTest(testText)}>Test message</Button>
            </div>

            {testResult && (
              <div className="stack-3" aria-live="polite">
                <Banner tone={testResult.allowed ? 'info' : 'danger'}>
                  <strong>{testResult.allowed ? 'Allowed' : 'Blocked'}</strong>
                  {!testResult.allowed && (
                    <span>
                      {' '}
                      (
                      {testResult.results
                        .filter((r) => !r.pass)
                        .map((r) => r.rule.split(' ')[0])
                        .join(', ')}
                      )
                    </span>
                  )}
                </Banner>

                <Table headers={['Rule', 'Result', 'Reason']}>
                  {testResult.results.map((r) => (
                    <tr key={r.rule}>
                      <td data-label="Rule">{r.rule}</td>
                      <td data-label="Result">
                        <Badge tone={r.pass ? 'confirmed' : 'missing'}>
                          {r.pass ? 'Allowed' : 'Blocked'}
                        </Badge>
                      </td>
                      <td data-label="Reason">{r.reason}</td>
                    </tr>
                  ))}
                </Table>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};
