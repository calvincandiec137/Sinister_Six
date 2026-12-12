import React, { useState } from 'react';
import { api, ApiError } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { ChannelId, DraftResponse, PolicyVerdict } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { isEdited, restorePlaceholders } from '../../lib/text';
import { Badge } from '../../components/Badge';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Select, Textarea } from '../../components/Field';
import { Table } from '../../components/Table';
import { ApprovalCard } from '../../components/ApprovalCard';
import { Skeleton } from '../../components/Layout';
import { DeviceFrame, StatusTrack, approvalStage } from '../../components/Tracks';
import { useProject } from './context';

const TONE_LABEL: Record<string, string> = { short: 'Short', friendly: 'Friendly', formal: 'Formal', plain: 'Plain template' };

const Verdict: React.FC<{ v: PolicyVerdict; title: string }> = ({ v, title }) => {
  const failed = v.results.filter((r) => !r.pass);
  return (
    <details className="stack-2" aria-live="polite">
      <summary className="row-tight" style={{ fontSize: 13 }}>
        <Badge tone={v.allowed ? 'confirmed' : 'missing'}>{v.allowed ? 'Policy: allowed' : 'Policy: blocked'}</Badge>
        <span className="subtle">{title}{failed.length ? ` — ${failed.map((r) => r.reason).join(' ')}` : ` · ${v.results.length} checks passed`}</span>
      </summary>
      <div style={{ marginTop: 8 }}>
        <Table headers={['Rule', 'Result', 'Reason']} stackOnMobile={false}>
          {v.results.map((r) => (
            <tr key={r.rule}><td>{r.rule}</td><td><Badge tone={r.pass ? 'confirmed' : 'missing'}>{r.pass ? 'Pass' : 'Block'}</Badge></td><td>{r.reason}</td></tr>
          ))}
        </Table>
      </div>
    </details>
  );
};

/** Right side of "Ask client": tone variants, editor, client-facing preview, approval. Never sends. */
export const DraftPanel: React.FC = () => {
  const { ws, reload } = useProject();
  const { showToast } = useDemo();
  const { busy, error, setError, run } = useAction();
  const [draft, setDraft] = useState<DraftResponse | null>(null);
  const [tone, setTone] = useState<string>('friendly');
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [channel, setChannel] = useState<ChannelId>('gmail');
  const pid = ws.project.id;
  const round = ws.question_round;
  const selected = round?.questions.filter((q) => q.selected) ?? [];
  const latest = ws.approvals[0];

  const generate = (useTemplate = false) => run('draft', async () => {
    const d = await api.draft(pid, { channel, use_template: useTemplate });
    setDraft(d);
    setTexts(Object.fromEntries(d.variants.map((v) => [v.tone, v.body])));
    setTone(d.variants.find((v) => v.tone === 'friendly') ? 'friendly' : d.variants[0].tone);
    showToast(d.mode === 'ai' ? 'Drafted three tone variants' : 'Plain template draft ready');
  });

  const variant = draft?.variants.find((v) => v.tone === tone);
  const current = variant ? texts[tone] ?? variant.body : '';
  const edited = variant ? isEdited(variant.body, current) : false;
  const policyErr = error instanceof ApiError && error.code === 'POLICY_BLOCKED' ? (error.details as PolicyVerdict) : null;
  // A sent message belongs to an earlier round once a new draft round exists: don't show it as the current state.
  const newRoundAfterSend = (latest?.status === 'sent_manually' || latest?.status === 'sent') && round?.status === 'draft' && !draft;
  const stage = newRoundAfterSend ? 'none' : approvalStage(latest, !!draft, !!draft && latest?.draft_id !== draft.draft_id);

  const submit = () => run('submit', async () => {
    if (!draft || !variant) return;
    await api.submitApproval(pid, { draft_id: draft.draft_id, tone, final_text: current, edited });
    showToast('Sent to the approval queue. Nothing was sent to the client.');
    await reload();
  });

  return (
    <div className="stack-4">
      <div className="stack-2">
        <span className="section-label">Message status</span>
        <StatusTrack stage={stage}
          note={newRoundAfterSend ? 'Your previous message was sent. This is a new round of questions — draft a new message when ready.'
            : latest?.status === 'rejected' && stage !== 'draft' ? 'Your last submission was rejected. Generate a new draft.'
            : stage === 'none' ? 'No message drafted yet.' : undefined} />
      </div>

      {!round || selected.length === 0 ? (
        <Banner tone="info">Select at least one question on the left to draft a message.</Banner>
      ) : (
        <div className="stack-3">
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div style={{ minWidth: 150 }}>
              <Select id="draft-channel" label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as ChannelId)}>
                <option value="gmail">Gmail</option>
                <option value="whatsapp">WhatsApp</option>
              </Select>
            </div>
            <Button variant={draft ? 'secondary' : 'primary'} disabled={!!busy} onClick={() => generate(false)}>
              {busy === 'draft' ? 'Drafting…' : draft ? 'Regenerate' : `Draft message (${selected.length} question${selected.length === 1 ? '' : 's'})`}
            </Button>
            <Button variant="ghost" disabled={!!busy} onClick={() => generate(true)}>Use plain template</Button>
          </div>
          <p className="subtle">
            The AI writes only the greeting, intro and closing. Your questions are inserted word for word.
            {round.status === 'sent' && ' This round was already sent; start a new round on the left to ask again.'}
          </p>
          {channel === 'gmail' && !ws.project.thread_subject && (
            <Banner tone="warning">Gmail will be sent to 02noemailid@gmail.com as default.You can change it in the Project setting at the top right of this page.</Banner>
          )}
        </div>
      )}

      {busy === 'draft' && (
        <div className="stack-3" role="status" aria-live="polite">
          <span className="sr-only">Drafting three tone variants</span>
          <Skeleton height={34} width="60%" />
          <Skeleton height={240} />
        </div>
      )}
      {!draft && busy !== 'draft' && error && <ErrorBanner error={error} />}

      {draft && busy !== 'draft' && (
        <div className="stack-3">
          {draft.ai_error && <Banner tone="warning">AI drafting unavailable ({draft.ai_error}). Showing the plain template.</Banner>}
          {draft.dropped.length > 0 && (
            <Banner tone="info">{draft.dropped.length} AI variant{draft.dropped.length === 1 ? '' : 's'} failed the safety checks and {draft.dropped.length === 1 ? 'was' : 'were'} dropped ({draft.dropped.map((d) => TONE_LABEL[d.tone] ?? d.tone).join(', ')}).</Banner>
          )}
          <div className="row-between">
            <div className="segmented" role="group" aria-label="Tone">
              {draft.variants.map((v) => (
                <button key={v.tone} type="button" aria-pressed={v.tone === tone} onClick={() => setTone(v.tone)}>{TONE_LABEL[v.tone] ?? v.tone}</button>
              ))}
            </div>
            {variant && (
              <div className="row-tight">
                <Badge tone={variant.source === 'ai' ? 'violet' : 'neutral'}>{variant.source === 'ai' ? 'AI wrapper' : 'Fixed template'}</Badge>
                {edited && <Badge tone="violet">Edited by you</Badge>}
              </div>
            )}
          </div>
          {draft.fallback_copy_status === 'pending_approval' && tone === 'plain' && (
            <p className="subtle">Plain template wording is a placeholder pending approval.</p>
          )}
          {variant && (
            <>
              <Textarea id="draft-body" label="Your editor" value={current} rows={10}
                onChange={(e) => { setTexts((t) => ({ ...t, [tone]: e.target.value })); setError(null); }} />
              {edited && <div><Button size="sm" variant="ghost" onClick={() => setTexts((t) => ({ ...t, [tone]: variant.body }))}>Undo my edits</Button></div>}
              <div className="stack-2">
                <span className="section-label">What the client will see</span>
                <DeviceFrame channel={draft.channel} subject={variant.subject} to={ws.client.name}>
                  {restorePlaceholders(current, draft.placeholders)}
                </DeviceFrame>
                <span className="subtle">Names are restored only in your browser. The AI only saw placeholders like [NAME_1].</span>
              </div>
              <Verdict v={policyErr ?? variant.verdict} title={policyErr ? 'Checked on your edited text' : edited ? 'Generated text; your edits are re-checked on submit' : 'Generated text'} />
              <ErrorBanner error={policyErr ? null : error} />
              <div className="row">
                <Button variant="primary" disabled={!!busy || !current.trim() || (!edited && !variant.verdict.allowed)} onClick={submit}>
                  {busy === 'submit' ? 'Submitting…' : 'Send for approval'}
                </Button>
                <span className="subtle">Approval is separate. Approved Gmail drafts can be sent here; WhatsApp remains manual.</span>
              </div>
            </>
          )}
        </div>
      )}

      <section className="stack-3" aria-labelledby="approvals-h">
        <h2 id="approvals-h" className="section-label">Approvals for this project</h2>
        {ws.approvals.length === 0 ? <p className="subtle">Nothing submitted yet.</p> : ws.approvals.map((a) => (
          <ApprovalCard key={a.id} a={{ ...a, client_name: ws.client.name }} onChange={reload} />
        ))}
      </section>
    </div>
  );
};
