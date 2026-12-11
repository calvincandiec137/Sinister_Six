import React, { useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Decision, Status } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input, Select } from '../../components/Field';
import { useProject } from './context';

export const ORIGIN_LABEL: Record<string, string> = {
  request: 'From original request', reply: 'From client reply (accepted by you)', edit: 'Edited by you',
  scope: 'Scope change approved by you', none: '',
};

/** Expanded body of a decision ledger row: exact evidence, why, origin, and the same edit/save
 *  behaviour as before (PATCH /decisions with {decision_id, status, value?}). */
export const DecisionDetail: React.FC<{ d: Decision }> = ({ d }) => {
  const { ws, update } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const [status, setStatus] = useState<Status>(d.status);

  const save = () =>
    run('save', async () => {
      const upd = { decision_id: d.decision_id, status, ...(value.trim() ? { value: value.trim() } : {}) };
      update(await api.updateDecisions(ws.project.id, [upd]));
      setEditing(false);
      showToast(`Saved ${d.label}`);
    });

  const flags = d.flags.filter((f) => f.kind === 'vague' || f.kind === 'hedge');
  const open = d.status === 'missing' || d.status === 'unclear';
  const tone = d.status === 'unclear' ? 'tone-unclear' : d.status === 'missing' ? 'tone-missing' : '';

  return (
    <div className="stack-3">
      {d.quote ? (
        <blockquote className={`quote-block ${tone}`} style={{ margin: 0 }} aria-label="Exact client quote">“{d.quote}”</blockquote>
      ) : !d.user_value ? (
        <p className="subtle">{d.status === 'not_applicable' ? 'Marked not applicable to this project.' : 'The client has not said anything about this yet.'}</p>
      ) : null}
      {d.user_value && <p style={{ fontSize: 14 }}><span className="subtle">Your value: </span><span className="strong">{d.user_value}</span></p>}
      {flags.length > 0 && (
        <div className="row-tight">
          {flags.map((f, i) => <Badge key={i} tone="unclear">{f.kind === 'hedge' ? 'Hedge' : 'Vague'}: {f.text}</Badge>)}
        </div>
      )}
      <div className="meta-line">
        <span><strong>Why:</strong> {d.reason}</span>
        {ORIGIN_LABEL[d.origin] && <span><strong>Source:</strong> {ORIGIN_LABEL[d.origin]}</span>}
        {d.kind !== 'canonical' && <span><strong>Type:</strong> {d.kind === 'template' ? 'Project template' : 'Added by you'}</span>}
        <span><strong>Version:</strong> {d.version}</span>
      </div>
      {open && d.suggested_question && (
        <p className="subtle"><strong>Suggested question:</strong> {d.suggested_question}</p>
      )}

      {editing ? (
        <div className="stack-2" style={{ maxWidth: 520 }}>
          <Select id={`status-${d.decision_id}`} label="Status" value={status} onChange={(e) => setStatus(e.target.value as Status)}>
            <option value="confirmed">Confirmed</option>
            <option value="unclear">Unclear</option>
            <option value="missing">Missing</option>
            <option value="not_applicable">Not applicable</option>
          </Select>
          <Input id={`value-${d.decision_id}`} label={`Value for ${d.label}`} value={value} onChange={(e) => setValue(e.target.value)}
            hint={status === 'confirmed' && !d.quote && !d.user_value ? 'A value is required to confirm.' : 'Leave empty to keep the current evidence.'} />
          <ErrorBanner error={error} />
          <div className="row-tight">
            <Button size="sm" variant="primary" disabled={!!busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</Button>
            <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
          </div>
        </div>
      ) : (
        <div>
          <Button size="sm" onClick={() => { setEditing(true); setStatus(d.status === 'missing' ? 'confirmed' : d.status); setValue(d.user_value ?? ''); }}>
            Review / edit
          </Button>
        </div>
      )}
    </div>
  );
};
