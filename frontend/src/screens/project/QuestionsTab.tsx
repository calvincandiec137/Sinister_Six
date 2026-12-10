import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Question } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { copyText, move } from '../../lib/text';
import { Badge } from '../../components/Badge';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input, Textarea } from '../../components/Field';
import { useProject } from './context';

/** Left side of "Ask client": select, order and edit the questions for this round. */
export const QuestionsPanel: React.FC = () => {
  const { ws, update, label } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const round = ws.question_round;
  const [items, setItems] = useState<Question[]>(round?.questions ?? []);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [newQ, setNewQ] = useState('');

  useEffect(() => setItems(round?.questions ?? []), [round]);

  const pid = ws.project.id;
  const editable = round?.status === 'draft';
  const dirty = JSON.stringify(items.map((q) => [q.id, q.text, q.selected])) !== JSON.stringify((round?.questions ?? []).map((q) => [q.id, q.text, q.selected]));
  const selected = items.filter((q) => q.selected);
  const openWeight = ws.decisions.filter((d) => d.status === 'missing' || d.status === 'unclear').reduce((s, d) => s + d.weight, 0);
  const closes = new Set(selected.flatMap((q) => q.closes));
  const closedWeight = ws.decisions.filter((d) => closes.has(d.decision_id) && (d.status === 'missing' || d.status === 'unclear')).reduce((s, d) => s + d.weight, 0);
  const leftForLater = ws.missing.filter((m) => !closes.has(m.requirement_id)).map((m) => m.label);
  const plain = selected.map((q, i) => `${i + 1}. ${q.text}`).join('\n');

  const save = () => run('save', async () => {
    update(await api.putQuestions(pid, items.map((q) => ({ id: q.id, text: q.text, selected: q.selected }))));
    showToast('Questions saved');
  });

  if (!round) {
    return <EmptyState title="No questions yet" body="Questions appear after the request is analysed." />;
  }

  return (
    <div className="stack-3">
      <div className="row-between">
        <span className="section-label">Questions · {selected.length} selected</span>
        <span className="subtle">close {closedWeight} of {openWeight} open weight · max 5</span>
      </div>
      {!editable && (
        <Banner tone="info" action={<Button size="sm" disabled={!!busy} onClick={() => run('regen', async () => { update(await api.regenerateQuestions(pid)); showToast('New question round created'); })}>Start a new round</Button>}>
          These questions were sent{round.sent_at ? ` on ${new Date(round.sent_at).toLocaleDateString()}` : ''}. Replies are matched against this numbering.
        </Banner>
      )}
      <div className="stack-1">
        {items.map((q, idx) => (
          <div key={q.id} className="question-row">
            <label className="row" style={{ alignItems: 'flex-start', flex: 1 }}>
              <input type="checkbox" checked={q.selected} disabled={!editable}
                onChange={(e) => setItems((prev) => prev.map((x) => (x.id === q.id ? { ...x, selected: e.target.checked } : x)))}
                style={{ width: 20, height: 20, marginTop: 4 }} aria-label={`Select question ${idx + 1}`} />
              <div className="stack-1" style={{ flex: 1 }}>
                {editingId === q.id ? (
                  <Textarea id={`q-${q.id}`} label={`Edit question ${idx + 1}`} value={q.text} rows={3}
                    onChange={(e) => setItems((prev) => prev.map((x) => (x.id === q.id ? { ...x, text: e.target.value } : x)))} />
                ) : (
                  <span style={{ fontSize: 14 }}><strong className="strong">{idx + 1}.</strong> {q.text}</span>
                )}
                <span className="subtle row-tight">
                  {q.closes.length ? `closes ${q.closes.map(label).join(', ')}` : 'custom question'}
                  {q.edited && <Badge tone="violet">Edited by you</Badge>}
                  {q.source === 'scope' && <Badge tone="unclear">Scope confirmation</Badge>}
                  {q.source === 'template' && <Badge tone="neutral">From template</Badge>}
                  {q.stale && <Badge tone="neutral">Already answered</Badge>}
                </span>
              </div>
            </label>
            {editable && (
              <div className="row-tight">
                <Button size="sm" variant="ghost" aria-label={`Move question ${idx + 1} up`} disabled={idx === 0} onClick={() => setItems((p) => move(p, idx, -1))}>↑</Button>
                <Button size="sm" variant="ghost" aria-label={`Move question ${idx + 1} down`} disabled={idx === items.length - 1} onClick={() => setItems((p) => move(p, idx, 1))}>↓</Button>
                <Button size="sm" variant="ghost" onClick={() => setEditingId(editingId === q.id ? null : q.id)}>{editingId === q.id ? 'Done' : 'Edit'}</Button>
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="subtle"><strong>Left for later:</strong> {leftForLater.length ? leftForLater.join(', ') : 'None'}</p>
      <ErrorBanner error={error} />
      <div className="row-tight">
        {editable && <Button variant={dirty ? 'primary' : 'secondary'} disabled={!!busy || !dirty} onClick={save}>{busy === 'save' ? 'Saving…' : 'Save changes'}</Button>}
        <Button disabled={selected.length === 0} onClick={async () => showToast((await copyText(plain)) ? 'Copied questions' : 'Copy failed. Select the text and copy it manually.')}>Copy selected</Button>
        {editable && <Button variant="ghost" disabled={!!busy} onClick={() => run('regen', async () => { update(await api.regenerateQuestions(pid)); showToast('Questions regenerated'); })}>Regenerate</Button>}
      </div>
      {dirty && <p className="subtle" style={{ color: 'var(--unclear)' }}>Unsaved changes. Save before drafting — the message uses the saved questions.</p>}
      {editable && (
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 220px' }}>
            <Input id="q-new" label="Add your own question" value={newQ} onChange={(e) => setNewQ(e.target.value)} />
          </div>
          <Button disabled={!!busy || newQ.trim().length < 3}
            onClick={() => run('add', async () => { update(await api.addQuestion(pid, newQ.trim())); setNewQ(''); showToast('Question added'); })}>Add</Button>
        </div>
      )}
    </div>
  );
};
