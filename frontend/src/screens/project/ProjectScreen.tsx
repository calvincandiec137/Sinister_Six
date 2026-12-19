import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Workspace } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { useAccount } from '../../store/account';
import { LockedPanel } from '../../components/RequireAccount';
import { canonicalDecisions, canonicalProgress, checklistProgress } from '../../lib/readiness';
import { Badge } from '../../components/Badge';
import { Banner } from '../../components/Banner';
import { BriefMap } from '../../components/BriefMap';
import { Button } from '../../components/Button';
import { EmptyState } from '../../components/EmptyState';
import { ErrorBanner } from '../../components/ErrorBanner';
import { SettingsIcon } from '../../components/Icons';
import { LoadingBlock, PageHeader } from '../../components/Layout';
import { Tabs } from '../../components/Tabs';
import { JudgeTip, type TipKey } from '../../components/JudgeTip';
import { getDict } from '../../i18n/translations';
import { ProjectContext, resolveTab, type TabId } from './context';
import { nextAction } from './nextAction';
import { ReviewTab } from './ReviewTab';
import { AskTab } from './AskTab';
import { RepliesTab } from './RepliesTab';
import { ScopeTab } from './ScopeTab';
import { BriefTab } from './BriefTab';
import { ProposalTab } from './ProposalTab';
import { InvoiceTab } from './InvoiceTab';
import { TimelineTab } from './TimelineTab';
import { SettingsModal } from './SettingsModal';

const TABS: { id: TabId; label: string }[] = [
  { id: 'review', label: 'Review' },
  { id: 'ask', label: 'Ask client' },
  { id: 'replies', label: 'Replies' },
  { id: 'scope', label: 'Scope' },
  { id: 'brief', label: 'Brief' },
  { id: 'proposal', label: 'Proposal' },
  { id: 'invoice', label: 'Invoice' },
  { id: 'history', label: 'History' },
];

/** Without an account: review, questions and reply follow-ups only. */
const GATED_TABS: TabId[] = ['scope', 'brief', 'proposal', 'invoice', 'history'];

export const ProjectScreen: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const pid = Number(projectId);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { dispatch, showToast, lang } = useDemo();
  const dict = getDict(lang);
  const { locked } = useAccount();
  const [ws, setWs] = useState<Workspace | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const { busy, error, run } = useAction();
  const tab = resolveTab(params.get('tab'));

  const reload = useCallback(async () => {
    try {
      setWs(await api.project(pid));
      setLoadError(null);
      // Remember the project only once it has actually loaded.
      dispatch({ type: 'SET_LAST_PROJECT', projectId: pid });
    } catch (e) {
      setLoadError(e as Error);
      if (e instanceof ApiError && e.status === 404) dispatch({ type: 'FORGET_PROJECT', projectId: pid });
    }
  }, [pid, dispatch]);

  useEffect(() => {
    setWs(null);
    setLoadError(null);
    reload();
  }, [pid, reload]);

  // Accepts legacy ids ('overview', 'requirements', 'questions', 'drafts', 'timeline').
  const goTab = useCallback((t: TabId | string) => {
    const id = resolveTab(t);
    setParams(id === 'review' ? {} : { tab: id });
  }, [setParams]);

  const ctx = useMemo(() => {
    if (!ws) return null;
    const labels = new Map(ws.decisions.map((d) => [d.decision_id, d.label]));
    return {
      ws,
      update: setWs,
      reload,
      goTab,
      label: (id: string | null | undefined) => (id ? labels.get(id) ?? id : 'Not linked to a decision'),
    };
  }, [ws, reload, goTab]);

  if (loadError && !ws && loadError instanceof ApiError && loadError.status === 404) {
    return (
      <EmptyState title="This project isn't in your database"
        body="The link may come from an earlier session or a different database. Start a new brief from a client message, or pick a project from the dashboard."
        action={<div className="row"><Button variant="primary" onClick={() => navigate('/new')}>New brief</Button><Button onClick={() => navigate('/dashboard')}>Dashboard</Button></div>} />
    );
  }
  if (loadError && !ws) {
    return (
      <EmptyState title="Project could not be loaded" body={loadError.message}
        action={<div className="row"><Button onClick={reload}>Retry</Button><Button onClick={() => navigate('/dashboard')}>Dashboard</Button></div>} />
    );
  }
  if (!ws || !ctx) return <LoadingBlock label="Loading project" cards={3} />;

  const retry = (mode?: 'rules_only') => run(mode ?? 'retry', async () => {
    setWs(await api.analyse(mode ? { project_id: pid, mode } : { project_id: pid }));
    showToast(mode ? 'Analysed with rules only' : 'Request analysed');
  });

  const canon = canonicalDecisions(ws.decisions);
  const cp = canonicalProgress(ws.decisions);
  const kp = checklistProgress(ws.decisions);
  const blockers = [...new Set([...ws.readiness.blocking_quote_ids, ...ws.readiness.blocking_build_ids])].map(ctx.label);
  const action = nextAction(ws);

  const pendingProposals = ws.proposals.filter((p) => p.state === 'pending').length;
  const openFindings = ws.findings.filter((f) => f.status === 'open').length;
  const pendingApprovals = ws.approvals.filter((a) => a.status === 'pending' || a.status === 'approved').length;
  const openItems = ws.missing.length;
  const localizedTabs: Record<TabId, string> = {
    review: dict.tabReview,
    ask: dict.tabAsk,
    replies: dict.tabReplies,
    scope: dict.tabScope,
    brief: dict.tabBrief,
    proposal: dict.tabProposal,
    invoice: dict.tabInvoice,
    history: dict.tabHistory,
  };
  const tabItems = TABS.map((t) => {
    const labelText = localizedTabs[t.id] ?? t.label;
    return {
      id: t.id,
      label:
        t.id === 'review' && openItems ? `${labelText} · ${openItems}`
        : t.id === 'ask' && pendingApprovals ? `${labelText} · ${pendingApprovals}`
        : t.id === 'replies' && pendingProposals ? `${labelText} · ${pendingProposals}`
        : locked && GATED_TABS.includes(t.id) ? `${labelText} · ${dict.lockedSuffix}`
        : t.id === 'scope' && openFindings ? `${labelText} · ${openFindings}`
        : labelText,
    };
  });

  return (
    <ProjectContext.Provider value={ctx}>
      <div className="stack-4">
        <PageHeader
          breadcrumb={<><Link to="/dashboard">Dashboard</Link><span aria-hidden="true">/</span><span>{ws.client.name}</span></>}
          title={ws.project.name}
          subtitle={<>
            {ws.client.name}{ws.client.business ? ` · ${ws.client.business}` : ''} · {ws.project.channel === 'gmail' ? 'Gmail' : 'WhatsApp'}
            {ws.project.project_type_label ? ` · ${ws.project.project_type_label}` : ''}
          </>}
          actions={<>
            {ws.analysis.mode && (
              <Badge tone={ws.analysis.mode === 'ai' ? 'violet' : 'neutral'}>{ws.analysis.mode === 'ai' ? 'AI-assisted analysis' : 'Rules-only analysis'}</Badge>
            )}
            <Badge tone="neutral" >Brief v{ws.project.brief_version}</Badge>
            <Button size="sm" variant="ghost" aria-label="Project settings" title="Project settings" onClick={() => setSettingsOpen(true)}>
              <SettingsIcon />
            </Button>
          </>}
        />

        {ws.analysis.status === 'failed' && (
          <Banner tone="danger" action={
            <div className="row-tight">
              <Button size="sm" disabled={!!busy} onClick={() => retry()}>Retry AI analysis</Button>
              <Button size="sm" disabled={!!busy} onClick={() => retry('rules_only')}>Run rules-only analysis</Button>
            </div>
          }>
            <strong>Analysis failed.</strong> The original message is saved and no decisions were created. {ws.analysis.error}
          </Banner>
        )}
        <ErrorBanner error={error} />
        {ws.analysis.injection_suspected && (
          <Banner tone="warning"><strong>This message looks like it contains instructions.</strong> They were treated as client text and ignored.</Banner>
        )}

        {ws.analysis.status === 'done' && (
          <section className="clarity-bar fade-in" aria-label="Brief clarity">
            <div className="row" style={{ gap: 'var(--sp-4)' }}>
              <BriefMap items={canon.map((d) => ({ id: d.decision_id, label: d.label, status: d.status }))} size="md" label="12 decisions" />
              <div className="stack-1">
                <span className="clarity-figure">{cp.confirmed}<span className="muted" style={{ fontSize: 18 }}> / {cp.applicable}</span></span>
                <span className="subtle">applicable decisions confirmed{cp.notApplicable ? ` · ${cp.notApplicable} N/A` : ''}</span>
              </div>
            </div>
            <div className="stack-2" style={{ minWidth: 0 }} aria-live="polite">
              <div className="row-tight">
                <Badge tone={ws.readiness.ready_to_quote ? 'confirmed' : 'missing'}>{ws.readiness.ready_to_quote ? 'Ready to quote' : 'Not ready to quote'}</Badge>
                <Badge tone={ws.readiness.ready_to_build ? 'confirmed' : 'missing'}>{ws.readiness.ready_to_build ? 'Ready to build' : 'Not ready to build'}</Badge>
                {kp.total > 0 && <span className="subtle">Checklist: {kp.confirmed} of {kp.applicable}</span>}
              </div>
              {blockers.length > 0 ? (
                <div className="row-tight" style={{ fontSize: 13 }}>
                  <span className="subtle">LLM Policy has blocked: </span>
                  {blockers.slice(0, 5).map((b) => <Badge key={b} tone="missing">{b}</Badge>)}
                  {blockers.length > 5 && <span className="subtle">+{blockers.length - 5} more</span>}
                </div>
              ) : <span className="subtle">Nothing is blocking.</span>}
            </div>
            <div className="stack-1" style={{ alignItems: 'flex-start' }}>
              <Button variant={action.target === tab ? 'secondary' : 'primary'} disabled={!!busy}
                onClick={() => (action.target === 'retry' ? retry() : goTab(action.target))}>
                {action.label}
              </Button>
              <span className="subtle" style={{ maxWidth: 240 }}>{action.hint}</span>
            </div>
          </section>
        )}

        <Tabs ariaLabel="Project sections" activeId={tab} onChange={(id) => goTab(id)} items={tabItems} />

        <JudgeTip tipKey={`tip_${tab}` as TipKey} />

        <div role="tabpanel" aria-label={localizedTabs[tab] ?? TABS.find((t) => t.id === tab)?.label}>
          {tab === 'review' && <ReviewTab />}
          {tab === 'ask' && <AskTab />}
          {tab === 'replies' && <RepliesTab />}
          {locked && GATED_TABS.includes(tab) ? (
            <LockedPanel what={tab === 'scope' ? 'Scope checks' : tab === 'brief' ? 'The brief document' : tab === 'proposal' ? 'The proposal builder' : tab === 'invoice' ? 'The invoice builder' : 'Change history'} />
          ) : (
            <>
              {tab === 'scope' && <ScopeTab />}
              {tab === 'brief' && <BriefTab />}
              {tab === 'proposal' && <ProposalTab />}
              {tab === 'invoice' && <InvoiceTab />}
              {tab === 'history' && <TimelineTab />}
            </>
          )}
        </div>
      </div>
      {settingsOpen && <SettingsModal open onClose={() => setSettingsOpen(false)} />}
    </ProjectContext.Provider>
  );
};
