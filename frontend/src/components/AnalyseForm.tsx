import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { useAction } from '../api/useAsync';
import type { ChannelId, Workspace } from '../types/api';
import { useHealth } from '../api/useHealth';
import { AnalysisReveal, revealDuration } from './AnalysisReveal';
import { useDemo } from '../store/demoStore';
import { BAKERY_RAW, GYM_RAW, SALON_RAW } from '../mock/fixtures';
import { maskText } from '../shield/mask';
import { Button } from './Button';
import { ErrorBanner } from './ErrorBanner';
import { Input, Select, Textarea } from './Field';
import { ArrowRightIcon, LockIcon, SendIcon } from './Icons';

const SAMPLES = [
  { label: 'Salon (WhatsApp)', text: SALON_RAW, client: 'Priya', business: 'salon', channel: 'whatsapp' as ChannelId, subject: '' },
  { label: 'Gym (Gmail)', text: GYM_RAW, client: 'Rohan', business: 'gym', channel: 'gmail' as ChannelId, subject: 'Gym landing page' },
  { label: 'Bakery (injection test)', text: BAKERY_RAW, client: 'Neha', business: 'bakery', channel: 'gmail' as ChannelId, subject: 'Bakery website' },
];
const LIMIT = 6000;

/** Paste a client request and analyse it with POST /api/analyse (Groq or rules-only on the server). */
export const AnalyseForm: React.FC<{
  compact?: boolean;
  /** Landing-page hero: one large curved paste box with a round send button. */
  hero?: boolean;
  textareaRef?: React.Ref<HTMLTextAreaElement>;
}> = ({ compact = false, hero = false, textareaRef }) => {
  const { state, dispatch, showToast } = useDemo();
  const navigate = useNavigate();
  const { busy, error, setError, run } = useAction();
  const [text, setText] = useState(state.pastePrefill || '');
  const [clientName, setClientName] = useState('');
  const [business, setBusiness] = useState('');
  const [channel, setChannel] = useState<ChannelId>('whatsapp');
  const [subject, setSubject] = useState('');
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

  const shield = useMemo(() => maskText(text, state.policy.mask), [text, state.policy.mask]);
  const tooLong = text.length > LIMIT;

  const applySample = (i: number) => {
    const s = SAMPLES[i];
    setText(s.text);
    setClientName(s.client);
    setBusiness(s.business);
    setChannel(s.channel);
    setSubject(s.subject);
    setError(null);
    setFailedProjectId(null);
  };

  const analyse = async (mode: 'auto' | 'rules_only' = 'auto') => {
    const animate = !reducedMotion();
    if (animate) setReveal({ phase: 'working', text, ws: null });
    try {
      const ws = await (failedProjectId && mode === 'rules_only'
        ? api.analyse({ project_id: failedProjectId, mode })
        : api.analyse({ text, client_name: clientName.trim() || 'Client', business, channel, thread_subject: subject || null, mode }));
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
            <textarea id="hero-paste" ref={textareaRef} className="paste-input" value={text} rows={3}
              placeholder="Paste your client message…"
              onChange={(e) => { setText(e.target.value); setError(null); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } }} />
            <button type="submit" className="paste-send" disabled={!!busy || !text.trim() || tooLong}
              aria-label={busy === 'analyse' ? 'Analysing message' : 'Analyse message'}>
              {busy === 'analyse' ? <span className="spinner" aria-hidden="true" /> : <SendIcon />}
            </button>
          </div>
          <div className="hero-composer-meta">
            <div className="row-tight" role="group" aria-label="Sample messages">
              <span className="label-mono">Try:</span>
              {SAMPLES.slice(0, 2).map((s, i) => (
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
      <div className="row-tight" role="group" aria-label="Sample messages">
        <span className="subtle">Try a sample:</span>
        {SAMPLES.map((s, i) => (
          <Button key={s.label} size="sm" onClick={() => applySample(i)}>{s.label}</Button>
        ))}
      </div>
      <Textarea id="home-paste-textarea" label="Client message" value={text} rows={compact ? 5 : 7}
        onChange={(e) => { setText(e.target.value); setError(null); }}
        placeholder="Paste the client's message, e.g. “Build a modern website for my business. I need it quickly.”" />
      <div className="row-between subtle">
        <span style={{ color: tooLong ? 'var(--missing)' : undefined }}>{text.length.toLocaleString()} / {LIMIT.toLocaleString()} characters</span>
        <span className="row-tight"><LockIcon size={13} /> {shield.summary}. Masking also runs on the server before any AI call.</span>
      </div>
      {compact ? (
        <details>
          <summary className="subtle">Client details (optional){clientName ? ` · ${clientName}` : ''} · {channel === 'gmail' ? 'Gmail' : 'WhatsApp'}</summary>
          <div style={{ marginTop: 'var(--sp-3)' }}>
      <div className="grid-2">
            <Input id="new-client" label="Client name" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="e.g. Priya" />
            <Input id="new-business" label="Business" value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="e.g. salon" />
            <Select id="new-channel" label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as ChannelId)}>
              <option value="whatsapp">WhatsApp</option>
              <option value="gmail">Gmail</option>
            </Select>
            {channel === 'gmail' && (
              <Input id="new-subject" label="Existing email thread subject" value={subject} onChange={(e) => setSubject(e.target.value)}
                hint="Drafts reuse this subject exactly." />
            )}
          </div>
          </div>
        </details>
      ) : (
      <div className="grid-2">
          <Input id="new-client" label="Client name" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="e.g. Priya" />
          <Input id="new-business" label="Business" value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="e.g. salon" />
          <Select id="new-channel" label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as ChannelId)}>
            <option value="whatsapp">WhatsApp</option>
            <option value="gmail">Gmail</option>
          </Select>
          {channel === 'gmail' && (
            <Input id="new-subject" label="Existing email thread subject" value={subject} onChange={(e) => setSubject(e.target.value)}
              hint="Drafts reuse this subject exactly." />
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
          {busy === 'analyse' ? 'Analysing…' : <>Analyse message <ArrowRightIcon /></>}
        </Button>
        {!text.trim() && <span className="subtle">Paste a message or pick a sample to start.</span>}
        {tooLong && <span className="subtle" style={{ color: 'var(--missing)' }}>Shorten the message to {LIMIT.toLocaleString()} characters.</span>}
      </div>
    </form>
    </>
  );
};
