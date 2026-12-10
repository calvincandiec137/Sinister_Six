import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Channel } from '../types/ui';
import { useDemo } from '../store/demoStore';
import { STRINGS } from '../copy/strings';
import { analyse } from '../mock/api';
import { maskText } from '../shield/mask';
import { Badge } from '../components/Badge';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Input, Select, Textarea } from '../components/Field';
import { ChatIcon, MailIcon } from '../components/Icons';
import { SendModal } from '../components/SendModal';

export const InboxScreen: React.FC = () => {
  const { threadId } = useParams<{ threadId?: string }>();
  const navigate = useNavigate();
  const { state, dispatch, createBriefFromAnalysis, showToast } = useDemo();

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

  const existingBrief = client?.briefId ? state.briefs[client.briefId] : undefined;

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

  const handleAnalyseThread = async () => {
    if (!activeThread || !latestClientMessage) return;
    setAnalysing(true);
    try {
      const res = await analyse({ text: latestClientMessage.text });
      const briefId =
        activeThread.id === 'th_salon'
          ? 'br_salon'
          : activeThread.id === 'th_gym'
          ? 'br_gym'
          : activeThread.id === 'th_bakery'
          ? 'br_bakery'
          : `br_${state.counter}`;

      const masked = maskText(latestClientMessage.text, state.policy.mask).masked;
      const brief = createBriefFromAnalysis({
        id: briefId,
        clientId: activeThread.clientId,
        clientName: activeThread.clientName,
        business: client?.business ?? 'website',
        channel: activeThread.channel,
        rawText: latestClientMessage.text,
        maskedText: masked,
        analysis: res,
      });
      dispatch({ type: 'SAVE_NEW_BRIEF', brief, client: client ? { ...client, briefId } : undefined });
      showToast('Analysed message');
      navigate(`/review/${briefId}`);
    } finally {
      setAnalysing(false);
    }
  };

  return (
    <div className="stack-5">
      <header className="stack-2">
        <h1>{STRINGS.inbox.title}</h1>
        <p className="muted">{STRINGS.inbox.subtitle}</p>
      </header>

      <div className="inbox-grid">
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
                    className="stack-1"
                    style={isSelected ? { background: 'var(--violet)', color: 'var(--ink-on-fill)' } : undefined}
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
                {existingBrief ? (
                  <Button
                    variant="primary"
                    onClick={() => navigate(`/review/${existingBrief.id}`)}
                  >
                    Open brief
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

              {readBlockedReason ? (
                <Banner tone="warning">
                  <span>{readBlockedReason.text} </span>
                  <Link to={readBlockedReason.link}>{readBlockedReason.linkLabel}</Link>
                </Banner>
              ) : (
                <div className="stack-3">
                  {activeThread.messages.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        border: '2px solid var(--line)',
                        padding: '12px',
                        background: m.sender === 'in' ? 'var(--bg)' : 'var(--surface)',
                      }}
                    >
                      <div className="row-between" style={{ marginBottom: 6 }}>
                        <strong>{m.sender === 'in' ? activeThread.clientName : 'You'}</strong>
                        <span className="muted" style={{ fontSize: 12 }}>
                          {m.time}
                        </span>
                      </div>
                      <p style={{ whiteSpace: 'pre-wrap' }}>{m.text}</p>
                    </div>
                  ))}
                </div>
              )}

              <div className="stack-3" style={{ borderTop: '3px solid var(--line)', paddingTop: 16 }}>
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
