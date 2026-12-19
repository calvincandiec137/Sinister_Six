import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Channel } from '../types/ui';
import { useDemo } from '../store/demoStore';
import { api, errorMessage } from '../api/client';
import { Badge } from '../components/Badge';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Input, Select, Textarea } from '../components/Field';
import { ChatIcon, MailIcon } from '../components/Icons';
import { SendModal } from '../components/SendModal';
import { PageHeader, Skeleton } from '../components/Layout';
import { BriefMap } from '../components/BriefMap';
import { canonicalDecisions, canonicalProgress } from '../lib/readiness';
import type { Workspace } from '../types/api';
import { GmailIntegrationPanel } from '../components/GmailIntegrationPanel';
import { JudgeTip } from '../components/JudgeTip';
import { getDict } from '../i18n/translations';

/** Context for the selected (simulated) thread. A linked project shows its REAL brief state. */
const InboxContext: React.FC<{ name?: string; business?: string; projectId?: number; channel?: Channel }> = ({ name, business, projectId, channel }) => {
  const navigate = useNavigate();
  const { state } = useDemo();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setWs(null);
    setFailed(false);
    if (!projectId) return;
    api.project(projectId).then(setWs).catch(() => setFailed(true));
  }, [projectId]);
  if (!name) return null;
  const canon = ws ? canonicalDecisions(ws.decisions) : [];
  const cp = ws ? canonicalProgress(ws.decisions) : null;
  const conn = channel ? state.connectors[channel] : undefined;
  return (
    <aside className="inbox-context stack-4" aria-label="Client context" style={{ position: 'sticky', top: 12 }}>
      <div className="br-card br-card-sm stack-3">
        <div className="stack-1">
          <span className="section-label">Client</span>
          <strong className="strong">{name}</strong>
          {business && <span className="subtle">{business}</span>}
          <span><Badge tone="neutral">Simulated conversation</Badge></span>
        </div>
        <div className="divider" />
        {!projectId ? (
          <p className="subtle">No brief yet. Analyse the latest client message to create one on the server.</p>
        ) : failed ? (
          <p className="subtle">The linked project could not be loaded.</p>
        ) : !ws || !cp ? (
          <Skeleton height={60} />
        ) : (
          <div className="stack-2">
            <span className="section-label">Linked brief (real)</span>
            <BriefMap items={canon.map((d) => ({ id: d.decision_id, label: d.label, status: d.status }))} size="sm" />
            <span className="subtle">{cp.confirmed} of {cp.applicable} applicable decisions confirmed · {ws.project.status_label}</span>
            <div><Button size="sm" onClick={() => navigate(`/projects/${projectId}`)}>Open project</Button></div>
          </div>
        )}
      </div>

      {conn && (
        <div className="inspector-card">
          <div className="row-between">
            <span className="section-label">Channel guardrails</span>
            <Badge tone={conn.connected && !state.killSwitch ? 'confirmed' : 'missing'}>
              {state.killSwitch ? 'Paused' : conn.connected ? 'Active' : 'Offline'}
            </Badge>
          </div>
          <div className="inspector-metrics">
            <div className="inspector-metric">
              <span className="m-label">Read</span>
              <span className="m-val">{conn.tools.read_messages && state.policy.actions.read ? 'Allowed' : 'Blocked'}</span>
            </div>
            <div className="inspector-metric">
              <span className="m-label">Send</span>
              <span className="m-val">{conn.tools.send_message && state.policy.actions.send ? 'Manual' : 'Blocked'}</span>
            </div>
          </div>
          <span className="subtle">Simulated channel. Nothing leaves BriefReady without your explicit confirmation.</span>
        </div>
      )}
    </aside>
  );
};

export const InboxScreen: React.FC = () => {
  const { threadId } = useParams<{ threadId?: string }>();
  const navigate = useNavigate();
  const { state, dispatch, showToast, lang } = useDemo();
  const dict = getDict(lang);

  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState<'all' | Channel>('all');
  const [replyDraft, setReplyDraft] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [sendModalOpen, setSendModalOpen] = useState(false);
  const [analysing, setAnalysing] = useState(false);

  const filteredThreads = useMemo(() => {
    const q = search.trim().toLowerCase();
    return state.threads.filter((t) => {
      if (channelFilter !== 'all' && t.channel !== channelFilter) return false;
      if (!q) return true;
      const firstLine = t.messages[0]?.text ?? '';
      return (
        t.clientName.toLowerCase().includes(q) ||
        firstLine.toLowerCase().includes(q)
      );
    });
  }, [state.threads, search, channelFilter]);

  const activeThread =
    state.threads.find((t) => t.id === threadId) ??
    filteredThreads[0] ??
    state.threads[0];

  useEffect(() => {
    if (activeThread && activeThread.unread) {
      dispatch({ type: 'MARK_THREAD_READ', threadId: activeThread.id });
    }
  }, [activeThread?.id, activeThread?.unread, dispatch]);

  const client = activeThread
    ? state.clients.find((c) => c.id === activeThread.clientId)
    : undefined;

  const existingProjectId = client?.projectId;

  const channelConnector = activeThread ? state.connectors[activeThread.channel] : undefined;

  const readBlockedReason = !activeThread
    ? ''
    : state.killSwitch
    ? { text: 'All messaging is paused.', link: '/security', linkLabel: 'Open Connections and security' }
    : !state.policy.actions.read
    ? { text: 'Reading messages is turned off in Policy.', link: '/policy', linkLabel: 'Open Policy and guardrails' }
    : !state.policy.channels[activeThread.channel]
    ? { text: 'This channel is turned off in Policy.', link: '/policy', linkLabel: 'Open Policy and guardrails' }
    : !channelConnector?.connected
    ? { text: `${channelConnector?.name} is disconnected.`, link: '/security', linkLabel: 'Open Connections and security' }
    : !channelConnector?.tools.read_messages
    ? { text: 'Read messages is turned off for this channel.', link: '/security', linkLabel: 'Open Connections and security' }
    : null;

  const sendDisabledReason = !activeThread
    ? ''
    : state.killSwitch
    ? 'Kill switch is on.'
    : !state.policy.actions.send
    ? 'Sending is turned off in Policy.'
    : !state.policy.channels[activeThread.channel]
    ? 'This channel is turned off in Policy.'
    : !channelConnector?.connected || !channelConnector?.tools.send_message
    ? 'This channel is disconnected or send is off.'
    : !replyDraft.trim()
    ? 'Write a message or insert a template first.'
    : '';

  const latestClientMessage = activeThread
    ? [...activeThread.messages].reverse().find((m) => m.sender === 'in')
    : undefined;

  const [analyseError, setAnalyseError] = useState<string | null>(null);

  const handleAnalyseThread = async () => {
    if (!activeThread || !latestClientMessage) return;
    setAnalysing(true);
    setAnalyseError(null);
    try {
      const ws = await api.analyse({
        text: latestClientMessage.text,
        client_name: activeThread.clientName,
        business: client?.business ?? '',
        project_name: client?.project,
        channel: activeThread.channel,
        thread_subject: activeThread.channel === 'gmail' ? `${client?.project ?? 'Project'} enquiry` : null,
      });
      dispatch({ type: 'LINK_PROJECT', clientId: activeThread.clientId, projectId: ws.project.id });
      showToast('Request analysed');
      navigate(`/projects/${ws.project.id}`);
    } catch (err) {
      setAnalyseError(errorMessage(err));
    } finally {
      setAnalysing(false);
    }
  };

  return (
    <div className="stack-5">
      <PageHeader
        eyebrow={<>{dict.inboxTitle} <Badge tone="neutral">WhatsApp demo threads</Badge></>}
        title={dict.inboxTitle}
        subtitle={dict.inboxSub}
      />
      <JudgeTip tipKey="tip_inbox" />

      <GmailIntegrationPanel showMessages />

      <div className="inbox-3">
        <div className="stack-4">
          <Input
            id="inbox-search"
            label="Search messages"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by client or text..."
          />

          <div className="row" role="group" aria-label="Filter by channel">
            {(['all', 'gmail', 'whatsapp'] as const).map((ch) => (
              <Button
                key={ch}
                size="sm"
                variant={channelFilter === ch ? 'primary' : 'secondary'}
                onClick={() => setChannelFilter(ch)}
              >
                {ch === 'all' ? 'All' : ch === 'gmail' ? 'Gmail' : 'WhatsApp'}
              </Button>
            ))}
          </div>

          {filteredThreads.length === 0 ? (
            <EmptyState
              title="No matching threads"
              body="No messages match your search or filter."
              action={
                <Button
                  onClick={() => {
                    setSearch('');
                    setChannelFilter('all');
                  }}
                >
                  Clear search
                </Button>
              }
            />
          ) : (
            <div className="stack-2">
              {filteredThreads.map((t) => {
                const firstMsg = t.messages[0];
                const lastMsg = t.messages[t.messages.length - 1];
                const isSelected = activeThread?.id === t.id;
                const chBlocked =
                  state.killSwitch ||
                  !state.policy.actions.read ||
                  !state.policy.channels[t.channel] ||
                  !state.connectors[t.channel].connected ||
                  !state.connectors[t.channel].tools.read_messages;

                return (
                  <Card
                    key={t.id}
                    compact
                    className={`stack-1 is-interactive ${isSelected ? 'is-selected' : ''}`}
                  >
                    <div className="row-between">
                      <button
                        type="button"
                        onClick={() => navigate(`/inbox/${t.id}`)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          fontWeight: 700,
                          cursor: 'pointer',
                          color: 'inherit',
                          textAlign: 'left',
                        }}
                      >
                        {t.clientName}
                      </button>
                      <div className="row">
                        <Badge tone="neutral">
                          {t.channel === 'whatsapp' ? <ChatIcon size={12} /> : <MailIcon size={12} />}
                          <span>{t.channel === 'whatsapp' ? 'WhatsApp' : 'Gmail'}</span>
                        </Badge>
                        {t.unread && <Badge tone="confirmed">Unread</Badge>}
                      </div>
                    </div>
                    <p style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {chBlocked ? 'Message hidden' : firstMsg?.text}
                    </p>
                    <span style={{ fontSize: 12, opacity: 0.8 }}>{lastMsg?.time}</span>
                  </Card>
                );
              })}
            </div>
          )}
        </div>

        <div>
          {!activeThread ? (
            <EmptyState
              title="No conversation selected"
              body="Select a thread on the left to read and reply."
            />
          ) : (
            <Card className="stack-4">
              <div className="row-between">
                <div className="row">
                  <h2>{activeThread.clientName}</h2>
                  <Badge tone="violet">
                    {activeThread.channel === 'whatsapp' ? 'WhatsApp' : 'Gmail'}
                  </Badge>
                </div>
                {existingProjectId ? (
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/projects/${existingProjectId}`)}
                  >
                    Open project
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    disabled={analysing || Boolean(readBlockedReason)}
                    onClick={handleAnalyseThread}
                  >
                    {analysing ? 'Analysing…' : 'Analyse this message'}
                  </Button>
                )}
              </div>
              {analyseError && <p role="alert" className="muted">{analyseError}</p>}

              {readBlockedReason ? (
                <Banner tone="warning">
                  <span>{readBlockedReason.text} </span>
                  <Link to={readBlockedReason.link}>{readBlockedReason.linkLabel}</Link>
                </Banner>
              ) : (
                <div className="stack-3">
                  {activeThread.messages.map((m) => (
                    <div key={m.id} className={`bubble ${m.sender === 'out' ? 'out' : ''}`}>
                      <div className="row-between" style={{ marginBottom: 6, gap: 8 }}>
                        <strong className="strong" style={{ fontSize: 13 }}>{m.sender === 'in' ? activeThread.clientName : 'You'}</strong>
                        <span className="row-tight subtle" style={{ fontSize: 12 }}>
                          {m.sender === 'out' && <Badge tone="neutral">Sent (simulated)</Badge>}
                          {m.time}
                        </span>
                      </div>
                      <p style={{ whiteSpace: 'pre-wrap' }}>{m.text}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="stack-3" style={{ borderTop: '1px solid var(--line)', paddingTop: 16 }}>
                <Select
                  id="inbox-template"
                  label="Insert template"
                  value={templateId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setTemplateId(id);
                    const found = state.templates.find((tpl) => tpl.id === id);
                    if (found) {
                      setReplyDraft(found.text);
                    }
                  }}
                >
                  <option value="">Select a template…</option>
                  {state.templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.label}
                    </option>
                  ))}
                </Select>

                <Textarea
                  id="inbox-reply"
                  label="Reply"
                  value={replyDraft}
                  onChange={(e) => setReplyDraft(e.target.value)}
                  placeholder="Write a reply or insert a template..."
                />

                <div className="stack-2">
                  <div>
                    <Button
                      disabled={Boolean(sendDisabledReason)}
                      onClick={() => setSendModalOpen(true)}
                    >
                      Review and send
                    </Button>
                  </div>
                  {sendDisabledReason && (
                    <p className="muted" style={{ fontSize: 13 }}>
                      {sendDisabledReason}
                    </p>
                  )}
                </div>
              </div>
            </Card>
          )}
        </div>
        <InboxContext name={activeThread?.clientName} business={client?.business} projectId={existingProjectId} channel={activeThread?.channel} />
      </div>

      {activeThread && (
        <SendModal
          open={sendModalOpen}
          onClose={() => setSendModalOpen(false)}
          clientId={activeThread.clientId}
          clientName={activeThread.clientName}
          recipientContact={client?.contactEmail ?? `${activeThread.clientName.toLowerCase()}.demo@example.com`}
          channel={activeThread.channel}
          threadId={activeThread.id}
          initialMessage={replyDraft}
          onSent={() => setReplyDraft('')}
        />
      )}
    </div>
  );
};
