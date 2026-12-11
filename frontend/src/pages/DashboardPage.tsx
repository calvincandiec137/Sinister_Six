import React from 'react';
import { useNavigate } from 'react-router-dom';
import { CheckIcon, CrossIcon, MissingIcon, WarnIcon } from '../components/Icons';
import { AccountShell } from '../components/Layout';
import { EmptyState, KpiCard, SectionHeader, StatusBadge } from '../components/ui';
import { useApp } from '../store/appStore';

export const DashboardPage: React.FC = () => {
  const { workspace, setActiveClientId } = useApp();
  const navigate = useNavigate();

  const analysedClients = workspace.clients.filter((c) => c.readinessConfirmed !== null);
  const briefsAnalysed = analysedClients.length;
  const avgReadiness = briefsAnalysed
    ? Math.round(
        (analysedClients.reduce((s, c) => s + (c.readinessConfirmed || 0), 0) / (briefsAnalysed * 12)) * 100
      )
    : 0;
  const questionsSent = workspace.clients.reduce(
    (s, c) => s + c.messages.filter((m) => m.sender === 'you').length,
    0
  );
  const unsafeBlocked = workspace.safetyLog.length;

  const months = [
    { label: 'Sep', count: analysedClients.filter((c) => c.lastContactIso.startsWith('2026-09')).length },
    { label: 'Oct', count: analysedClients.filter((c) => c.lastContactIso.startsWith('2026-10')).length },
    { label: 'Nov', count: analysedClients.filter((c) => c.lastContactIso.startsWith('2026-11')).length },
    { label: 'Dec', count: analysedClients.filter((c) => c.lastContactIso.startsWith('2026-12')).length },
  ];
  const maxMonth = Math.max(1, ...months.map((m) => m.count));

  const gapCounts: Record<string, { unclear: number; missing: number }> = {};
  analysedClients.forEach((c) => {
    c.workspace?.decisions.forEach((d) => {
      if (d.status === 'unclear' || d.status === 'missing') {
        if (!gapCounts[d.label]) gapCounts[d.label] = { unclear: 0, missing: 0 };
        gapCounts[d.label][d.status] += 1;
      }
    });
  });
  const topGaps = Object.entries(gapCounts)
    .map(([label, v]) => ({ label, ...v, total: v.unclear + v.missing }))
    .sort((a, b) => b.total - a.total)
    .slice(0, 5);
  const maxGap = Math.max(1, ...topGaps.map((g) => g.total));

  const attention = workspace.clients
    .filter((c) => c.statusKind === 'new' || c.statusKind === 'waiting' || c.nextAction === 'Send questions')
    .slice(0, 5);

  return (
    <AccountShell title="Dashboard">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="grid-4">
          <KpiCard label="Briefs analysed" value={briefsAnalysed} topColor="teal" icon={<CheckIcon size={18} color="var(--accent-strong)" />} />
          <KpiCard label="Average readiness" value={`${avgReadiness}%`} topColor="info" />
          <KpiCard label="Questions sent" value={questionsSent} topColor="navy" />
          <KpiCard label="Unsafe blocked" value={unsafeBlocked} topColor="bad" icon={<CrossIcon size={18} color="var(--bad)" />} />
        </div>

        {briefsAnalysed === 0 ? (
          <EmptyState
            icon={<MissingIcon size={22} />}
            text="Your numbers appear after your first analysis."
            actionLabel="Analyse a message"
            onAction={() => navigate('/')}
          />
        ) : (
          <div className="grid-2">
            {/* Bar chart */}
            <div className="card">
              <SectionHeader label="Briefs analysed per month" />
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(4, 1fr)',
                  gap: 16,
                  alignItems: 'end',
                  height: 180,
                  paddingTop: 20,
                  borderBottom: '1px solid var(--border)',
                  backgroundImage: 'linear-gradient(to top, var(--subtle) 1px, transparent 1px)',
                  backgroundSize: '100% 45px',
                }}
              >
                {months.map((m) => (
                  <div key={m.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, height: '100%', justifyContent: 'flex-end' }}>
                    <span className="t-meta" style={{ fontWeight: 700, color: 'var(--text)' }}>{m.count}</span>
                    <div
                      style={{
                        width: '60%',
                        height: `${Math.max(4, Math.round((m.count / maxMonth) * 120))}px`,
                        background: 'var(--accent)',
                      }}
                    />
                    <span className="t-meta" style={{ paddingBottom: 4 }}>{m.label}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Horizontal bars */}
            <div className="card">
              <SectionHeader label="Open gaps by type" />
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {topGaps.map((g) => (
                  <div key={g.label}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span className="t-secondary">{g.label}</span>
                      <span className="t-meta">{g.total}</span>
                    </div>
                    <div style={{ display: 'flex', height: 12, background: 'var(--subtle)' }}>
                      {g.unclear > 0 && (
                        <div style={{ width: `${Math.round((g.unclear / maxGap) * 100)}%`, background: 'var(--warn)' }} title={`Unclear: ${g.unclear}`} />
                      )}
                      {g.missing > 0 && (
                        <div style={{ width: `${Math.round((g.missing / maxGap) * 100)}%`, background: 'var(--bad)' }} title={`Missing: ${g.missing}`} />
                      )}
                    </div>
                  </div>
                ))}
                <div style={{ display: 'flex', gap: 16, marginTop: 4 }} className="t-meta">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 10, height: 10, background: 'var(--warn)', display: 'inline-block' }} /> Unclear
                  </span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <span style={{ width: 10, height: 10, background: 'var(--bad)', display: 'inline-block' }} /> Missing
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        <div className="grid-2">
          <div className="card">
            <SectionHeader label="Needs attention" />
            {attention.length === 0 ? (
              <p className="t-secondary">Nothing needs your attention.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {attention.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setActiveClientId(c.id);
                      if (c.statusKind === 'new') navigate(`/inbox?client=${c.id}`);
                      else navigate(`/project/${c.id}/review`);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 6px',
                      minHeight: 44,
                      background: 'none',
                      border: 'none',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <WarnIcon size={15} color="var(--warn)" />
                      <strong>{c.name}</strong> — {c.nextAction}
                    </span>
                    <span className="t-meta">→</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <SectionHeader label="Safety log" />
            {workspace.safetyLog.length === 0 ? (
              <p className="t-secondary">No blocked events.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {workspace.safetyLog.map((s) => (
                  <div
                    key={s.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      paddingBottom: 8,
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    <div>
                      <div><strong>{s.client}</strong> — {s.rule}</div>
                      <div className="t-meta">{s.date} · {s.detail}</div>
                    </div>
                    <StatusBadge kind="blocked" label={s.outcome} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AccountShell>
  );
};
