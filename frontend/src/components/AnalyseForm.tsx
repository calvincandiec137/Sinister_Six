import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useAction } from '../api/useAsync';
import type { ChannelId, GmailConnectionStatus, GmailMessage, Workspace } from '../types/api';
import { useHealth } from '../api/useHealth';
import { AnalysisReveal, revealDuration } from './AnalysisReveal';
import { useDemo } from '../store/demoStore';
import {
  BAKERY_RAW,
  GYM_HI_RAW,
  GYM_MR_RAW,
  GYM_RAW,
  SALON_HI_RAW,
  SALON_MR_RAW,
  SALON_RAW,
} from '../mock/fixtures';
import { getDict } from '../i18n/translations';
import { maskText } from '../shield/mask';
import { Badge } from './Badge';
import { Button } from './Button';
import { ErrorBanner } from './ErrorBanner';
import { Input, Select, Textarea } from './Field';
import { ArrowRightIcon, LockIcon, SendIcon } from './Icons';
import { GmailDemoAccountButton, GmailReplyAction } from './GmailIntegrationPanel';

const LIMIT = 6000;

/** Paste a client request and analyse it with POST /api/analyse (Groq or rules-only on the server). */
export const AnalyseForm: React.FC<{
  compact?: boolean;
  /** Landing-page hero: one large curved paste box with a round send button. */
  hero?: boolean;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
  showGmailMessages?: boolean;
}> = ({ compact = false, hero = false, textareaRef, showGmailMessages = false }) => {
  const { state, dispatch, showToast, lang } = useDemo();
  const dict = getDict(lang);
  const samples = useMemo(
    () => [
      {
        label: dict.sampleSalon,
        text: lang === 'hi' ? SALON_HI_RAW : lang === 'mr' ? SALON_MR_RAW : SALON_RAW,
        client: 'Priya',
        business: 'salon',
        channel: 'whatsapp' as ChannelId,
        subject: '',
      },
      {
        label: dict.sampleGym,
        text: lang === 'hi' ? GYM_HI_RAW : lang === 'mr' ? GYM_MR_RAW : GYM_RAW,
        client: 'Rohan',
        business: 'gym',
        channel: 'gmail' as ChannelId,
        subject: 'Gym landing page',
      },
      {
        label: dict.sampleBakery,
        text: BAKERY_RAW,
        client: 'Neha',
        business: 'bakery',
        channel: 'gmail' as ChannelId,
        subject: 'Bakery website',
      },
    ],
    [lang, dict.sampleSalon, dict.sampleGym, dict.sampleBakery]
  );
  const navigate = useNavigate();
  const { busy, error, setError, run } = useAction();
  const [text, setText] = useState(state.pastePrefill || '');
  const [clientName, setClientName] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [business, setBusiness] = useState('');
  const [channel, setChannel] = useState<ChannelId>('whatsapp');
  const [subject, setSubject] = useState('');
  const [selectedGmailMessageId, setSelectedGmailMessageId] = useState<number | null>(null);
  const [gmailStatus, setGmailStatus] = useState<GmailConnectionStatus | null>(null);
  const [gmailMessages, setGmailMessages] = useState<GmailMessage[]>([]);
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailBusy, setGmailBusy] = useState(false);
  const [gmailError, setGmailError] = useState<string | null>(null);
  const [failedProjectId, setFailedProjectId] = useState<number | null>(null);
  const [reveal, setReveal] = useState<{ phase: 'working' | 'done'; text: string; ws: Workspace | null } | null>(null);
  const { health } = useHealth();

  const reducedMotion = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const openProject = useCallback((ws: Workspace) => {
    setReveal(null);
    navigate(`/projects/${ws.project.id}`);
  }, [navigate]);

  // After the real result arrives, let the reveal play once, then open the workspace.
  useEffect(() => {
    if (reveal?.phase !== 'done' || !reveal.ws) return;
    const ws = reveal.ws;
    const req = ws.messages.find((m) => m.kind === 'request');
    const quotes = req ? ws.decisions.filter((d) => d.kind === 'canonical' && d.source_message_id === req.id && d.start !== null).length : 0;
    const t = window.setTimeout(() => openProject(ws), revealDuration(quotes));
    return () => window.clearTimeout(t);
  }, [reveal, openProject]);

  useEffect(() => {
    if (state.pastePrefill) {
      setText(state.pastePrefill);
      dispatch({ type: 'SET_PASTE_PREFILL', text: '' });
    }
  }, [state.pastePrefill, dispatch]);

  const loadGmailMessages = useCallback(async () => {
    setGmailLoading(true);
    setGmailError(null);
    try {
      const status = await api.gmailStatus();
      setGmailStatus(status);
      if (status.connected) setGmailMessages(await api.gmailMessages(100));
      else setGmailMessages([]);
    } catch (err) {
      setGmailError(err instanceof Error ? err.message : 'Could not load Gmail messages.');
    } finally {
      setGmailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (showGmailMessages) void loadGmailMessages();
  }, [showGmailMessages, loadGmailMessages]);

  const shield = useMemo(() => maskText(text, state.policy.mask), [text, state.policy.mask]);
  const tooLong = text.length > LIMIT;

  const applySample = (i: number) => {
    const s = samples[i];
    setText(s.text);
    setClientName(s.client);
    setClientEmail('');
    setSelectedGmailMessageId(null);
    setBusiness(s.business);
    setChannel(s.channel);
    setSubject(s.subject);
    setError(null);
    setFailedProjectId(null);
  };

  const useGmailMessage = (message: GmailMessage) => {
    const address = message.sender.match(/<([^>]+)>/)?.[1]?.trim() ?? message.sender.trim();
    const displayName = message.sender.replace(/<[^>]+>/, '').replace(/["']/g, '').trim();
    setText(message.body_text || message.snippet);
    setClientName(displayName || address || 'Client');
    setClientEmail(address);
    setChannel('gmail');
    setSubject(message.subject);
    setSelectedGmailMessageId(message.id);
    setFailedProjectId(null);
    setError(null);
  };

  const syncGmailMessages = async () => {
    setGmailBusy(true);
    setGmailError(null);
    try {
      await api.gmailSync();
      await loadGmailMessages();
    } catch (err) {
      setGmailError(err instanceof Error ? err.message : 'Could not sync Gmail messages.');
    } finally {
      setGmailBusy(false);
    }
  };

  const analyse = async (mode: 'auto' | 'rules_only' = 'auto') => {
    const animate = !reducedMotion();
    if (animate) setReveal({ phase: 'working', text, ws: null });
    try {
      const ws = await (failedProjectId && mode === 'rules_only'
        ? api.analyse({ project_id: failedProjectId, mode })
        : api.analyse({ text, gmail_message_id: selectedGmailMessageId ?? undefined,
            client_name: clientName.trim() || 'Client', contact_email: clientEmail.trim() || null,
            business, channel, thread_subject: subject || null, mode }));
      setFailedProjectId(null);
      dispatch({ type: 'SET_LAST_PROJECT', projectId: ws.project.id });
      showToast(ws.analysis.mode === 'ai' ? 'Request analysed with AI' : 'Request analysed with rules only');
      if (animate) setReveal({ phase: 'done', text, ws });
      else navigate(`/projects/${ws.project.id}`);
    } catch (e) {
      setReveal(null);
      if (e instanceof ApiError && e.code === 'AI_UNAVAILABLE') {
        setFailedProjectId((e.details as { project_id?: number } | undefined)?.project_id ?? null);
      }
      throw e;
    }
  };

  const submit = () => { if (!busy && text.trim() && !tooLong) run('analyse', () => analyse()); };
  const revealEl = reveal && (
    <AnalysisReveal phase={reveal.phase} rawText={reveal.text} ws={reveal.ws}
      aiMode={reveal.ws?.analysis.mode ?? (health?.ai.mode ?? null)}
      onOpen={() => { if (reveal.ws) openProject(reveal.ws); }} />
  );

  if (hero) {
    return (
      <>
        {revealEl}
        <form className="hero-composer" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className={`paste-pill ${text.trim() ? 'has-text' : ''}`}>
            <label htmlFor="hero-paste" className="sr-only">Paste your client message</label>
            <textarea id="hero-paste" ref={textareaRef} className="paste-input" value={text} rows={2}
              placeholder={dict.clientMsgPlaceholder}
              onChange={(e) => { setText(e.target.value); setError(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); } }} />
            <button type="submit" className="paste-send" disabled={!!busy || !text.trim() || tooLong}
              aria-label={busy === 'analyse' ? dict.analysingBtn : dict.analyseBtn}>
              {busy === 'analyse' ? <span className="spinner" aria-hidden="true" /> : <SendIcon />}
            </button>
          </div>
          <div className="hero-composer-meta">
            <div className="row-tight" role="group" aria-label="Sample messages">
              <span className="label-mono">{dict.trySample}</span>
              {samples.slice(0, 2).map((s, i) => (
                <button key={s.label} type="button" className="chip-btn" onClick={() => applySample(i)}>{s.label}</button>
              ))}
            </div>
            <span className={`label-mono ${tooLong ? 'is-error' : ''}`}>
              <LockIcon size={12} /> {text ? `${text.length.toLocaleString()} / ${LIMIT.toLocaleString()} · ` : ''}Personal details are masked before any AI call
            </span>
          </div>
          <ErrorBanner error={error}
            action={failedProjectId ? (
              <div className="row-tight">
                <Button size="sm" disabled={!!busy} onClick={() => run('analyse', () => analyse('rules_only'))}>Run rules-only analysis</Button>
                <Button size="sm" onClick={() => navigate(`/projects/${failedProjectId}`)}>Open saved message</Button>
              </div>
            ) : undefined} />
        </form>
      </>
    );
  }

  return (
    <>
    {revealEl}
    <form className="stack-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      {showGmailMessages && (
        <section className="stack-3" aria-label="Synced Gmail messages">
          <div className="row-between">
            <div className="stack-1">
              <h2 className="section-label">Start from a Gmail message</h2>
              <span className="subtle">Choose a synced client email to create a brief, or reply to it here.</span>
            </div>
            <div className="row-tight">
              {gmailStatus?.connected ? (
                <Button size="sm" disabled={gmailBusy || gmailLoading} onClick={() => void syncGmailMessages()}>
                  {gmailBusy ? 'Syncing…' : 'Sync Gmail'}
                </Button>
              ) : gmailStatus?.configured ? (
                <>
                  <Button size="sm" variant="primary" disabled={gmailLoading} onClick={async () => {
                    try { window.location.assign((await api.gmailConnect()).authorization_url); }
                    catch (err) { setGmailError(err instanceof Error ? err.message : 'Could not connect Gmail.'); }
                  }}>Connect Gmail</Button>
                  <GmailDemoAccountButton />
                </>
              ) : null}
            </div>
          </div>
          {gmailError && <ErrorBanner error={new Error(gmailError)} />}
          {gmailLoading ? <p className="subtle" role="status">Loading connected Gmail messages…</p> : null}
          {gmailStatus && !gmailStatus.configured && <p className="subtle">Gmail is not configured on this backend yet.</p>}
          {gmailStatus?.connected && <p className="subtle">Connected account: {gmailStatus.account_email}</p>}
          {gmailStatus?.status === 'needs_reauth' && <p className="subtle">Reconnect Gmail to load messages.</p>}
          {gmailStatus?.connected && !gmailLoading && gmailMessages.filter((m) => m.direction === 'inbound').length === 0 && (
            <p className="subtle">No synced Gmail messages yet. Sync Gmail to check for recent client email.</p>
          )}
          {gmailStatus?.connected && gmailMessages.filter((m) => m.direction === 'inbound').map((message) => (
            <details key={message.id} className="br-card br-card-sm stack-2">
              <summary style={{ cursor: 'pointer' }}>
                <span className="row-between">
                  <span className="stack-1">
                    <strong>{message.subject || '(no subject)'}</strong>
                    <span className="subtle">{message.sender}{message.received_at ? ` · ${new Date(message.received_at).toLocaleString()}` : ''}</span>
                  </span>
                  {message.is_unread && <Badge tone="violet">Unread</Badge>}
                </span>
                <span className="subtle">{message.snippet}</span>
              </summary>
              <div className="row-tight">
                {message.project_id ? (
                  <Button size="sm" onClick={() => navigate(`/projects/${message.project_id}`)}>Open linked brief</Button>
                ) : (
                  <Button size="sm" variant="primary" onClick={() => useGmailMessage(message)}>
                    {selectedGmailMessageId === message.id ? 'Selected for this brief' : 'Use this email for a new brief'}
                  </Button>
                )}
                {message.gmail_url && <a href={message.gmail_url} target="_blank" rel="noreferrer">Open in Gmail</a>}
              </div>
              <details>
                <summary className="subtle">View full email</summary>
                <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', font: 'inherit' }}>{message.body_text || message.snippet}</pre>
              </details>
              <GmailReplyAction message={message} onSent={() => { void loadGmailMessages(); }} />
            </details>
          ))}
        </section>
      )}
      {!showGmailMessages && (
        <div className="row-tight" role="group" aria-label="Sample messages">
          <span className="subtle">{dict.trySample}</span>
          {samples.map((s, i) => (
            <Button key={s.label} size="sm" onClick={() => applySample(i)}>{s.label}</Button>
          ))}
        </div>
      )}
      <Textarea
        id="home-paste-textarea"
        label={dict.clientMsgLabel}
        value={text}
        rows={compact ? 5 : 7}
        hint={dict.enterHint}
        onChange={(e) => { setText(e.target.value); setError(null); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={dict.clientMsgPlaceholder}
      />
      <div className="row-between subtle">
        <span style={{ color: tooLong ? 'var(--missing)' : undefined }}>{text.length.toLocaleString()} / {LIMIT.toLocaleString()} characters</span>
        <span className="row-tight"><LockIcon size={13} /> {shield.summary}. Masking also runs on the server before any AI call.</span>
      </div>
      {compact ? (
        <details>
          <summary className="subtle">Client details (optional){clientName ? ` · ${clientName}` : ''} · {channel === 'gmail' ? 'Gmail' : 'WhatsApp'}</summary>
          <div style={{ marginTop: 'var(--sp-3)' }}>
      <div className="grid-2">
            <Input id="new-client" label={dict.clientNameLabel} value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="e.g. Priya" />
            <Input id="new-business" label={dict.businessLabel} value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="e.g. salon" />
            <Select id="new-channel" label={dict.channelLabel} value={channel} onChange={(e) => setChannel(e.target.value as ChannelId)}>
              <option value="whatsapp">WhatsApp</option>
              <option value="gmail">Gmail</option>
            </Select>
            {channel === 'gmail' && (
              <>
                <Input id="new-client-email" label="Client email address" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="client@example.com" />
                <Input id="new-subject" label="Existing email thread subject" value={subject} onChange={(e) => setSubject(e.target.value)}
                  hint="Drafts reuse this subject exactly." />
              </>
            )}
          </div>
          </div>
        </details>
      ) : (
      <div className="grid-2">
          <Input id="new-client" label={dict.clientNameLabel} value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="e.g. Priya" />
          <Input id="new-business" label={dict.businessLabel} value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="e.g. salon" />
          <Select id="new-channel" label={dict.channelLabel} value={channel} onChange={(e) => setChannel(e.target.value as ChannelId)}>
            <option value="whatsapp">WhatsApp</option>
            <option value="gmail">Gmail</option>
          </Select>
          {channel === 'gmail' && (
            <>
              <Input id="new-client-email" label="Client email address" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="client@example.com" />
              <Input id="new-subject" label="Existing email thread subject" value={subject} onChange={(e) => setSubject(e.target.value)}
                hint="Drafts reuse this subject exactly." />
            </>
          )}
        </div>
      )}
      <ErrorBanner
        error={error}
        action={failedProjectId ? (
          <div className="row-tight">
            <Button size="sm" disabled={!!busy} onClick={() => run('analyse', () => analyse('rules_only'))}>Run rules-only analysis</Button>
            <Button size="sm" onClick={() => navigate(`/projects/${failedProjectId}`)}>Open saved message</Button>
          </div>
        ) : undefined}
      />
      <div className="row">
        <Button type="submit" variant="primary" disabled={!!busy || !text.trim() || tooLong}>
          {busy === 'analyse' ? dict.analysingBtn : <>{dict.analyseBtn} <ArrowRightIcon /></>}
        </Button>
        {!text.trim() && <span className="subtle">Paste a message or pick a sample to start.</span>}
        {tooLong && <span className="subtle" style={{ color: 'var(--missing)' }}>Shorten the message to {LIMIT.toLocaleString()} characters.</span>}
      </div>
    </form>
    </>
  );
};
