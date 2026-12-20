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
import { ConfirmModal } from '../../components/Modal';
import { formatHours, formatINR } from './proposalFormat';
import { demoKindForProject } from '../../mock/fixtures';

const updateFeature = (items: ProposalFeature[], key: string | null, patch: Partial<ProposalFeature>) =>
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
        <input id={`hours-${task.id}`} className="br-input br-input-sm" style={{ width: 80 }} type="number" min="0" step="0.5" value={hours}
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

export const LegacyProposalTab: React.FC = () => {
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
          <div className="row-between" key={feature.key} style={{ gap: 12 }}><div className="stack-1"><strong>{feature.name}</strong><span className="subtle">{feature.source ? `From ${feature.source.label ?? feature.source.decision_id}` : 'Supporting feature'}{feature.tasks?.length ? ` · ${feature.tasks.length} tasks` : ''}</span></div><div className="row-tight"><input className="br-input br-input-sm" style={{ width: 84 }} aria-label={`Quantity for ${feature.name}`} type="number" min="0" value={feature.quantity ?? ''} onChange={(e) => setFeatures(updateFeature(features, feature.key, { quantity: e.target.value === '' ? null : Number(e.target.value) }))} /><select className="br-select br-input-sm" aria-label={`Complexity for ${feature.name}`} value={feature.complexity} onChange={(e) => setFeatures(updateFeature(features, feature.key, { complexity: e.target.value as ProposalFeature['complexity'] }))}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></div></div>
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

type FeatureDraft = ProposalFeature;

function featureKey(feature: FeatureDraft, index: number): string {
  return feature.key ?? `custom:${feature.name.trim().toLowerCase()}:${index}`;
}

function mergeFeatureState(next: ProposalState, current: FeatureDraft[]): FeatureDraft[] {
  const previous = new Map(current.filter((item) => item.key).map((item) => [item.key, item]));
  const source = next.features.items.length ? next.features.items : next.suggestions;
  return source.map((item) => ({ ...previous.get(item.key), ...item }));
}

const FeatureEditor: React.FC<{
  feature: FeatureDraft;
  index: number;
  onChange: (index: number, patch: Partial<FeatureDraft>) => void;
  onRemove: (index: number) => void;
}> = ({ feature, index, onChange, onRemove }) => (
  <div className="stack-2" style={{ padding: '12px 0', borderTop: '1px solid var(--line)' }}>
    <div className="row-between" style={{ gap: 12, alignItems: 'flex-start' }}>
      <div className="stack-1" style={{ minWidth: 0 }}>
        {feature.key ? <strong>{feature.name}</strong> : (
          <Input id={`feature-name-${index}`} label="Custom feature name" value={feature.name}
            onChange={(e) => onChange(index, { name: e.target.value })} />
        )}
        <span className="subtle">
          {feature.source ? `From ${feature.source.label ?? feature.source.decision_id}` : 'Custom feature'}
          {feature.supporting ? ' · Supporting task' : ''}
        </span>
      </div>
      <Button size="sm" variant="ghost" onClick={() => onRemove(index)}>Remove</Button>
    </div>
    <div className="row" style={{ alignItems: 'flex-end' }}>
      {feature.repeatable ? <Input id={`feature-quantity-${index}`} label={`Quantity (${feature.unit || 'units'})`} type="number" min="1" step="1"
        value={feature.quantity ?? ''} onChange={(e) => onChange(index, { quantity: e.target.value ? Number(e.target.value) : null })} /> : null}
      {feature.key && !feature.supporting ? <label className="stack-1" htmlFor={`feature-complexity-${index}`}><span className="br-label">Complexity</span><select id={`feature-complexity-${index}`} className="br-select" value={feature.complexity} onChange={(e) => onChange(index, { complexity: e.target.value as FeatureDraft['complexity'] })}><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option></select></label> : null}
      {!feature.key ? <Input id={`feature-hours-${index}`} label="Estimated hours" type="number" min="0.5" step="0.5" value={feature.custom_hours ?? ''}
        onChange={(e) => onChange(index, { custom_hours: e.target.value })} /> : null}
    </div>
  </div>
);

const EditableTask: React.FC<{
  task: ProposalTask;
  components: string[];
  projectId: number;
  onUpdate: (state: ProposalState) => void;
}> = ({ task, components, projectId, onUpdate }) => {
  const { busy, error, run } = useAction();
  const [name, setName] = useState(task.name);
  const [component, setComponent] = useState(task.component);
  const [hours, setHours] = useState(task.hours);
  const save = () => run('save', async () => {
    onUpdate(await api.patchProposalTask(projectId, task.id, { name, component, hours }));
  });
  return (
    <div className="stack-2" style={{ padding: '12px 0', borderTop: '1px solid var(--line)' }}>
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <Input id={`task-name-${task.id}`} label="Task" value={name} onChange={(e) => setName(e.target.value)} />
        <label className="stack-1" htmlFor={`task-component-${task.id}`}><span className="br-label">Component</span><select id={`task-component-${task.id}`} className="br-select" value={component} onChange={(e) => setComponent(e.target.value)}>{components.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <Input id={`task-hours-${task.id}`} label="Hours" type="number" min="0.5" step="0.5" value={hours} onChange={(e) => setHours(e.target.value)} />
        <Button size="sm" variant="primary" disabled={!!busy} onClick={save}>Save</Button>
        <Button size="sm" variant="danger" disabled={!!busy} onClick={() => run('delete', async () => onUpdate(await api.deleteProposalTask(projectId, task.id)))}>Remove</Button>
      </div>
      <div className="row-tight"><Badge tone={task.source_kind === 'manual' ? 'violet' : task.source_kind === 'supporting' ? 'neutral' : 'confirmed'}>{task.source_kind === 'manual' ? 'Added or edited manually' : task.source_kind === 'supporting' ? 'Supporting task' : 'Requirement task'}</Badge><span className="subtle">{task.source_text}{task.quantity > 1 ? ` · ${task.quantity} units` : ''}</span>{task.is_manually_edited && <span className="subtle">Manual hours preserved on regeneration</span>}</div>
      <ErrorBanner error={error} />
    </div>
  );
};

export const ProposalTab: React.FC = () => {
  const { ws } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [state, setState] = useState<ProposalState | null>(null);
  const [features, setFeatures] = useState<FeatureDraft[]>([]);
  const [rate, setRate] = useState('');
  const [hoursPerDay, setHoursPerDay] = useState('6');
  const [deadline, setDeadline] = useState('');
  const [newFeatureName, setNewFeatureName] = useState('');
  const [newComponent, setNewComponent] = useState('');
  const [newTask, setNewTask] = useState({ component: '', name: '', hours: '1' });
  const [rename, setRename] = useState<{ old: string; value: string } | null>(null);
  const [deleteComponent, setDeleteComponent] = useState<string | null>(null);
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [acknowledgeOpen, setAcknowledgeOpen] = useState(false);
  const [saveBeforePdfOpen, setSaveBeforePdfOpen] = useState(false);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const pid = ws.project.id;

  const load = async () => {
    try {
      const next = await api.proposal(pid);
      const reqRaw = ws.messages.find((m) => m.kind === 'request')?.raw_text;
      const isDemo = !!demoKindForProject(reqRaw, ws.client.business);
      setState(next);
      setFeatures(mergeFeatureState(next, features));
      setRate(next.settings.hourly_rate ?? (isDemo ? '1500' : ''));
      setHoursPerDay(next.settings.hours_per_day);
      setDeadline(next.settings.deadline_date ?? next.deadline_suggestion.date ?? '');
      setLoadError(null);
    } catch (e) { setLoadError(e as Error); }
  };
  useEffect(() => { void load(); }, [pid]);

  const generated = state?.proposal;
  const components = generated?.components ?? [];
  const componentNames = components.map((item) => item.name);
  const allTasks = useMemo(() => components.flatMap((item) => item.tasks), [components]);
  if (loadError) return <><ErrorBanner error={loadError} /><Button onClick={() => void load()}>Retry</Button></>;
  if (!state) return <LoadingBlock label="Loading proposal builder" cards={3} />;

  const saveState = (next: ProposalState) => {
    setState(next);
    setFeatures(mergeFeatureState(next, features));
  };
  const approve = () => run('approve', async () => { saveState(await api.approveBrief(pid)); showToast('Brief approved for proposal'); });
  const updateFeature = (index: number, patch: Partial<FeatureDraft>) => setFeatures((items) => items.map((item, i) => i === index ? { ...item, ...patch } : item));
  const removeFeature = (index: number) => setFeatures((items) => items.filter((_, i) => i !== index));
  const addFeature = () => {
    const name = newFeatureName.trim();
    if (!name) return;
    setFeatures((items) => [...items, { key: null, name, quantity: 1, complexity: 'low', source: null, custom_hours: '' }]);
    setNewFeatureName('');
  };
  const confirm = () => run('features', async () => {
    if (!features.length) throw new Error('Add at least one feature before confirming.');
    const invalid = features.find((item) => (!item.key && (!item.custom_hours || Number(item.custom_hours) <= 0)) || (item.repeatable && (!item.quantity || item.quantity < 1)));
    if (invalid) throw new Error(`Complete the quantity or estimated hours for ${invalid.name}.`);
    saveState(await api.confirmProposalFeatures(pid, features.map(({ key, name, quantity, complexity, source, custom_hours }) => ({ key, name, quantity, complexity, source, custom_hours }))));
    showToast('Feature checklist confirmed');
  });
  const generate = (replace = false) => run('generate', async () => { saveState(await api.generateProposal(pid, replace)); setReplaceOpen(false); showToast(replace ? 'Proposal regenerated and customisations replaced' : 'Work breakdown generated'); });
  const requestGenerate = () => void generate(false);
  const saveSettings = () => run('settings', async () => { saveState(await api.patchProposal(pid, { hourly_rate: rate || null, hours_per_day: hoursPerDay, deadline_date: deadline || null })); showToast('Proposal settings saved'); });
  const addComponent = () => run('component', async () => { const name = newComponent.trim(); if (!name) return; saveState(await api.addProposalComponent(pid, name)); setNewComponent(''); showToast('Component added'); });
  const renameComponent = () => run('rename', async () => { if (!rename?.value.trim()) return; saveState(await api.renameProposalComponent(pid, rename.old, rename.value.trim())); setRename(null); });
  const confirmDeleteComponent = () => run('delete-component', async () => { if (deleteComponent) saveState(await api.deleteProposalComponent(pid, deleteComponent)); setDeleteComponent(null); });
  const addTask = () => run('add-task', async () => { const component = newTask.component || componentNames[0] || ''; if (!component || !newTask.name.trim()) return; saveState(await api.addProposalTask(pid, { ...newTask, component, name: newTask.name.trim() })); setNewTask({ ...newTask, component, name: '' }); });
  const triggerPdfDownload = async (acknowledgeChanges: boolean) => {
    const blob = await api.proposalPdf(pid, acknowledgeChanges);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `proposal-${ws.project.name.replace(/\W+/g, '-').toLowerCase()}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const downloadPdf = (acknowledgeChanges = false) => run('pdf', async () => {
    await triggerPdfDownload(acknowledgeChanges);
    setAcknowledgeOpen(false);
  });
  const savedRate = state.settings.hourly_rate ?? '';
  const savedHours = state.settings.hours_per_day;
  const savedDeadline = state.settings.deadline_date ?? state.deadline_suggestion.date ?? '';
  const hasUnsavedSettings = !state.settings.hourly_rate || rate !== savedRate || hoursPerDay !== savedHours || deadline !== savedDeadline;
  const requestPdf = () => {
    if (hasUnsavedSettings) {
      setSaveBeforePdfOpen(true);
      return;
    }
    if (state.brief_changed) setAcknowledgeOpen(true);
    else void downloadPdf(false);
  };
  const saveAndDownloadPdf = () => run('pdf', async () => {
    if (!rate.trim()) {
      setSaveBeforePdfOpen(false);
      throw new Error('Enter an hourly rate in Estimate settings before saving and downloading the PDF.');
    }
    const updated = await api.patchProposal(pid, {
      hourly_rate: rate,
      hours_per_day: hoursPerDay,
      deadline_date: deadline || null,
    });
    saveState(updated);
    setSaveBeforePdfOpen(false);
    showToast('Proposal settings saved');
    if (updated.brief_changed) {
      setAcknowledgeOpen(true);
      return;
    }
    await triggerPdfDownload(false);
  });

  return (
    <div className="stack-4">
      <ErrorBanner error={error} />
      {state.brief_changed && <Banner tone="warning"><strong>Brief changed after this proposal was generated.</strong><div className="stack-1">{state.changes.map((change) => <span key={change}>· {change}</span>)}<span>The saved proposal remains unchanged. Review and acknowledge these differences before PDF export.</span></div></Banner>}
      {state.blocked_reasons.length > 0 && !generated && <Banner tone="warning"><strong>Before generating:</strong> {state.blocked_reasons.join(' ')}</Banner>}
      <div className="row-between"><div><h2 className="section-label">Proposal builder</h2><p className="subtle">Turn the approved brief into an editable, traceable work breakdown.</p></div><div className="row-tight"><Badge tone={state.brief.approval.status === 'approved' ? 'confirmed' : 'unclear'}>Brief {state.brief.approval.status}</Badge>{generated && <Badge tone="violet">Revision {generated.revision}</Badge>}</div></div>

      <section className="br-card stack-3" aria-label="Proposal setup">
        <div className="row-between"><h3 className="section-label">1. Approve scope and confirm features</h3>{state.brief.can_approve && <Button size="sm" variant="primary" disabled={!!busy} onClick={approve}>Approve brief</Button>}</div>
        {state.brief.approval.status === 'stale' && <p className="subtle">Approval is stale: {state.brief.approval.changes.join(' · ')}</p>}
        <div className="stack-2">{features.map((feature, index) => <FeatureEditor key={featureKey(feature, index)} feature={feature} index={index} onChange={updateFeature} onRemove={removeFeature} />)}</div>
        <div className="row" style={{ alignItems: 'flex-end' }}><Input id="new-feature-name" label="Add custom feature" value={newFeatureName} onChange={(e) => setNewFeatureName(e.target.value)} placeholder="e.g. Menu upload" /><Button size="sm" onClick={addFeature}>Add feature</Button></div>
        <Button size="sm" disabled={!!busy || state.brief.approval.status !== 'approved' || !features.length} onClick={confirm}>Confirm feature checklist</Button>
      </section>

      <section className="br-card stack-3" aria-label="Estimate settings"><h3 className="section-label">2. Estimate settings</h3><div className="grid-3"><Input id="proposal-rate" label="Hourly rate (₹)" type="number" min="0" step="0.01" value={rate} onChange={(e) => setRate(e.target.value)} /><Input id="proposal-day" label="Hours per day" type="number" min="0.5" step="0.5" value={hoursPerDay} onChange={(e) => setHoursPerDay(e.target.value)} /><Input id="proposal-deadline" label="Deadline" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></div><Button size="sm" disabled={!!busy} onClick={saveSettings}>Save settings</Button>{state.deadline.message && <p className="subtle">{state.deadline.message}</p>}</section>

      {generated && <section className="br-card stack-3" aria-label="Component management"><div className="row-between"><h3 className="section-label">Components</h3><span className="subtle">Totals are recalculated from saved tasks.</span></div>{components.map((component) => <div className="stack-2" key={component.name}><div className="row-between" style={{ alignItems: 'flex-end' }}><div className="row-tight" style={{ alignItems: 'flex-end' }}><div style={{ minWidth: 200 }}><Input id={`rename-${component.name}`} label="Component" value={rename?.old === component.name ? rename.value : component.name} readOnly={rename?.old !== component.name} onChange={(e) => setRename({ old: component.name, value: e.target.value })} /></div><>{rename?.old === component.name ? <><Button size="sm" onClick={renameComponent}>Save name</Button><Button size="sm" variant="ghost" onClick={() => setRename(null)}>Cancel</Button></> : <Button size="sm" variant="ghost" onClick={() => setRename({ old: component.name, value: component.name })}>Rename</Button>}</><Button size="sm" variant="danger" onClick={() => setDeleteComponent(component.name)}>Delete</Button></div><span className="subtle">{formatHours(component.hours)} · {formatINR(component.cost)}</span></div>{component.tasks.map((task) => <EditableTask key={task.id} task={task} components={componentNames} projectId={pid} onUpdate={saveState} />)}</div>)}<div className="row" style={{ alignItems: 'flex-end' }}><div style={{ flex: '1 1 220px' }}><Input id="new-component-name" label="New component" value={newComponent} onChange={(e) => setNewComponent(e.target.value)} placeholder="e.g. Handover" /></div><Button size="sm" onClick={addComponent}>Add component</Button></div></section>}

      <section className="br-card stack-3" aria-label="Work breakdown"><div className="row-between"><h3 className="section-label">3. Work breakdown</h3><div className="row-tight">{generated?.has_customisations ? <><Button size="sm" variant="primary" disabled={!!busy || state.features.status !== 'confirmed'} onClick={requestGenerate}>Regenerate and keep edits</Button><Button size="sm" variant="danger" disabled={!!busy || state.features.status !== 'confirmed'} onClick={() => setReplaceOpen(true)}>Replace customisations</Button></> : <Button size="sm" variant="primary" disabled={!!busy || state.features.status !== 'confirmed'} onClick={requestGenerate}>{generated ? 'Regenerate' : 'Generate'}</Button>}{generated && <Button size="sm" disabled={!!busy} onClick={requestPdf}>Download PDF</Button>}</div></div>{!generated ? <p className="subtle">Confirm the checklist, then generate a breakdown with task-level hours and sources.</p> : <><div className="inspector-metrics"><div className="inspector-metric"><span className="m-label">Total hours</span><span className="m-val">{formatHours(generated.total_hours)}</span></div><div className="inspector-metric"><span className="m-label">Estimated total</span><span className="m-val">{formatINR(generated.total)}</span></div><div className="inspector-metric"><span className="m-label">Tasks</span><span className="m-val">{allTasks.length}</span></div></div><div className="row" style={{ alignItems: 'flex-end' }}><label className="stack-1" style={{ flex: '1 1 160px' }} htmlFor="new-task-component"><span className="br-label">Component</span><select id="new-task-component" className="br-select" value={newTask.component || componentNames[0] || ''} onChange={(e) => setNewTask({ ...newTask, component: e.target.value })}>{componentNames.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><div style={{ flex: '1 1 200px' }}><Input id="new-task-name" label="Add task" value={newTask.name} onChange={(e) => setNewTask({ ...newTask, name: e.target.value })} placeholder="Task name" /></div><div style={{ width: 96 }}><Input id="new-task-hours" label="Hours" type="number" min="0.5" step="0.5" value={newTask.hours} onChange={(e) => setNewTask({ ...newTask, hours: e.target.value })} /></div><Button size="sm" onClick={addTask}>Add task</Button></div></>}</section>

      {state.open_questions.length > 0 && <p className="subtle">Open questions remain in the brief: {state.open_questions.map((q) => q.label).join(', ')}.</p>}
      <ConfirmModal open={replaceOpen} title="Replace proposal customisations?" message="This will regenerate the proposal and may replace manually edited or added tasks, renamed components, and deleted tasks. Continue only if you want to discard those customisations." confirmLabel="Replace customisations" onConfirm={() => void generate(true)} onCancel={() => setReplaceOpen(false)} />
      <ConfirmModal open={deleteComponent !== null} title="Delete component?" message={`This removes ${deleteComponent ?? 'this component'} and all its tasks. Deleted rule tasks will stay suppressed if you regenerate.`} confirmLabel="Delete component" onConfirm={confirmDeleteComponent} onCancel={() => setDeleteComponent(null)} />
      <ConfirmModal open={acknowledgeOpen} title="Acknowledge brief changes" message={`The brief changed after this proposal was generated:\n${state.changes.join('\n') || 'The saved brief fingerprint differs.'}\n\nThe PDF will use the saved proposal breakdown and the original proposal snapshot. Export anyway?`} confirmLabel="Acknowledge and export PDF" danger={false} onConfirm={() => void downloadPdf(true)} onCancel={() => setAcknowledgeOpen(false)} />
      <ConfirmModal
        open={saveBeforePdfOpen}
        title="Save estimate settings before downloading?"
        message={rate.trim()
          ? `Your estimate settings (Hourly rate ₹${rate}, ${hoursPerDay} hrs/day${deadline ? `, Deadline ${deadline}` : ''}) are not saved on the server yet.\n\nSave these settings now and download the PDF?`
          : 'No hourly rate is saved yet. Enter an hourly rate in Estimate settings, then save before exporting the PDF.'}
        confirmLabel={rate.trim() ? 'Save settings & download PDF' : 'OK'}
        danger={false}
        onConfirm={() => {
          if (!rate.trim()) {
            setSaveBeforePdfOpen(false);
            return;
          }
          void saveAndDownloadPdf();
        }}
        onCancel={() => setSaveBeforePdfOpen(false)}
      />
    </div>
  );
};

