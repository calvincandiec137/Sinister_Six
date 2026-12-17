import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import type { ProposalFeature, ProposalState, ProposalTask } from '../../types/api';
import { useProject } from './context';
import { useAction } from '../../api/useAsync';
import { useDemo } from '../../store/demoStore';
import { Badge } from '../../components/Badge';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input } from '../../components/Field';
import { LoadingBlock } from '../../components/Layout';
import { formatHours, formatINR } from './proposalFormat';

const updateFeature = (items: ProposalFeature[], key: string, patch: Partial<ProposalFeature>) =>
  items.map((item) => item.key === key ? { ...item, ...patch } : item);

const TaskRow: React.FC<{ task: ProposalTask; projectId: number; onUpdate: (state: ProposalState) => void }> = ({ task, projectId, onUpdate }) => {
  const { busy, error, run } = useAction();
  const [hours, setHours] = useState(task.hours);
  return (
    <div className="row-between" style={{ padding: '10px 0', borderTop: '1px solid var(--line)', gap: 12 }}>
      <div className="stack-1" style={{ minWidth: 0 }}>
        <span className="strong">{task.name}</span>
        <span className="subtle">{task.source_text}{task.quantity > 1 ? ` · ${task.quantity} units` : ''}</span>
      </div>
      <div className="row-tight" style={{ flexShrink: 0 }}>
        <label className="sr-only" htmlFor={`hours-${task.id}`}>Hours for {task.name}</label>
        <input id={`hours-${task.id}`} className="input input-sm" type="number" min="0" step="0.5" value={hours}
          onChange={(e) => setHours(e.target.value)} onBlur={() => {
            if (hours !== task.hours) run('edit', async () => onUpdate(await api.patchProposalTask(projectId, task.id, { hours })));
          }} />
        <span className="subtle">h</span>
        <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => run('delete', async () => onUpdate(await api.deleteProposalTask(projectId, task.id)))}>Remove</Button>
      </div>
      <ErrorBanner error={error} />
    </div>
  );
};

export const ProposalTab: React.FC = () => {
  const { ws } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [state, setState] = useState<ProposalState | null>(null);
  const [features, setFeatures] = useState<ProposalFeature[]>([]);
  const [rate, setRate] = useState('');
  const [hoursPerDay, setHoursPerDay] = useState('6');
  const [deadline, setDeadline] = useState('');
  const [newTask, setNewTask] = useState({ component: '', name: '', hours: '1' });
  const [loadError, setLoadError] = useState<Error | null>(null);
  const pid = ws.project.id;

  const load = async () => {
    try {
      const next = await api.proposal(pid);
      setState(next);
      setFeatures(next.features.items.length ? next.features.items : next.suggestions);
      setRate(next.settings.hourly_rate ?? '');
      setHoursPerDay(next.settings.hours_per_day);
      setDeadline(next.settings.deadline_date ?? next.deadline_suggestion.date ?? '');
      setLoadError(null);
    } catch (e) { setLoadError(e as Error); }
  };
  useEffect(() => { void load(); }, [pid]);

  const generated = state?.proposal;
  const featureCount = features.length;
  const allTasks = useMemo(() => generated?.components.flatMap((component) => component.tasks) ?? [], [generated]);
  if (loadError) return <><ErrorBanner error={loadError} /><Button onClick={() => void load()}>Retry</Button></>;
  if (!state) return <LoadingBlock label="Loading proposal builder" cards={3} />;

  const saveState = (next: ProposalState) => { setState(next); setFeatures(next.features.items.length ? next.features.items : features); };
  const approve = () => run('approve', async () => { saveState(await api.approveBrief(pid)); showToast('Brief approved for proposal'); });
  const confirm = () => run('features', async () => {
    saveState(await api.confirmProposalFeatures(pid, features.map(({ key, name, quantity, complexity, source, custom_hours }) => ({ key, name, quantity, complexity, source, custom_hours }))));
    showToast('Feature checklist confirmed');
  });
  const generate = (replace = false) => run('generate', async () => { saveState(await api.generateProposal(pid, replace)); showToast('Work breakdown generated'); });
  const saveSettings = () => run('settings', async () => {
    saveState(await api.patchProposal(pid, { hourly_rate: rate || null, hours_per_day: hoursPerDay, deadline_date: deadline || null }));
    showToast('Proposal settings saved');
  });
  const downloadPdf = () => run('pdf', async () => {
    const blob = await api.proposalPdf(pid, state.brief_changed);
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `proposal-${ws.project.name.replace(/\W+/g, '-').toLowerCase()}.pdf`; a.click(); URL.revokeObjectURL(url);
  });
  const addTask = () => run('add', async () => {
    if (!newTask.component.trim() || !newTask.name.trim()) return;
    saveState(await api.addProposalTask(pid, { ...newTask, component: newTask.component.trim(), name: newTask.name.trim() }));
    setNewTask({ ...newTask, name: '' });
  });

  return (
    <div className="stack-4">
      <ErrorBanner error={error} />
      {state.brief_changed && <Banner tone="warning"><strong>Brief changed.</strong> The saved breakdown is unchanged. Review the changes, approve the brief again, and reconfirm features before regenerating.</Banner>}
      {state.blocked_reasons.length > 0 && !generated && <Banner tone="warning"><strong>Before generating:</strong> {state.blocked_reasons.join(' ')}</Banner>}

      <div className="row-between"><div><h2 className="section-label">Proposal builder</h2><p className="subtle">Turn the approved brief into an editable, traceable work breakdown.</p></div><div className="row-tight"><Badge tone={state.brief.approval.status === 'approved' ? 'confirmed' : 'unclear'}>Brief {state.brief.approval.status}</Badge>{generated && <Badge tone="violet">Revision {generated.revision}</Badge>}</div></div>

      <section className="br-card stack-3" aria-label="Proposal setup">
        <div className="row-between"><h3 className="section-label">1. Approve scope and confirm features</h3>{state.brief.can_approve && <Button size="sm" variant="primary" disabled={!!busy} onClick={approve}>Approve brief</Button>}</div>
        {state.brief.approval.status === 'stale' && <p className="subtle">Approval is stale because the brief changed: {state.brief.approval.changes.join(' · ')}</p>}
        {featureCount === 0 ? <p className="subtle">No feature suggestions were found in the confirmed brief.</p> : <div className="stack-2">{features.map((feature) => (
          <div className="row-between" key={feature.key} style={{ gap: 12 }}><div className="stack-1"><strong>{feature.name}</strong><span className="subtle">{feature.source ? `From ${feature.source.label ?? feature.source.decision_id}` : 'Supporting feature'}{feature.tasks?.length ? ` · ${feature.tasks.length} tasks` : ''}</span></div><div className="row-tight"><input className="input input-sm" aria-label={`Quantity for ${feature.name}`} type="number" min="0" value={feature.quantity ?? ''} onChange={(e) => setFeatures(updateFeature(features, feature.key, { quantity: e.target.value === '' ? null : Number(e.target.value) }))} /><select className="input input-sm" aria-label={`Complexity for ${feature.name}`} value={feature.complexity} onChange={(e) => setFeatures(updateFeature(features, feature.key, { complexity: e.target.value as ProposalFeature['complexity'] }))}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div></div>
        ))}<Button size="sm" disabled={!!busy || state.brief.approval.status !== 'approved'} onClick={confirm}>Confirm feature checklist</Button></div>}
      </section>

      <section className="br-card stack-3" aria-label="Estimate settings"><h3 className="section-label">2. Estimate settings</h3><div className="grid-3"><Input id="proposal-rate" label="Hourly rate (₹)" type="number" min="0" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} /><Input id="proposal-day" label="Hours per day" type="number" min="0.5" step="0.5" value={hoursPerDay} onChange={(e) => setHoursPerDay(e.target.value)} /><Input id="proposal-deadline" label="Deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></div><Button size="sm" disabled={!!busy} onClick={saveSettings}>Save settings</Button>{state.deadline.message && <p className="subtle">{state.deadline.message}</p>}</section>

      <section className="br-card stack-3" aria-label="Work breakdown"><div className="row-between"><h3 className="section-label">3. Work breakdown</h3><div className="row-tight"><Button size="sm" variant="primary" disabled={!!busy || state.features.status !== 'confirmed'} onClick={() => generate()}> {generated ? 'Regenerate' : 'Generate'} </Button>{generated && <Button size="sm" disabled={!!busy} onClick={() => void downloadPdf()}>Download PDF</Button>}</div></div>
        {!generated ? <p className="subtle">Confirm the checklist, then generate a breakdown with task-level hours and sources.</p> : <><div className="inspector-metrics"><div className="inspector-metric"><span className="m-label">Total hours</span><span className="m-val">{formatHours(generated.total_hours)}</span></div><div className="inspector-metric"><span className="m-label">Estimated total</span><span className="m-val">{formatINR(generated.total)}</span></div><div className="inspector-metric"><span className="m-label">Tasks</span><span className="m-val">{allTasks.length}</span></div></div>{generated.components.map((component) => <div className="stack-1" key={component.name}><div className="row-between"><strong>{component.name}</strong><span className="subtle">{formatHours(component.hours)} · {formatINR(component.cost)}</span></div>{component.tasks.map((task) => <TaskRow key={task.id} task={task} projectId={pid} onUpdate={saveState} />)}</div>)}<div className="row" style={{ alignItems: 'flex-end' }}><Input id="new-component" label="Component" value={newTask.component} onChange={(e) => setNewTask({ ...newTask, component: e.target.value })} placeholder="e.g. Handover" /><Input id="new-task" label="Add task" value={newTask.name} onChange={(e) => setNewTask({ ...newTask, name: e.target.value })} placeholder="Task name" /><Input id="new-hours" label="Hours" type="number" min="0" step="0.5" value={newTask.hours} onChange={(e) => setNewTask({ ...newTask, hours: e.target.value })} /><Button size="sm" onClick={addTask}>Add task</Button></div></>}
      </section>
      {state.open_questions.length > 0 && <p className="subtle">Open questions remain in the brief: {state.open_questions.map((q) => q.label).join(', ')}.</p>}
    </div>
  );
};

