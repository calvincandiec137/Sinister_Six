import React, { useState } from 'react';
import { CheckIcon } from '../components/Icons';
import { AccountShell } from '../components/Layout';
import { Modal, SectionHeader, StatusBadge } from '../components/ui';
import { useApp } from '../store/appStore';

export const ConnectionsPage: React.FC = () => {
  const { workspace, updateConnections, addActivityEvent, showToast } = useApp();
  const [connectTarget, setConnectTarget] = useState<'whatsapp' | 'gmail' | null>(null);

  const togglePerm = (channel: 'whatsapp' | 'gmail', key: 'read' | 'draft') => {
    updateConnections((prev) => ({
      ...prev,
      [channel]: { ...prev[channel], [key]: !prev[channel][key] },
    }));
  };

  const handleDisconnect = (channel: 'whatsapp' | 'gmail') => {
    updateConnections((prev) => ({
      ...prev,
      [channel]: { ...prev[channel], connected: false },
    }));
    addActivityEvent(`${channel === 'whatsapp' ? 'WhatsApp' : 'Gmail'} disconnected`);
    showToast(`${channel === 'whatsapp' ? 'WhatsApp' : 'Gmail'} disconnected`);
  };

  const handleAllowConnect = () => {
    if (!connectTarget) return;
    const ch = connectTarget;
    updateConnections((prev) => ({
      ...prev,
      [ch]: { ...prev[ch], connected: true },
    }));
    addActivityEvent(`${ch === 'whatsapp' ? 'WhatsApp' : 'Gmail'} connected`);
    showToast(`${ch === 'whatsapp' ? 'WhatsApp' : 'Gmail'} connected`);
    setConnectTarget(null);
  };

  const renderChannelCard = (key: 'whatsapp' | 'gmail', title: string) => {
    const ch = workspace.connections[key];
    return (
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <h2 className="t-card-title">{title}</h2>
          <StatusBadge kind={ch.connected ? 'connected' : 'disconnected'} />
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36 }}>
            <input type="checkbox" checked={ch.read} onChange={() => togglePerm(key, 'read')} />
            <span>Read messages</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36 }}>
            <input type="checkbox" checked={ch.draft} onChange={() => togglePerm(key, 'draft')} />
            <span>Draft replies</span>
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 36 }}>
            <input type="checkbox" checked={ch.send} disabled />
            <span>Send (Send needs your approval)</span>
          </label>
        </div>

        {ch.connected ? (
          <button type="button" className="btn btn--outline" onClick={() => handleDisconnect(key)}>
            Disconnect
          </button>
        ) : (
          <button type="button" className="btn btn--main" onClick={() => setConnectTarget(key)}>
            Connect
          </button>
        )}
      </div>
    );
  };

  return (
    <AccountShell title="Connections">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="grid-2">
          {renderChannelCard('whatsapp', 'WhatsApp')}
          {renderChannelCard('gmail', 'Gmail')}
        </div>

        <div className="grid-2">
          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <SectionHeader label="Data handling" />
            {[
              'Contact details are hidden before analysis',
              'You approve every message before it is sent',
              'Every quote is checked against the client’s own words',
            ].map((line) => (
              <div key={line} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <CheckIcon size={16} color="var(--ok)" />
                <span>{line}</span>
              </div>
            ))}
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <SectionHeader label="Activity log" />
            {workspace.activityLog.length === 0 ? (
              <p className="t-secondary">No activity yet.</p>
            ) : (
              workspace.activityLog.slice(0, 10).map((item) => (
                <div key={item.id} style={{ display: 'flex', gap: 12, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
                  <span className="t-meta" style={{ minWidth: 58 }}>{item.time}</span>
                  <span>{item.text}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <Modal open={Boolean(connectTarget)} title="Connect channel" onClose={() => setConnectTarget(null)}>
        <p className="t-body" style={{ marginBottom: 20 }}>
          Allow BriefReady to read messages and draft replies? You approve every message before it is sent.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" className="btn btn--outline" onClick={() => setConnectTarget(null)}>Cancel</button>
          <button type="button" className="btn btn--main" onClick={handleAllowConnect}>Allow</button>
        </div>
      </Modal>
    </AccountShell>
  );
};
