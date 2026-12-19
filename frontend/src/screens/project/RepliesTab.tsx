import React, { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Proposal } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import {
  BAKERY_REPLY_RAW,
  demoKindForProject,
  GYM_REPLY_RAW,
  SALON_RAW,
  SALON_REPLY_RAW,
} from '../../mock/fixtures';
import { getDict } from '../../i18n/translations';
import { formatTime, highlight } from '../../lib/text';
import { Badge, SeverityBadge } from '../../components/Badge';
import { SlotGlyph, statusText } from '../../components/BriefMap';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Textarea } from '../../components/Field';
import { useProject } from './context';

export const RepliesTab: React.FC = () => {
  const { ws, update, goTab, label } = useProject();
  const { showToast, lang } = useDemo();
  const dict = getDict(lang);
  const { busy, error, setError, run } = useAction();
  const [text, setText] = useState('');
  const [unanswered, setUnanswered] = useState<string[] | null>(null);
  const pid = ws.project.id;
  const replies = ws.messages.filter((m) => m.kind === 'reply').reverse();
  const reqRaw = ws.messages.find((m) => m.kind === 'request')?.raw_text;
  const isSalon = reqRaw === SALON_RAW;
  const demoKind = demoKindForProject(reqRaw, ws.client.business);
  const prefilledForPid = useRef<number | null>(null);

  useEffect(() => {
    if (prefilledForPid.current === pid) return;
    prefilledForPid.current = pid;
    if (replies.length === 0 && demoKind) {
      const sample = demoKind === 'salon' ? SALON_REPLY_RAW : demoKind === 'gym' ? GYM_REPLY_RAW : BAKERY_REPLY_RAW;
      setText(sample);
    } else {
      setText('');
    }
  }, [pid, demoKind, replies.length]);

  const aiFailed = error instanceof ApiError && error.code === 'AI_UNAVAILABLE';

  const analyse = (mode: 'auto' | 'rules_only') => run('clarify', async () => {
    const body = await api.clarify(pid, text, mode);
    update(body.workspace);
    setUnanswered(body.unanswered);
    setText('');
    showToast('Reply analysed. Review the proposed updates.');
  });

  const anyPending = ws.proposals.some((pp) => pp.state === 'pending');
  const byMessage = (id: number) => ws.proposals.filter((p) => p.message_id === id);
  const apply = (ids: number[]) => run('apply', async () => { update(await api.applyProposals(pid, ids)); showToast(`Applied ${ids.length} update${ids.length === 1 ? '' : 's'} to the brief`); });

  const pendingTotal = ws.proposals.filter((p) => p.state === 'pending').length;
  const appliedTotal = ws.proposals.filter((p) => p.state === 'applied').length;

  return (
    <div className="replies-layout">
      <div className="stack-4">
        <section className="br-card stack-3" aria-labelledby="reply-h">
          <h2 id="reply-h">Paste the client’s reply</h2>
          <p className="subtle">
            Numbered answers are matched to the questions in the order they were sent. Nothing changes until you apply it.
            {ws.question_round?.status !== 'sent' && ' (No question round is marked as sent yet; the latest round is used for numbering.)'}
          </p>
          <Textarea
          id="reply-text"
          label="Client reply"
          value={text}
          rows={5}
          hint={demoKind ? dict.prefillReadyHint : dict.enterRunHint}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (!busy && text.trim()) void analyse('auto');
            }
          }}
        />
          <ErrorBanner error={error} action={aiFailed ? <Button size="sm" onClick={() => analyse('rules_only')}>Use rules-only matching</Button> : undefined} />
          {aiFailed && <p className="muted" style={{ fontSize: 13 }}>Your reply was saved and no decisions changed. Retry, or use rules-only matching.</p>}
          <div className="row">
            <Button variant={anyPending ? 'secondary' : 'primary'} disabled={!!busy || !text.trim()} onClick={() => analyse('auto')}>{busy === 'clarify' ? 'Analysing…' : 'Analyse reply'}</Button>
            {isSalon && <Button size="sm" variant="ghost" onClick={() => setText(SALON_REPLY_RAW)}>Use sample reply</Button>}
          </div>
        </section>

        {unanswered && unanswered.length > 0 && (
          <Banner tone="info">Still unresolved after this reply: {unanswered.map(label).join(', ')}.</Banner>
        )}

        {replies.length === 0 && (
          <div className="inspector-card">
            <span className="strong" style={{ fontSize: 13.5 }}>No replies yet</span>
            <p className="subtle">When the client replies on WhatsApp or Gmail, paste their message above to map answers back to decisions.</p>
          </div>
        )}
        {replies.map((m) => {
          const props = byMessage(m.id);
          const pending = props.filter((p) => p.state === 'pending');
          const unresolved = props.filter((p) => p.state === 'unresolved');
          const done = props.filter((p) => p.state === 'applied' || p.state === 'rejected');
          const scope = ws.findings.filter((f) => f.message_id === m.id);
          const segs = highlight(m.masked_text, props.filter((p) => p.start !== null && p.state !== 'rejected')
            .map((p) => ({ start: p.start!, end: p.end!, key: String(p.id), tone: p.proposed_status === 'confirmed' && p.state !== 'unresolved' ? 'confirmed' as const : 'unclear' as const })));
          return (
            <section key={m.id} className="stack-3" aria-label={`Reply from ${formatTime(m.created_at)}`}>
              <div className="row-between">
                <span className="section-label">Reply · {formatTime(m.created_at)}</span>
                {pending.length > 1 && <Button variant="primary" size="sm" disabled={!!busy} onClick={() => apply(pending.map((p) => p.id))}>Apply all {pending.length}</Button>}
              </div>
              <div className="quote-box">
                {segs.map((s, i) => s.key ? <mark key={i} className={`quote-mark ${s.tone === 'unclear' ? 'quote-mark-vague' : ''}`}>{s.text}</mark> : <React.Fragment key={i}>{s.text}</React.Fragment>)}
              </div>

              {pending.length > 0 && (
                <div className="ledger">
                  <div className="ledger-group-head"><span>Proposed updates · nothing changes until you apply</span><span>{pending.length}</span></div>
                  {pending.map((p) => <ProposalRow key={p.id} p={p} onApply={() => apply([p.id])}
                    onReject={() => run('reject', async () => { update(await api.rejectProposal(pid, p.id)); showToast('Proposal rejected'); })} busy={!!busy} />)}
                </div>
              )}

              {unresolved.length > 0 && (
                <div className="ledger">
                  <div className="ledger-group-head"><span>Could not be interpreted safely · left open</span><span>{unresolved.length}</span></div>
                  {unresolved.map((p) => (
                    <div key={p.id} className="proposal-row">
                      <div className="stack-1" style={{ minWidth: 0 }}>
                        <strong className="strong">{label(p.decision_id)}</strong>
                        {p.quote && <span className="evidence tone-unclear">“{p.quote}”</span>}
                        <span className="subtle">{p.reason} Edit it yourself in Review if you know the answer.</span>
                      </div>
                      <Badge tone="unclear">Unresolved</Badge>
                      <span />
                    </div>
                  ))}
                </div>
              )}

              {scope.length > 0 && (
                <>
                  <span className="section-label">Tentative or new requests (sent to Scope)</span>
                  {scope.map((f) => (
                    <div key={f.id} className="row-between">
                      <span className="mono">“{f.quote}”</span>
                      <div className="row"><SeverityBadge severity={f.severity} /><Badge tone="neutral">{f.status}</Badge>
                        <Button size="sm" variant="ghost" onClick={() => goTab('scope')}>Review in Scope</Button></div>
                    </div>
                  ))}
                </>
              )}

              {done.length > 0 && (
                <details>
                  <summary style={{ cursor: 'pointer' }}>{done.length} reviewed</summary>
                  {done.map((p) => <p key={p.id} style={{ fontSize: 14 }}>{label(p.decision_id)}: {p.state} — <span className="mono">{p.quote}</span></p>)}
                </details>
              )}
            </section>
          );
        })}
      </div>

      <aside className="stack-4" aria-label="Reply summary">
        <div className="inspector-card">
          <span className="section-label">Reply status</span>
          <div className="inspector-metrics">
            <div className="inspector-metric">
              <span className="m-label">Replies</span>
              <span className="m-val">{replies.length}</span>
            </div>
            <div className="inspector-metric">
              <span className="m-label">Pending updates</span>
              <span className="m-val">{pendingTotal}</span>
            </div>
            <div className="inspector-metric">
              <span className="m-label">Applied</span>
              <span className="m-val">{appliedTotal}</span>
            </div>
            <div className="inspector-metric">
              <span className="m-label">Question round</span>
              <span className="m-val">{ws.question_round?.status ?? 'None'}</span>
            </div>
          </div>
          <span className="subtle">Proposed updates require your explicit approval before modifying confirmed brief values.</span>
        </div>
      </aside>
    </div>
  );
};

const ProposalRow: React.FC<{ p: Proposal; onApply: () => void; onReject: () => void; busy: boolean }> = ({ p, onApply, onReject, busy }) => {
  const { label, ws } = useProject();
  const current = ws.decisions.find((d) => d.decision_id === p.decision_id);
  return (
    <div className="proposal-row">
      <div className="stack-1" style={{ minWidth: 0 }}>
        <span className="row-tight">
          <strong className="strong">{label(p.decision_id)}</strong>
          {p.question_n ? <span className="subtle">answer {p.question_n}</span> : null}
          <Badge tone={p.source === 'ai' ? 'violet' : 'neutral'}>{p.source === 'ai' ? 'AI suggestion' : 'Rule match'}</Badge>
        </span>
        <span className={`evidence ${p.proposed_status === 'unclear' ? 'tone-unclear' : ''}`}>“{p.quote}”</span>
        <span className="subtle">{p.reason}</span>
      </div>
      <span className="row-tight" aria-label={`${current ? statusText(current.status) : 'Unknown'} to ${statusText(p.proposed_status)}`}>
        {current && <SlotGlyph status={current.status} title={statusText(current.status)} />}
        <span aria-hidden="true" className="subtle">→</span>
        <SlotGlyph status={p.proposed_status} title={statusText(p.proposed_status)} />
        <span className="subtle nowrap">{statusText(p.proposed_status)}</span>
      </span>
      <span className="row-tight">
        <Button size="sm" disabled={busy} onClick={onApply}>Apply</Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={onReject}>Reject</Button>
      </span>
    </div>
  );
};
