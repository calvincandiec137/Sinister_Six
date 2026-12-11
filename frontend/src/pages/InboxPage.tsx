import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { analyseText } from '../api/client';
import { MissingIcon, ShieldIcon } from '../components/Icons';
import { AccountShell } from '../components/Layout';
import { Drawer, EmptyState, ReadinessBar, SectionHeader, StatusBadge } from '../components/ui';
import { evaluatePolicyText, useApp } from '../store/appStore';

export const InboxPage: React.FC = () => {
  const {
    workspace,
    upsertProjectWorkspace,
    updateClientRecord,
    setActiveClientId,
    addSafetyEvent,
    addActivityEvent,
    showToast,
  } = useApp();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const initialId = searchParams.get('client') || workspace.clients[0]?.id || null;
  const [selectedId, setSelectedId] = useState<string | null>(initialId);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'gmail' | 'whatsapp' | 'unread'>('all');
  const [replyBox, setReplyBox] = useState('');
  const [analysing, setAnalysing] = useState(false);
  const [mobileShowThread, setMobileShowThread] = useState(false);
  const [mobileClientDrawer, setMobileClientDrawer] = useState(false);

  const anyConnected = workspace.connections.whatsapp.connected || workspace.connections.gmail.connected;

  if (!anyConnected && workspace.clients.length === 0) {
    return (
      <AccountShell title="Inbox">
        <EmptyState
          icon={<MissingIcon size={22} />}
          text="No messages yet. Connect WhatsApp or Gmail to read client messages."
          actionLabel="Go to Connections"
          onAction={() => navigate('/connections')}
        />
      </AccountShell>
    );
  }

  if (workspace.clients.length === 0) {
    return (
      <AccountShell title="Inbox">
        <EmptyState icon={<MissingIcon size={22} />} text="No messages yet. New client messages appear here." />
      </AccountShell>
    );
  }

  const filtered = workspace.clients.filter((c) => {
    if (filter === 'gmail' && c.channel !== 'gmail') return false;
    if (filter === 'whatsapp' && c.channel !== 'whatsapp') return false;
    if (filter === 'unread' && c.statusKind !== 'new') return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      if (!c.name.toLowerCase().includes(q) && !c.business.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  const selected = workspace.clients.find((c) => c.id === selectedId) || filtered[0] || workspace.clients[0];

  const handleAnalyseSelected = async () => {
    if (!selected) return;
    const rawText = selected.messages.map((m) => m.text).join('\n');
    setAnalysing(true);
    try {
      const ws = await analyseText({
        text: rawText,
        client_name: selected.name,
        business: selected.business,
        channel: selected.channel,
      });
      upsertProjectWorkspace(selected.id, ws);
      if (ws.analysis.injection_suspected) {
        addSafetyEvent(selected.name, 'Hidden instruction in a client message', 'Ignored', 'Hidden instruction shield');
      }
      addActivityEvent(`${selected.name} message analysed`);
      showToast(`Analysed ${selected.name}`);
    } catch {
      showToast('We could not analyse this message. Try again.');
    } finally {
      setAnalysing(false);
    }
  };

  const handleSendReply = () => {
    const clean = replyBox.trim();
    if (!clean || !selected) return;
    const check = evaluatePolicyText(clean, workspace.policy);
    if (!check.allowed) {
      addSafetyEvent(selected.name, `Blocked in Inbox: ${check.rule}`, 'Blocked', check.rule || 'Policy');
      showToast(`Blocked: ${check.rule}`);
      return;
    }
    const nowTime = new Date().toTimeString().slice(0, 5);
    updateClientRecord(selected.id, (c) => ({
      ...c,
      statusKind: c.readinessConfirmed !== null ? c.statusKind : 'waiting',
      statusText: c.readinessConfirmed !== null ? c.statusText : 'Waiting',
      messages: [...c.messages, { id: `m-${Date.now()}`, sender: 'you', text: clean, time: `11 Dec, ${nowTime}` }],
    }));
    addActivityEvent(`Reply sent to ${selected.name}`);
    setReplyBox('');
    showToast(`Sent to ${selected.name}`);
  };

  const renderClientPane = () =>
    selected && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <SectionHeader label="Client" />
          <div style={{ fontWeight: 700, fontSize: 18 }}>{selected.name}</div>
          <div className="t-secondary">{selected.business} · {selected.channel === 'gmail' ? 'Gmail' : 'WhatsApp'}</div>
        </div>
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
          <SectionHeader label="Brief" />
          {selected.readinessConfirmed === null ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <p className="t-secondary">Not analysed</p>
              <button type="button" className="btn btn--main" disabled={analysing} onClick={handleAnalyseSelected}>
                {analysing ? 'Analysing...' : 'Analyse message'}
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="t-meta">Readiness {selected.readinessConfirmed}/12</div>
              <ReadinessBar confirmed={selected.readinessConfirmed} total={12} />
              <button
                type="button"
                className="btn btn--outline"
                onClick={() => {
                  setActiveClientId(selected.id);
                  navigate(`/project/${selected.id}/review`);
                }}
              >
                Open project →
              </button>
            </div>
          )}
        </div>
      </div>
    );

  return (
    <AccountShell title="Inbox">
      <div className="inbox-grid" style={{ display: 'grid', gridTemplateColumns: '25% 45% 30%', border: '1px solid var(--border)', background: 'var(--surface)', minHeight: 'calc(100vh - 150px)' }}>
        {/* Pane 1: List */}
        <div className={`inbox-list ${mobileShowThread ? 'inbox-hide-mobile' : ''}`} style={{ borderRight: '1px solid var(--border)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto' }}>
          <input
            className="input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search..."
            aria-label="Search inbox"
          />
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {(['all', 'gmail', 'whatsapp', 'unread'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`btn btn--sm ${filter === f ? 'btn--dark' : 'btn--outline'}`}
                onClick={() => setFilter(f)}
              >
                {f === 'all' ? 'All' : f === 'gmail' ? 'Gmail' : f === 'whatsapp' ? 'WhatsApp' : 'Unread'}
              </button>
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {filtered.map((c) => {
              const last = c.messages[c.messages.length - 1];
              const isSel = selected?.id === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(c.id);
                    setMobileShowThread(true);
                  }}
                  style={{
                    padding: '12px 10px',
                    minHeight: 44,
                    border: 'none',
                    borderBottom: '1px solid var(--border)',
                    borderLeft: isSel ? '3px solid var(--accent)' : '3px solid transparent',
                    background: isSel ? 'var(--subtle)' : 'transparent',
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 4,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      {c.injectionFlag && <ShieldIcon size={14} color="var(--bad)" />}
                      {c.name}
                    </span>
                    <StatusBadge kind={c.statusKind} label={c.statusText} />
                  </div>
                  <div className="t-meta" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {last?.text || ''}
                  </div>
                  <div className="t-meta">{c.channel === 'gmail' ? 'Gmail' : 'WhatsApp'} · {c.lastContact}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pane 2: Thread */}
        <div className={`inbox-thread ${!mobileShowThread ? 'inbox-hide-mobile' : ''}`} style={{ borderRight: '1px solid var(--border)', padding: 18, display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto' }}>
          {selected && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <button type="button" className="btn btn--outline btn--sm inbox-mobile-only" onClick={() => setMobileShowThread(false)}>
                    ←
                  </button>
                  <strong style={{ fontSize: 18 }}>
                    {selected.name} · {selected.channel === 'gmail' ? 'Gmail' : 'WhatsApp'}
                  </strong>
                </div>
                <button type="button" className="btn btn--outline btn--sm inbox-mobile-only" onClick={() => setMobileClientDrawer(true)}>
                  Client
                </button>
              </div>

              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
                {selected.messages.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: m.sender === 'you' ? 'flex-end' : 'flex-start',
                      maxWidth: '85%',
                      background: m.sender === 'you' ? 'var(--navy-dark)' : 'var(--subtle)',
                      color: m.sender === 'you' ? '#FFFFFF' : 'var(--text)',
                      border: '1px solid var(--border)',
                      padding: '10px 14px',
                    }}
                  >
                    <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
                    <div style={{ fontSize: 13, marginTop: 4, opacity: 0.75 }}>{m.time}</div>
                  </div>
                ))}
              </div>

              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span className="t-micro">Reply</span>
                  <select
                    className="select"
                    style={{ maxWidth: 200, padding: '6px 10px' }}
                    aria-label="Insert template"
                    value=""
                    onChange={(e) => {
                      const val = e.target.value as keyof typeof workspace.policy.templates;
                      if (val && workspace.policy.templates[val]) setReplyBox(workspace.policy.templates[val]);
                    }}
                  >
                    <option value="">Template ▾</option>
                    <option value="followup">Follow-up on questions</option>
                    <option value="thanks">Thanks for the reply</option>
                    <option value="delay">Delay notice</option>
                    <option value="scope">Scope reminder</option>
                  </select>
                </div>
                <textarea
                  className="textarea"
                  rows={3}
                  value={replyBox}
                  onChange={(e) => setReplyBox(e.target.value)}
                  placeholder="Write a reply..."
                  aria-label="Reply text"
                />
                <button type="button" className="btn btn--main" disabled={!replyBox.trim()} onClick={handleSendReply}>
                  Review and send
                </button>
              </div>
            </>
          )}
        </div>

        {/* Pane 3: Client and Brief */}
        <div className="inbox-detail inbox-hide-mobile" style={{ padding: 18, overflowY: 'auto' }}>
          {renderClientPane()}
        </div>
      </div>

      <Drawer open={mobileClientDrawer} title="Client & Brief" onClose={() => setMobileClientDrawer(false)}>
        {renderClientPane()}
      </Drawer>

      <style>{`
        .inbox-mobile-only { display: none !important; }
        @media (max-width: 1023px) {
          .inbox-grid { grid-template-columns: 1fr !important; }
          .inbox-hide-mobile { display: none !important; }
          .inbox-mobile-only { display: inline-flex !important; }
        }
      `}</style>
    </AccountShell>
  );
};
