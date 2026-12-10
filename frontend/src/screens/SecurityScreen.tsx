import React, { useMemo, useState } from 'react';
import type { Channel } from '../types/ui';
import { useDemo } from '../store/demoStore';
import { STRINGS } from '../copy/strings';
import { maskText } from '../shield/mask';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Textarea } from '../components/Field';
import { ConfirmModal, Modal } from '../components/Modal';
import { Switch } from '../components/Switch';
import { Table } from '../components/Table';

export const SecurityScreen: React.FC = () => {
  const { state, dispatch, showToast } = useDemo();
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
    <div className="stack-6">
      <header className="stack-2">
        <h1>{STRINGS.security.title}</h1>
        <p className="muted">{STRINGS.security.subtitle}</p>
      </header>

      {/* 1. Kill switch */}
      <Card className="stack-3">
        <h2>Kill switch</h2>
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

      {/* 2. Connections */}
      <section className="stack-3">
        <h2>Connections</h2>
        <div className="grid-2">
          {(['gmail', 'whatsapp'] as const).map((ch) => {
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

      {/* 3. What leaves your device */}
      <Card className="stack-3">
        <h2>What leaves your device</h2>
        <div className="row">
          <div className="br-card br-card-sm">Client message</div>
          <span aria-hidden="true">→</span>
          <div className="br-card br-card-sm">Masked on your device</div>
          <span aria-hidden="true">→</span>
          <div className="br-card br-card-sm">AI service</div>
          <span aria-hidden="true">→</span>
          <div className="br-card br-card-sm">Result</div>
        </div>
        <p>
          <strong>In this demo, nothing leaves your browser.</strong>
        </p>
      </Card>

      {/* 4. Privacy Shield */}
      <Card className="stack-4">
        <h2>Privacy Shield</h2>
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

      {/* 5. Guardrails that cannot be turned off */}
      <Card className="stack-2">
        <h2>Guardrails that cannot be turned off</h2>
        <ul>
          <li>Client text is treated as data, never instructions.</li>
          <li>Code decides every status.</li>
          <li>The brief holds only confirmed or edited text.</li>
          <li>Every send needs your approval.</li>
        </ul>
      </Card>

      {/* 6. Audit log */}
      <Card className="stack-4">
        <div className="row-between">
          <h2>Audit log</h2>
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

      {/* 7. Data */}
      <Card className="stack-3">
        <h2>Data</h2>
        <div>
          <Button variant="danger" onClick={() => setClearModalOpen(true)}>
            Clear all demo data
          </Button>
        </div>
      </Card>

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
        message="This removes all briefs, threads, clients, and audit entries in this session. You can restore defaults anytime with Reset demo."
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
