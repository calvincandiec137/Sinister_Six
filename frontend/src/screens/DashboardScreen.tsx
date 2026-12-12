import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import type { Dashboard, DashboardProject } from '../types/api';
import { formatTime } from '../lib/text';
import { ApprovalCard } from '../components/ApprovalCard';
import { DashboardAnalytics } from '../components/DashboardAnalytics';
import { useAccount } from '../store/account';
import { useDemo } from '../store/demoStore';
import { Badge, SeverityBadge } from '../components/Badge';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { ErrorBanner } from '../components/ErrorBanner';
import { ArrowRightIcon, ChatIcon, MailIcon } from '../components/Icons';
import { ConfirmModal } from '../components/Modal';
import { PageHeader, ReadinessMeter, Skeleton } from '../components/Layout';

interface NeedsItem {
  key: string;
  kind: 'approval' | 'reply' | 'scope' | 'failed';
  title: string;
  detail: string;
  action: string;
  to: string;
}

/** Prioritised "needs you" list, built only from GET /api/dashboard fields. */
function needsItems(d: Dashboard): NeedsItem[] {
  const out: NeedsItem[] = [];
  for (const p of d.projects) {
    if (p.status_label === 'Analysis failed') {
      out.push({ key: `f${p.id}`, kind: 'failed', title: 'Analysis failed', detail: p.name, action: 'Retry', to: `/projects/${p.id}` });
    }
  }
  for (const a of d.approvals) {
    if (a.status === 'pending') out.push({ key: `a${a.id}`, kind: 'approval', title: 'Message waiting for approval', detail: a.project_name ?? '', action: 'Review', to: `/projects/${a.project_id}?tab=ask` });
    if (a.status === 'approved') out.push({ key: `a${a.id}`, kind: 'approval', title: a.channel === 'gmail' ? 'Approved email, ready to send' : 'Approved, not sent yet', detail: a.project_name ?? '', action: a.channel === 'gmail' ? 'Send email' : 'Send', to: `/projects/${a.project_id}?tab=ask` });
  }
  for (const p of d.projects) {
    if (p.pending_proposals > 0) {
      out.push({ key: `r${p.id}`, kind: 'reply', title: `Reply to review (${p.pending_proposals} update${p.pending_proposals === 1 ? '' : 's'})`, detail: p.name, action: 'Review', to: `/projects/${p.id}?tab=replies` });
    }
  }
  for (const f of d.recent_findings) {
    if (f.status === 'open' && f.severity === 'high') {
      out.push({ key: `s${f.id}`, kind: 'scope', title: 'High-severity scope change', detail: `${f.project_name ?? ''} · “${f.quote}”`, action: 'Review', to: `/projects/${f.project_id}?tab=scope` });
    }
  }
  return out;
}

function nextFor(p: DashboardProject): { label: string; to: string } {
  if (p.pending_proposals > 0) return { label: 'Review reply', to: `/projects/${p.id}?tab=replies` };
  if (p.open_findings > 0) return { label: 'Review scope', to: `/projects/${p.id}?tab=scope` };
  return { label: 'Open', to: `/projects/${p.id}` };
}

function attention(p: DashboardProject): number {
  return (p.status_label === 'Analysis failed' ? 100 : 0) + p.pending_proposals * 10 + p.pending_approvals * 8 + p.open_findings * 5 + p.missing_critical;
}

export const DashboardScreen: React.FC = () => {
  const navigate = useNavigate();
  const { kind } = useAccount();
  const { dispatch, showToast } = useDemo();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [deleting, setDeleting] = useState<DashboardProject | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.dashboard());
      setError(null);
    } catch (e) {
      setError(e as Error);
    }
  }, []);

  const handleDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await api.deleteProject(deleting.id);
      dispatch({ type: 'FORGET_PROJECT', projectId: deleting.id });
      showToast(`Deleted "${deleting.name}"`);
      setDeleting(null);
      await load();
    } catch (e) {
      setError(e as Error);
      setDeleting(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  useEffect(() => { load(); }, [load]);

  const t = data?.totals;
  const needs = data ? needsItems(data) : [];
  const projects = data ? [...data.projects].sort((a, b) => attention(b) - attention(a) || b.updated_at.localeCompare(a.updated_at)) : [];
  const queue = data?.approvals.filter((a) => a.status === 'pending' || a.status === 'approved') ?? [];

  const summary = t
    ? [`${t.projects} project${t.projects === 1 ? '' : 's'}`,
      t.pending_clarifications ? `${t.pending_clarifications} waiting on clarification` : null,
      t.pending_approvals ? `${t.pending_approvals} awaiting approval` : null,
      t.open_findings ? `${t.open_findings} open scope finding${t.open_findings === 1 ? '' : 's'}` : null,
      t.missing_critical ? `${t.missing_critical} critical item${t.missing_critical === 1 ? '' : 's'} missing` : null,
    ].filter(Boolean).join(' · ')
    : '';

  return (
    <div className="stack-5">
      <PageHeader
        title="Dashboard"
        subtitle={t ? summary : 'Loading…'}
        actions={<Button variant="primary" onClick={() => navigate('/new')}>New brief <ArrowRightIcon /></Button>}
      />
      <div className="dash-spotlight" role="region" aria-label="Workspace overview">
        <span className="dash-spotlight-dot" aria-hidden="true" />
        <p className="dash-spotlight-text">
          <strong>Manage all your clients in one place</strong>
          <span className="muted"> — track brief clarity, client replies, approval queues, and scope changes across every active project.</span>
        </p>
      </div>
      <ErrorBanner error={error} action={<Button size="sm" onClick={load}>Retry</Button>} />
      {kind === 'guest' && (
        <p className="guest-note" role="note">Guest ID: Priya, Rohan and Neha are sample clients. Their messages were analysed on the server in rules-only mode.</p>
      )}
      {data && <DashboardAnalytics data={data} needsYou={needs.length} />}

      <div className="dash-grid">
        <div className="stack-5">
          <section className="stack-3" aria-labelledby="projects-h">
            <div className="row-between">
              <h2 id="projects-h">Projects</h2>
              <span className="subtle">Needs-attention first · bars count all items, incl. checklist</span>
            </div>
            {!data && !error && (
              <div className="ledger" aria-hidden="true">
                {[0, 1, 2].map((i) => <div key={i} className="project-row"><Skeleton width="60%" /><Skeleton height={6} /><Skeleton width="50%" /><Skeleton width={60} height={30} /></div>)}
              </div>
            )}
            {data && projects.length === 0 && (
              <EmptyState title="No projects yet" body="Paste a client message to create your first brief."
                action={<Button variant="primary" onClick={() => navigate('/new')}>New brief</Button>} />
            )}
            {projects.length > 0 && (
              <div className="ledger">
                {projects.map((p) => {
                  const next = nextFor(p);
                  return (
                    <div key={p.id} className="project-row">
                      <div className="stack-1" style={{ minWidth: 0 }}>
                        <span className="row-tight">
                          <button type="button" className="link-button truncate" onClick={() => navigate(`/projects/${p.id}`)}>{p.name}</button>
                          <span className="subtle" aria-label={p.channel === 'whatsapp' ? 'WhatsApp' : 'Gmail'}>
                            {p.channel === 'whatsapp' ? <ChatIcon size={13} /> : <MailIcon size={13} />}
                          </span>
                          {p.analysis_mode && <Badge tone={p.analysis_mode === 'ai' ? 'violet' : 'neutral'}>{p.analysis_mode === 'ai' ? 'AI' : 'Rules'}</Badge>}
                        </span>
                        <span className="subtle truncate">{p.client_name}{p.business ? ` · ${p.business}` : ''} · updated {formatTime(p.updated_at)}</span>
                      </div>
                      <div className="stack-1">
                        <ReadinessMeter counts={p.counts} />
                        <span className="subtle">{p.counts.confirmed} confirmed · {p.counts.unclear} unclear · {p.counts.missing} missing</span>
                      </div>
                      <div className="row-tight">
                        <Badge tone={p.ready_to_build || p.ready_to_quote ? 'confirmed' : p.status_label === 'Analysis failed' ? 'missing' : 'neutral'}>{p.status_label}</Badge>
                        {p.missing_critical > 0 && <Badge tone="missing">{p.missing_critical} critical</Badge>}
                        {p.pending_proposals > 0 && <Badge tone="violet">{p.pending_proposals} reply</Badge>}
                        {p.open_findings > 0 && <Badge tone="unclear">{p.open_findings} scope</Badge>}
                      </div>
                      <div className="row-tight" style={{ justifyContent: 'flex-end' }}>
                        <Button size="sm" onClick={() => navigate(next.to)}>{next.label}</Button>
                        <Button size="sm" variant="danger" onClick={() => setDeleting(p)} aria-label={`Delete ${p.name}`}>Delete</Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {queue.length > 0 && (
            <section className="stack-3" aria-labelledby="queue-h">
              <h2 id="queue-h">Approval queue</h2>
              {queue.map((a) => <ApprovalCard key={a.id} a={a} onChange={load} showProject />)}
            </section>
          )}
        </div>

        <aside className="stack-5" aria-label="Needs you">
          <section className="stack-2" aria-labelledby="needs-h">
            <h2 id="needs-h">Needs you</h2>
            {!data && !error && <Skeleton height={120} />}
            {data && needs.length === 0 && (
              <div className="inspector-card">
                <span className="strong" style={{ fontSize: 13.5 }}>All caught up</span>
                <p className="subtle">Nothing needs your approval or review right now.</p>
              </div>
            )}
            {needs.length > 0 && (
              <div className="ledger">
                {needs.map((n) => (
                  <div key={n.key} className="needs-item">
                    <span className={`needs-mark k-${n.kind}`} aria-hidden="true" />
                    <div className="stack-1" style={{ minWidth: 0 }}>
                      <span className="strong" style={{ fontSize: 13.5 }}>{n.title}</span>
                      <span className="subtle truncate" title={n.detail}>{n.detail}</span>
                    </div>
                    <Button size="sm" onClick={() => navigate(n.to)}>{n.action}</Button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {data && data.recent_findings.length > 0 && (
            <section className="stack-2" aria-labelledby="findings-h">
              <h2 id="findings-h" className="section-label">Recent scope findings</h2>
              <div className="ledger">
                {data.recent_findings.map((f) => (
                  <button key={f.id} type="button" className="needs-item" style={{ width: '100%', border: 0, background: 'transparent', textAlign: 'left', cursor: 'pointer', color: 'inherit' }}
                    onClick={() => navigate(`/projects/${f.project_id}?tab=scope`)}>
                    <SeverityBadge severity={f.severity} />
                    <span className="stack-1" style={{ minWidth: 0 }}>
                      <span className="mono truncate" style={{ fontSize: 12.5 }} title={f.quote}>“{f.quote}”</span>
                      <span className="subtle truncate">{f.project_name} · {f.status}</span>
                    </span>
                    <ArrowRightIcon />
                  </button>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>

      <ConfirmModal
        open={deleting !== null}
        title={deleting ? `Delete "${deleting.name}"?` : 'Delete project?'}
        message={deleting ? `This permanently removes ${deleting.name} (${deleting.client_name}) and all its messages, decisions, proposals, and approvals from the database.` : ''}
        confirmLabel={deleteBusy ? 'Deleting…' : 'Delete project'}
        danger={true}
        onConfirm={handleDelete}
        onCancel={() => { if (!deleteBusy) setDeleting(null); }}
      />
    </div>
  );
};
