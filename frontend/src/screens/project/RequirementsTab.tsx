import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Decision, Priority, Registry } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { checklistItems, checklistProgress } from '../../lib/readiness';
import { Badge } from '../../components/Badge';
import { SlotGlyph, statusText } from '../../components/BriefMap';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input, Select, Textarea } from '../../components/Field';
import { LedgerRow } from '../../components/LedgerRow';
import { useProject } from './context';

const PRIORITY_TONE: Record<Priority, 'missing' | 'unclear' | 'neutral'> = { critical: 'missing', important: 'unclear', optional: 'neutral' };

/** Actions for one checklist (template or custom) item. Same API calls as the former Requirements tab. */
const ChecklistDetail: React.FC<{ d: Decision }> = ({ d }) => {
  const { ws, update } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [resolving, setResolving] = useState(false);
  const [value, setValue] = useState('');
  const pid = ws.project.id;
  const isOpen = d.status === 'missing' || d.status === 'unclear';

  return (
    <div className="stack-3">
      {d.description && <p className="muted" style={{ fontSize: 14 }}>{d.description}</p>}
      {d.quote && <blockquote className="quote-block tone-unclear" style={{ margin: 0 }}>“{d.quote}”</blockquote>}
      {d.user_value && <p style={{ fontSize: 14 }}><span className="subtle">Value: </span><span className="strong">{d.user_value}</span></p>}
      <div className="meta-line">
        <span><strong>Priority:</strong> {d.priority}{d.blocking ? ' · blocks quoting/building' : ''}</span>
        <span><strong>Source:</strong> {d.kind === 'template' ? 'Project template (a recommendation, not a client statement)' : 'Added by you'}</span>
      </div>
      {isOpen && d.suggested_question && <p className="subtle"><strong>Suggested question:</strong> {d.suggested_question}</p>}

      {resolving ? (
        <div className="row" style={{ alignItems: 'flex-end', maxWidth: 560 }}>
          <div style={{ flex: '1 1 240px' }}>
            <Input id={`resolve-${d.decision_id}`} label="Confirmed value (from the client)" value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
          <Button size="sm" variant="primary" disabled={!!busy || !value.trim()}
            onClick={() => run('resolve', async () => { update(await api.updateDecisions(pid, [{ decision_id: d.decision_id, value: value.trim(), status: 'confirmed' }])); showToast(`${d.label} resolved`); })}>
            Save
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setResolving(false)}>Cancel</Button>
        </div>
      ) : (
        <div className="row-tight">
          {isOpen ? (
            <>
              <Button size="sm" onClick={() => { setResolving(true); setValue(''); }}>Mark resolved</Button>
              <Button size="sm" disabled={!!busy}
                onClick={() => run('na', async () => { update(await api.updateDecisions(pid, [{ decision_id: d.decision_id, status: 'not_applicable' }])); showToast(`${d.label}: not applicable`); })}>
                Not applicable
              </Button>
              <Button size="sm" variant="danger" disabled={!!busy}
                onClick={() => run('rm', async () => { update(await api.updateDecisions(pid, [{ decision_id: d.decision_id, removed: true }])); showToast(`${d.label} removed`); })}>
                Remove
              </Button>
            </>
          ) : (
            <Button size="sm" disabled={!!busy}
              onClick={() => run('reopen', async () => { update(await api.updateDecisions(pid, [{ decision_id: d.decision_id, status: 'missing' }])); showToast(`${d.label} reopened`); })}>
              Reopen
            </Button>
          )}
        </div>
      )}
      <ErrorBanner error={error} />
    </div>
  );
};

/** Project-type checklist + custom requirements (formerly the Requirements tab). */
export const ChecklistSection: React.FC = () => {
  const { ws, update } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [registry, setRegistry] = useState<Registry | null>(null);
  const [type, setType] = useState(ws.project.project_type ?? '');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [label, setLabel] = useState('');
  const [desc, setDesc] = useState('');
  const [priority, setPriority] = useState<Priority>('important');
  const [question, setQuestion] = useState('');
  const [blocking, setBlocking] = useState(false);

  useEffect(() => { api.registry().then(setRegistry).catch(() => undefined); }, []);
  useEffect(() => setType(ws.project.project_type ?? ''), [ws.project.project_type]);

  const pid = ws.project.id;
  const items = checklistItems(ws.decisions);
  const prog = checklistProgress(ws.decisions);

  return (
    <section className="stack-3" aria-labelledby="checklist-h" id="checklist">
      <div className="row-between">
        <div className="stack-1">
          <h2 id="checklist-h">Checklist{ws.project.project_type_label ? ` for ${ws.project.project_type_label.toLowerCase()}` : ''}</h2>
          <span className="subtle">
            {items.length ? `${prog.confirmed} of ${prog.applicable} applicable items confirmed. ` : ''}
            Recommendations for this kind of project, plus your own items. Not client statements.
          </span>
        </div>
        <div className="row-tight" style={{ alignItems: 'flex-end' }}>
          <div style={{ minWidth: 190 }}>
            <Select id="req-type" label="Project type" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="">Not set</option>
              {registry?.project_types.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
            </Select>
          </div>
          <Button size="sm" disabled={!!busy || type === (ws.project.project_type ?? '')}
            onClick={() => run('type', async () => {
              update(await api.patchProject(pid, type ? { project_type: type } : { clear_project_type: true }));
              showToast('Project type saved');
            })}>Apply</Button>
          <Button size="sm" onClick={() => setAdding((v) => !v)} aria-expanded={adding}>{adding ? 'Close' : 'Add requirement'}</Button>
        </div>
      </div>
      <ErrorBanner error={error} />

      {adding && (
        <div className="br-card br-card-sm stack-3">
          <div className="grid-2">
            <Input id="add-label" label="Requirement" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Hindi translation" />
            <Select id="add-priority" label="Priority" value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
              <option value="critical">Critical</option>
              <option value="important">Important</option>
              <option value="optional">Optional</option>
            </Select>
          </div>
          <Textarea id="add-desc" label="Description (optional)" value={desc} rows={2} onChange={(e) => setDesc(e.target.value)} />
          <Input id="add-q" label="Question to ask the client (optional)" value={question} onChange={(e) => setQuestion(e.target.value)} />
          <label className="row-tight" style={{ fontSize: 14 }}><input type="checkbox" checked={blocking} onChange={(e) => setBlocking(e.target.checked)} /> Blocks quoting/building until resolved</label>
          <div>
            <Button variant="primary" disabled={!!busy || !label.trim()}
              onClick={() => run('add', async () => {
                update(await api.addRequirement(pid, { label: label.trim(), description: desc, priority, suggested_question: question || undefined, blocking }));
                setLabel(''); setDesc(''); setQuestion(''); setAdding(false);
                showToast('Requirement added');
              })}>Add requirement</Button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <p className="subtle">{ws.project.project_type ? 'This project type has no extra items.' : 'Choose a project type to load its checklist, or add your own requirement.'}</p>
      ) : (
        <div className="ledger">
          {items.map((d) => (
            <LedgerRow key={d.decision_id} id={d.decision_id} open={openId === d.decision_id}
              onToggle={() => setOpenId(openId === d.decision_id ? null : d.decision_id)}
              glyph={<SlotGlyph status={d.status} title={statusText(d.status)} />}
              label={d.label}
              preview={d.user_value ?? d.quote ?? d.description ?? ''}
              previewEmpty={!d.user_value && !d.quote}
              previewTitle={d.user_value ?? d.quote ?? d.description}
              trailing={<>
                <Badge tone={PRIORITY_TONE[d.priority]}>{d.priority}</Badge>
                <span className="subtle nowrap hide-on-mobile">{statusText(d.status)}</span>
              </>}>
              <ChecklistDetail d={d} />
            </LedgerRow>
          ))}
        </div>
      )}
    </section>
  );
};
