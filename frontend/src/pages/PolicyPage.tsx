import React, { useState } from 'react';
import { CheckIcon, CrossIcon } from '../components/Icons';
import { AccountShell } from '../components/Layout';
import { SectionHeader, Toggle } from '../components/ui';
import type { PolicySettings } from '../data/johnDoeData';
import { evaluatePolicyText, useApp } from '../store/appStore';

const TEST_EXAMPLES = [
  { label: 'Domain?', text: 'Do you already own a domain name for the website?' },
  { label: 'Price', text: 'I can build the full website for INR 25,000.' },
  { label: 'Promise', text: 'We guarantee 100% uptime and legal compliance.' },
  { label: 'Discount', text: 'I can give you a 20% discount if you confirm today.' },
];

export const PolicyPage: React.FC = () => {
  const { workspace, updatePolicy, showToast } = useApp();
  const [draft, setDraft] = useState<PolicySettings>(workspace.policy);
  const [testText, setTestText] = useState('');
  const [testResult, setTestResult] = useState<{ allowed: boolean; rule: string | null } | null>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(workspace.policy);

  const handleSave = () => {
    updatePolicy(draft);
    showToast('Policy saved');
  };

  const handleDiscard = () => {
    setDraft(workspace.policy);
  };

  const runTest = (msg = testText) => {
    setTestResult(evaluatePolicyText(msg, draft));
  };

  return (
    <AccountShell title="Policy">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="split-7-5">
          {/* Left: Rules */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card">
              <SectionHeader label="Sending" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Draft questions</span>
                  <Toggle checked={draft.draftQuestions} onChange={(v) => setDraft({ ...draft, draftQuestions: v })} label="Draft questions" />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Send messages</span>
                  <Toggle checked={draft.sendMessages} onChange={(v) => setDraft({ ...draft, sendMessages: v })} label="Send messages" />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
                  <span>Require approval</span>
                  <strong style={{ color: 'var(--accent-strong)' }}>Always on</strong>
                </div>
              </div>
            </div>

            <div className="card">
              <SectionHeader label="Block rules" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {(
                  [
                    ['blockPrices', 'Block prices'],
                    ['blockDiscounts', 'Block discounts'],
                    ['blockLegal', 'Block legal promises'],
                    ['blockDates', 'Block unconfirmed dates'],
                    ['blockQuestions', 'Block questions'],
                  ] as const
                ).map(([key, label]) => (
                  <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>{label}</span>
                    <Toggle checked={draft[key]} onChange={(v) => setDraft({ ...draft, [key]: v })} label={label} />
                  </div>
                ))}
              </div>
            </div>

            <div className="card">
              <SectionHeader label="Limits" />
              <div className="grid-2">
                <div className="field">
                  <label className="field__label" htmlFor="pol-max-q">Max questions</label>
                  <input
                    id="pol-max-q"
                    className="input"
                    type="number"
                    min={1}
                    max={10}
                    value={draft.maxQuestions}
                    onChange={(e) => setDraft({ ...draft, maxQuestions: Number(e.target.value) || 5 })}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="pol-per-day">Per day</label>
                  <input
                    id="pol-per-day"
                    className="input"
                    type="number"
                    min={1}
                    max={20}
                    value={draft.perDay}
                    onChange={(e) => setDraft({ ...draft, perDay: Number(e.target.value) || 3 })}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="pol-q-start">Quiet hours start</label>
                  <input
                    id="pol-q-start"
                    className="input"
                    value={draft.quietStart}
                    onChange={(e) => setDraft({ ...draft, quietStart: e.target.value })}
                  />
                </div>
                <div className="field">
                  <label className="field__label" htmlFor="pol-q-end">Quiet hours end</label>
                  <input
                    id="pol-q-end"
                    className="input"
                    value={draft.quietEnd}
                    onChange={(e) => setDraft({ ...draft, quietEnd: e.target.value })}
                  />
                </div>
              </div>
            </div>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <SectionHeader label="Templates" />
              {(
                [
                  ['followup', 'Follow-up on questions'],
                  ['thanks', 'Thanks for the reply'],
                  ['delay', 'Delay notice'],
                  ['scope', 'Scope reminder'],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="field">
                  <label className="field__label" htmlFor={`tpl-${key}`}>{label}</label>
                  <textarea
                    id={`tpl-${key}`}
                    className="textarea"
                    rows={2}
                    value={draft.templates[key]}
                    onChange={(e) => setDraft({ ...draft, templates: { ...draft.templates, [key]: e.target.value } })}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Right: Test a message */}
          <div className="card sticky-col policy-tester" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <SectionHeader label="Test a message" />
            <textarea
              className="textarea"
              rows={4}
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              placeholder="Type a message..."
              aria-label="Message to test"
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {TEST_EXAMPLES.map((ex) => (
                <button
                  key={ex.label}
                  type="button"
                  className="btn btn--outline btn--sm"
                  onClick={() => {
                    setTestText(ex.text);
                    runTest(ex.text);
                  }}
                >
                  {ex.label}
                </button>
              ))}
            </div>
            <button type="button" className="btn btn--main" disabled={!testText.trim()} onClick={() => runTest()}>
              Test message
            </button>

            {testResult && (
              <div
                style={{
                  padding: 12,
                  background: testResult.allowed ? 'var(--ok-bg)' : 'var(--bad-bg)',
                  border: `1px solid ${testResult.allowed ? 'var(--ok)' : 'var(--bad)'}`,
                  color: testResult.allowed ? 'var(--ok-text)' : 'var(--bad-text)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                  {testResult.allowed ? <CheckIcon size={16} color="var(--ok)" /> : <CrossIcon size={16} color="var(--bad)" />}
                  <span>Result: {testResult.allowed ? 'Allowed' : 'Blocked'}</span>
                </div>
                {testResult.rule && <div className="t-meta" style={{ color: 'inherit' }}>Rule: {testResult.rule}</div>}
              </div>
            )}
          </div>
        </div>

        {dirty && (
          <div className="sticky-footer">
            <strong>Unsaved changes</strong>
            <div style={{ display: 'flex', gap: 10 }}>
              <button type="button" className="btn btn--outline" onClick={handleDiscard}>Discard</button>
              <button type="button" className="btn btn--main" onClick={handleSave}>Save policy</button>
            </div>
          </div>
        )}

        <style>{`
          @media (max-width: 1023px) {
            .policy-tester { order: -1; }
          }
        `}</style>
      </div>
    </AccountShell>
  );
};
