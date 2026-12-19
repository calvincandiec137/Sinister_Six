import React, { useEffect, useRef, useState } from 'react';
import {
  BAKERY_SCOPE_RAW,
  demoKindForProject,
  GYM_SCOPE_RAW,
  SALON_SCOPE_RAW,
} from '../../mock/fixtures';
import { getDict } from '../../i18n/translations';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Finding } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { formatTime } from '../../lib/text';
import { Badge, SeverityBadge } from '../../components/Badge';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input, Select, Textarea } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { ExclusionsEditor } from './ExclusionsEditor';
import { useProject } from './context';

const KIND_LABEL: Record<Finding['kind'], string> = { new: 'New request', changed: 'Changed requirement', contradiction: 'Contradiction', excluded: 'Excluded work' };

export const ScopeTab: React.FC = () => {
  const { ws, update, goTab, label } = useProject();
  const { showToast, lang } = useDemo();
  const dict = getDict(lang);
  const { busy, error, run } = useAction();
  const [text, setText] = useState('');
  const reqRaw = ws.messages.find((m) => m.kind === 'request')?.raw_text;
  const demoKind = demoKindForProject(reqRaw, ws.client.business);
  const prefilledForPid = useRef<number | null>(null);

  useEffect(() => {
    const pid = ws.project.id;
    if (prefilledForPid.current === pid) return;
    prefilledForPid.current = pid;
    if (demoKind) {
      setText(demoKind === 'salon' ? SALON_SCOPE_RAW : demoKind === 'gym' ? GYM_SCOPE_RAW : BAKERY_SCOPE_RAW);
    } else {
      setText('');
    }
  }, [ws.project.id, demoKind]);
  const [semantic, setSemantic] = useState<{ status: string; reason?: string | null } | null>(null);
  const [adding, setAdding] = useState<Finding | null>(null);
  const [filter, setFilter] = useState<'open' | 'all'>('open');
  const pid = ws.project.id;
  const confirmedCount = ws.decisions.filter((d) => d.status === 'confirmed').length;
  const findings = ws.findings.filter((f) => filter === 'all' || f.status === 'open');

  const check = () => run('check', async () => {
    const body = await api.scopeCheck(pid, text);
    update(body.workspace);
    setSemantic(body.semantic);
    setText('');
    setFilter('open');
    showToast(body.finding_ids.length ? `${body.finding_ids.length} finding${body.finding_ids.length === 1 ? '' : 's'}` : 'No scope changes found');
  });

  return (
    <div className="scope-layout">
      <div className="stack-4">
        <section className="br-card stack-3" aria-labelledby="scope-h">
          <h2 id="scope-h">Check a later client message</h2>
          <p className="subtle">
            Compared with the confirmed brief ({confirmedCount} confirmed items) and the Not Included list. Number, date and budget
            changes are caught by code; the AI handles the rest. Findings never change the brief by themselves.
          </p>
          <Textarea
            id="scope-text"
            label="Client message"
            value={text}
            rows={4}
            hint={demoKind ? dict.prefillReadyHint : dict.enterRunHint}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (!busy && text.trim()) void check();
              }
            }}
          />
          <ErrorBanner error={error} />
          <div>
            <Button variant="primary" disabled={!!busy || !text.trim()} onClick={check}>{busy === 'check' ? 'Checking…' : 'Check scope'}</Button>
          </div>
          {semantic?.status === 'unavailable' && <Banner tone="warning">Semantic scope analysis was unavailable. Only deterministic checks (numbers, dates, budget, exclusions) ran.</Banner>}
          {semantic?.status === 'rules_only' && <Banner tone="info">AI is off: semantic checks used a keyword heuristic. Review the message yourself too.</Banner>}
        </section>

        <div className="row-between">
          <h2>Findings</h2>
          <div className="segmented" role="group" aria-label="Filter findings">
            <button type="button" aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>Open</button>
            <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All (history)</button>
          </div>
        </div>
        {findings.length === 0 && <p className="subtle">{filter === 'open' ? 'No open findings. The agreed scope is intact.' : 'No findings yet.'}</p>}
        {findings.length > 0 && (
          <div className="ledger">
            {findings.map((f) => (
              <article key={f.id} className={`finding-row sev-${f.severity}`} style={{ borderBottom: '1px solid var(--line)' }} aria-label={`${KIND_LABEL[f.kind]}, ${f.severity} severity`}>
                <div className="stack-2" style={{ minWidth: 0 }}>
                  <div className="row-tight">
                    <strong className="strong">{KIND_LABEL[f.kind]}</strong>
                    <SeverityBadge severity={f.severity} />
                    <Badge tone="neutral">{f.source === 'ai' ? 'AI' : f.source === 'reply' ? 'From reply' : 'Rule'}</Badge>
                    {f.status !== 'open' && <Badge tone="neutral">{f.status}</Badge>}
                  </div>
                  <span className="section-label">Client said</span>
                  <span className="evidence tone-unclear">“{f.quote}”</span>
                  <span className="subtle">{formatTime(f.created_at)}</span>
                </div>
                <div className="stack-2" style={{ minWidth: 0 }}>
                  <span className="section-label">Confirmed brief · {label(f.decision_id)}</span>
                  <span className={f.brief_value ? 'evidence' : 'subtle'}>{f.brief_value ?? 'Nothing confirmed for this yet'}</span>
                  <p style={{ fontSize: 13.5 }}>{f.explanation}</p>
                  {f.status === 'open' && (
                    <div className="row-tight">
                      <Button size="sm" disabled={!!busy} onClick={() => run('ask', async () => { update(await api.findingAction(pid, f.id, { action: 'ask' })); showToast('Confirmation question added to Ask client'); })}>Ask client to confirm</Button>
                      <Button size="sm" disabled={!!busy} onClick={() => setAdding(f)}>Add to brief…</Button>
                      <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => run('ignore', async () => { update(await api.findingAction(pid, f.id, { action: 'ignore' })); showToast('Ignored (kept in history)'); })}>Ignore</Button>
                    </div>
                  )}
                  {f.status === 'asked' && <div><Button size="sm" variant="ghost" onClick={() => goTab('questions')}>View question</Button></div>}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <aside className="inspector-card" aria-labelledby="excl-h">
        <div className="stack-1">
          <h2 id="excl-h">Not included</h2>
          <p className="subtle">Requests for these are flagged as excluded work.</p>
        </div>
        <ExclusionsEditor />
      </aside>

      {adding && <AddToBriefModal f={adding} onClose={() => setAdding(null)} />}
    </div>
  );
};

const AddToBriefModal: React.FC<{ f: Finding; onClose: () => void }> = ({ f, onClose }) => {
  const { ws, update } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [decisionId, setDecisionId] = useState(f.decision_id ?? 'features');
  const d = ws.decisions.find((x) => x.decision_id === decisionId);
  const [value, setValue] = useState(f.kind === 'new' && d?.current_value ? `${d.current_value}; ${f.quote}` : f.quote);
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal open title="Add to the confirmed brief?" onClose={onClose}
      footer={<>
        <Button variant="primary" disabled={!!busy || !confirm || !value.trim()} onClick={() => run('add', async () => {
          update(await api.findingAction(ws.project.id, f.id, { action: 'add', confirm: true, decision_id: decisionId, value: value.trim() }));
          showToast('Brief updated. A new version was recorded.');
          onClose();
        })}>Update brief</Button>
        <Button onClick={onClose}>Cancel</Button>
      </>}>
      <div className="stack-3">
        <p>Client said: <span className="mono">“{f.quote}”</span></p>
        <Select id="add-decision" label="Brief item to update" value={decisionId} onChange={(e) => { setDecisionId(e.target.value); }}>
          {ws.decisions.map((x) => <option key={x.decision_id} value={x.decision_id}>{x.label}</option>)}
        </Select>
        <p className="muted" style={{ fontSize: 14 }}>Current value: {d?.current_value ?? 'none'}</p>
        <Input id="add-value" label="New confirmed value" value={value} onChange={(e) => setValue(e.target.value)} />
        <label className="row"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          I confirm the client agreed to this change. {f.kind !== 'contradiction' && 'This may affect the quote.'}</label>
        <ErrorBanner error={error} />
      </div>
    </Modal>
  );
};
