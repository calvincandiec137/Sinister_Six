import React, { useMemo, useState } from 'react';
import type { Channel } from '../types/ui';
import { useDemo } from '../store/demoStore';
import { maskText } from '../shield/mask';
import { Badge } from '../components/Badge';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Textarea } from '../components/Field';
import { ConfirmModal, Modal } from '../components/Modal';
import { Switch } from '../components/Switch';
import { Table } from '../components/Table';
import { CheckIcon, LockIcon } from '../components/Icons';
import { PageHeader } from '../components/Layout';
import { useHealth } from '../api/useHealth';
import { GmailIntegrationPanel } from '../components/GmailIntegrationPanel';
import { JudgeTip } from '../components/JudgeTip';
import { getDict } from '../i18n/translations';

const FLOW = [
  { title: 'Client message', body: 'You paste or pick a message. It is saved on your BriefReady server.' },
  { title: 'Privacy Shield', body: 'The server replaces names, emails, phones, links and handles with placeholders.' },
  { title: 'Groq or rules', body: 'AI mode sends only the masked text to Groq. Rules-only mode stays on the server.' },
  { title: 'Evidence check', body: 'Code keeps only exact quotes and decides Confirmed or Unclear.' },
  { title: 'Your review', body: 'Nothing changes the brief or reaches the client without your action.' },
];

const GUARDRAILS = [
  'Client text is treated as data, never as instructions.',
  'Every requirement needs an exact quote from the client (Evidence Lock).',
  'Code, not the AI, decides every status and every scope severity.',
  'Reply updates and scope changes wait for you to apply them.',
  'The brief holds only confirmed or edited information.',
  'Gmail replies can be sent only after you review the exact recipient and message, then click Send. Demo channels remain simulated.',
];

/** Real AI provider status from GET /api/health. Secrets are never returned by the API. */
const AiProviderCard: React.FC = () => {
  const { health, error, refresh } = useHealth();
  const ai = health?.ai;
  return (
    <Card className="stack-3">
      <div className="row-between">
        <h2>AI provider</h2>
        <Button size="sm" onClick={() => refresh(true)}>Refresh status</Button>
      </div>
      {error && <Banner tone="danger"><strong>Server unreachable.</strong> Start the backend, then refresh.</Banner>}
      {!error && !ai && <p className="subtle">Checking…</p>}
      {ai && (
        <div className="grid-stats">
          <div className="stat-card">
            <span className="stat-label">Mode</span>
            <span className="row-tight strong"><span className={`status-dot ${ai.mode === 'ai' ? (ai.last_error ? 'warn' : 'ok') : 'warn'}`} />
              {ai.mode === 'ai' ? 'AI mode' : 'Rules-only mode'}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Provider and model</span>
            <span className="strong mono">{ai.mode === 'ai' ? `${ai.provider === 'groq' ? 'Groq' : ai.provider} · ${ai.model}` : 'None'}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">Structured output</span>
            <span className="strong">{ai.output_mode === 'strict' ? 'Strict JSON schema' : ai.output_mode ?? 'Not in use'}</span>
          </div>
          <div className="stat-card">
            <span className="stat-label">API key</span>
            <span className="strong">{ai.mode === 'ai' ? 'Configured on the server' : 'Not configured'}</span>
            <span className="stat-hint">Keys are never shown in the app.</span>
          </div>
        </div>
      )}
      {ai?.mode !== 'ai' && ai && (
        <Banner tone="warning"><span><strong>Rules-only fallback is active.</strong> {ai.reason} Analysis, reply matching and scope checks
          still work with deterministic rules; drafts use the plain template.</span></Banner>
      )}
      {ai?.mode === 'ai' && ai.last_error && (
        <Banner tone="warning"><span><strong>Last AI call failed:</strong> {ai.last_error}</span></Banner>
      )}
      {ai?.mode === 'ai' && !ai.last_error && (
        <p className="subtle">If an AI call fails, your input is saved and you can retry or switch to rules-only for that step.</p>
      )}
    </Card>
  );
};

export const SecurityScreen: React.FC = () => {
  const { state, dispatch, showToast, lang } = useDemo();
  const dict = getDict(lang);
  const [connectModalChannel, setConnectModalChannel] = useState<Channel | null>(null);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [auditFilter, setAuditFilter] = useState<'All' | 'Approved' | 'Blocked'>('All');
  const [shieldInput, setShieldInput] = useState(
    'Mail rohan.demo@example.com or +91 00000 00002, see https://example.com or @salon_pune. Budget INR 25,000 by 1 March.'
  );

  const shieldResult = useMemo(
    () => maskText(shieldInput, state.policy.mask),
    [shieldInput, state.policy.mask]
  );

  const filteredAudit = useMemo(() => {
    if (auditFilter === 'All') return state.audit;
    return state.audit.filter((a) => a.result === auditFilter);
  }, [state.audit, auditFilter]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state.audit, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'briefready-audit.json';
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported JSON');
  };

  return (
    <div className="stack-5">
      <PageHeader
        eyebrow={dict.settings}
        title={dict.securityTitle}
        subtitle={dict.securitySub}
      />
      <JudgeTip tipKey="tip_security" />

      <div className="doc-layout">
        <nav className="doc-index" aria-label="On this page">
          <a href="#ai">AI provider</a>
          <a href="#flow">How a message is processed</a>
          <a href="#shield">Privacy Shield</a>
          <a href="#guardrails">Guardrails</a>
          <a href="#kill">Kill switch (demo)</a>
          <a href="#connections">Messaging connections</a>
          <a href="#audit">Demo audit log</a>
          <a href="#data">Demo data</a>
        </nav>
        <div className="stack-5" style={{ minWidth: 0 }}>
          <div className="group-head">
            <strong className="strong">How BriefReady really works</strong>
            <Badge tone="violet">Real · server-side</Badge>
          </div>
          <div id="ai" style={{ scrollMarginTop: 16 }}>
          <AiProviderCard />
          </div>
          <div id="flow" style={{ scrollMarginTop: 16 }}>
          {/* Data flow (accurate to the real backend) */}
          <Card className="stack-4">
            <h2>How a client message is processed</h2>
            <div className="flow-grid">
              {FLOW.map((f, i) => (
                <div key={f.title} className="stat-card" style={{ gap: 6 }}>
                  <span className="row-tight"><span className="number-square" style={{ width: 24, height: 24, fontSize: 12 }}>{i + 1}</span>
                    <strong className="strong">{f.title}</strong></span>
                  <span className="subtle">{f.body}</span>
                </div>
              ))}
            </div>
            <p className="muted" style={{ fontSize: 14 }}>
              The original text and the placeholder map stay on your BriefReady server. They are never sent to the AI.
              Masking is best effort: unusual formats and organisation names may not be detected.
            </p>
          </Card>
    
          </div>
          <div id="shield" style={{ scrollMarginTop: 16 }}>
          {/* 4. Privacy Shield */}
          <Card className="stack-4">
            <div className="row-between">
              <h2>Privacy Shield preview</h2>
              <Badge tone="violet"><LockIcon size={12} /> Always on for AI calls</Badge>
            </div>
            <p className="muted" style={{ fontSize: 14 }}>
              The server always masks emails, phone numbers, links, handles and the client’s name before any AI call.
              These switches only control this in-browser preview and the simulated inbox.
            </p>
            <div className="row">
              <Switch
                id="mask-email"
                label="Mask emails"
                checked={state.policy.mask.email}
                onChange={(v) =>
                  dispatch({
                    type: 'SAVE_POLICY',
                    policy: { ...state.policy, mask: { ...state.policy.mask, email: v } },
                    summary: `mask.email: ${v}`,
                  })
                }
              />
              <Switch
                id="mask-phone"
                label="Mask phones"
                checked={state.policy.mask.phone}
                onChange={(v) =>
                  dispatch({
                    type: 'SAVE_POLICY',
                    policy: { ...state.policy, mask: { ...state.policy.mask, phone: v } },
                    summary: `mask.phone: ${v}`,
                  })
                }
              />
              <Switch
                id="mask-link"
                label="Mask links"
                checked={state.policy.mask.link}
                onChange={(v) =>
                  dispatch({
                    type: 'SAVE_POLICY',
                    policy: { ...state.policy, mask: { ...state.policy.mask, link: v } },
                    summary: `mask.link: ${v}`,
                  })
                }
              />
              <Switch
                id="mask-handle"
                label="Mask handles"
                checked={state.policy.mask.handle}
                onChange={(v) =>
                  dispatch({
                    type: 'SAVE_POLICY',
                    policy: { ...state.policy, mask: { ...state.policy.mask, handle: v } },
                    summary: `mask.handle: ${v}`,
                  })
                }
              />
            </div>
    
            <div className="grid-2">
              <Textarea
                id="shield-try-input"
                label="Before (try it)"
                value={shieldInput}
                onChange={(e) => setShieldInput(e.target.value)}
              />
              <div className="stack-1">
                <span className="br-label">After ({shieldResult.summary})</span>
                <div className="quote-box">{shieldResult.masked}</div>
              </div>
            </div>
          </Card>
    
          </div>
          <div id="guardrails" style={{ scrollMarginTop: 16 }}>
          {/* 5. Guardrails that cannot be turned off */}
          <Card className="stack-2">
            <h2>Guardrails that cannot be turned off</h2>
            <ul className="check-list">
              {GUARDRAILS.map((g) => <li key={g}><span className="tick"><CheckIcon /></span>{g}</li>)}
            </ul>
          </Card>
    
          </div>

          <div className="group-head simulated">
            <strong className="strong">Simulated in this demo</strong>
            <Badge tone="neutral">Simulated · browser only</Badge>
          </div>
          <div id="kill" style={{ scrollMarginTop: 16 }}>
          {/* 1. Kill switch */}
          <Card className="stack-3">
            <div className="row-between"><h2>Kill switch</h2><Badge tone="neutral">Simulated</Badge></div>
            <Switch
              id="sec-kill-switch"
              label="Pause all messaging"
              checked={state.killSwitch}
              onChange={(v) => {
                dispatch({ type: 'SET_KILL_SWITCH', value: v });
                showToast(v ? 'Paused all messaging' : 'Resumed messaging');
              }}
            />
            <p className="muted" style={{ fontSize: 14 }}>
              When on, a red banner appears on every page and nothing can be read or sent.
            </p>
          </Card>
    
          </div>
          <div id="connections" style={{ scrollMarginTop: 16 }}>
          {/* 2. Connections */}
          <section className="stack-3">
            <div className="row-between">
              <h2>Messaging connections</h2>
              <span className="subtle">Gmail connects to the backend. WhatsApp is still simulated.</span>
            </div>
            <GmailIntegrationPanel />
            <div className="grid-2">
              {(['whatsapp'] as const).map((ch) => {
                const conn = state.connectors[ch];
                return (
                  <Card key={ch} className="stack-3">
                    <div className="row-between">
                      <div className="row">
                        <h3>{conn.name}</h3>
                        <Badge tone="violet">Simulated</Badge>
                      </div>
                      <Badge tone={conn.connected ? 'confirmed' : 'missing'}>
                        {conn.connected ? 'Connected' : 'Disconnected'}
                      </Badge>
                    </div>
    
                    <p className="mono">{conn.account}</p>
    
                    <div className="stack-2">
                      <Switch
                        id={`conn-${ch}-read`}
                        label="read_messages"
                        checked={conn.tools.read_messages}
                        disabled={!conn.connected}
                        disabledReason={!conn.connected ? 'Connect channel first.' : undefined}
                        onChange={(v) =>
                          dispatch({ type: 'SET_CONNECTOR_TOOL', channel: ch, tool: 'read_messages', value: v })
                        }
                      />
                      <Switch
                        id={`conn-${ch}-send`}
                        label="send_message"
                        checked={conn.tools.send_message}
                        disabled={!conn.connected}
                        disabledReason={!conn.connected ? 'Connect channel first.' : undefined}
                        onChange={(v) =>
                          dispatch({ type: 'SET_CONNECTOR_TOOL', channel: ch, tool: 'send_message', value: v })
                        }
                      />
                    </div>
    
                    <div className="row">
                      {conn.connected ? (
                        <Button
                          onClick={() => {
                            dispatch({ type: 'SET_CONNECTOR_CONNECTED', channel: ch, connected: false });
                            showToast(`Disconnected ${conn.name}`);
                          }}
                        >
                          Disconnect
                        </Button>
                      ) : (
                        <Button variant="primary" onClick={() => setConnectModalChannel(ch)}>
                          Connect
                        </Button>
                      )}
                      <Button
                        disabled={!conn.connected}
                        onClick={() => showToast(`${conn.name} connection OK (simulated)`)}
                      >
                        Test connection
                      </Button>
                    </div>
    
                    {ch === 'whatsapp' && (
                      <p className="muted" style={{ fontSize: 13 }}>
                        A real connection needs the WhatsApp Business Platform. Not part of this demo.
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>
          </section>
    
          </div>
          <div id="audit" style={{ scrollMarginTop: 16 }}>
          {/* 6. Audit log */}
          <Card className="stack-4">
            <div className="row-between">
              <div className="stack-1">
                <h2>Audit log</h2>
                <span className="subtle">Simulated inbox sends in this browser. Each project’s real history is in its Timeline tab.</span>
              </div>
              <div className="row">
                {(['All', 'Approved', 'Blocked'] as const).map((f) => (
                  <Button
                    key={f}
                    size="sm"
                    variant={auditFilter === f ? 'primary' : 'secondary'}
                    onClick={() => setAuditFilter(f)}
                  >
                    {f}
                  </Button>
                ))}
                <Button size="sm" onClick={handleExportJson}>
                  Export JSON
                </Button>
              </div>
            </div>
    
            {filteredAudit.length === 0 ? (
              <EmptyState title="No audit entries" body="No entries match this filter." />
            ) : (
              <Table headers={['Time', 'Action', 'Client', 'Channel', 'Result']}>
                {filteredAudit.map((entry) => (
                  <tr key={entry.id}>
                    <td data-label="Time">{entry.time}</td>
                    <td data-label="Action">{entry.action}</td>
                    <td data-label="Client">{entry.client}</td>
                    <td data-label="Channel">{entry.channel}</td>
                    <td data-label="Result">
                      <Badge tone={entry.result === 'Approved' ? 'confirmed' : 'missing'}>
                        {entry.result}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </Table>
            )}
          </Card>
    
          </div>
          <div id="data" style={{ scrollMarginTop: 16 }}>
          {/* 7. Data */}
          <Card className="stack-3">
            <h2>Data</h2>
            <div>
              <Button variant="danger" onClick={() => setClearModalOpen(true)}>
                Clear all demo data
              </Button>
            </div>
          </Card>
    
          </div>
        </div>
      </div>

      <Modal
        open={connectModalChannel !== null}
        title={connectModalChannel === 'gmail' ? 'Connect Gmail' : 'Connect WhatsApp'}
        onClose={() => setConnectModalChannel(null)}
        footer={
          <>
            <Button
              variant="primary"
              onClick={() => {
                if (connectModalChannel) {
                  dispatch({
                    type: 'SET_CONNECTOR_CONNECTED',
                    channel: connectModalChannel,
                    connected: true,
                  });
                  showToast(
                    `Connected ${connectModalChannel === 'gmail' ? 'Gmail' : 'WhatsApp'}`
                  );
                }
                setConnectModalChannel(null);
              }}
            >
              Allow (simulated)
            </Button>
            <Button onClick={() => setConnectModalChannel(null)}>Cancel</Button>
          </>
        }
      >
        <div className="stack-2">
          <p>This simulated connection requests permission to:</p>
          <ul>
            <li>Read incoming client messages (`read_messages`)</li>
            <li>Send approved replies (`send_message`)</li>
          </ul>
        </div>
      </Modal>

      <ConfirmModal
        open={clearModalOpen}
        title="Clear all demo data?"
        message="This removes the simulated threads, sample clients and demo audit entries in this browser session. Projects saved on the server are not affected. Restore defaults anytime with Reset demo."
        confirmLabel="Clear all demo data"
        danger={true}
        onConfirm={() => {
          dispatch({ type: 'CLEAR_ALL_DATA' });
          setClearModalOpen(false);
          showToast('Cleared all demo data');
        }}
        onCancel={() => setClearModalOpen(false)}
      />
    </div>
  );
};
