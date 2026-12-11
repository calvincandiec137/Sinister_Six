import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ProjectWrapper, useResolvedProject } from '../components/ProjectWrapper';
import { ReadinessBar, SectionHeader, StatusBadge } from '../components/ui';
import { useApp } from '../store/appStore';

export const ProjectBriefPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { currentUser, openSignIn, showToast } = useApp();
  const { client } = useResolvedProject();

  return (
    <ProjectWrapper step={4} title={`${client?.name || 'Client'} · Brief`}>
      {({ ws: activeWs }) => {
        const decisions = activeWs.decisions.filter((d) => !d.removed);
        const byId = Object.fromEntries(decisions.map((d) => [d.decision_id, d]));
        const confirmedCount = decisions.filter((d) => d.status === 'confirmed').length;
        const openCount = decisions.length - confirmedCount;
        const minutesSaved = Math.max(5, Math.round((confirmedCount * 5) / 5) * 5);

        const sections = [
          { num: 1, title: 'Goals', item: byId.acceptance || byId.design_brand },
          { num: 2, title: 'Pages', item: byId.pages },
          { num: 3, title: 'Features', item: byId.features },
          { num: 4, title: 'Timeline', item: byId.deadline },
          { num: 5, title: 'Budget', item: byId.budget },
          { num: 6, title: 'Open items', item: null },
        ];

        const plainBrief = [
          `${activeWs.project.name} - ${client?.name || 'Client'}`,
          '',
          ...decisions.map((d) => `${d.label}: ${d.status === 'confirmed' ? d.current_value || d.quote : 'To be confirmed'}`),
        ].join('\n');

        const gateOrRun = (action: 'download_pdf' | 'copy_brief' | 'share_link', fn: () => void) => {
          if (!currentUser) {
            openSignIn(true, { type: action, clientId: id });
            return;
          }
          fn();
        };

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="split-8-4">
              {/* Left: Brief Document */}
              <div className="card" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 18 }}>
                <SectionHeader label={`Brief document (${confirmedCount}/${decisions.length || 12})`} />
                <h2 className="t-page-title">
                  {activeWs.project.name} - {client?.name || String(activeWs.client?.name || 'Client')}
                </h2>

                {sections.map((sec) => {
                  if (sec.num === 6) {
                    const openList = decisions.filter((d) => d.status !== 'confirmed');
                    return (
                      <div key={sec.num} style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                        <div style={{ fontWeight: 700, marginBottom: 8 }}>{sec.num}. {sec.title}</div>
                        {openList.length === 0 ? (
                          <div className="t-secondary">All items confirmed.</div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            {openList.map((o) => (
                              <div key={o.decision_id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                                <span>{o.label}</span>
                                <StatusBadge kind={o.status === 'unclear' ? 'unclear' : 'missing'} />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  }
                  const d = sec.item;
                  const val = d?.status === 'confirmed' ? d.current_value || d.quote : 'To be confirmed';
                  return (
                    <div key={sec.num} style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <strong>{sec.num}. {sec.title}</strong>
                        <StatusBadge kind={d?.status === 'confirmed' ? 'confirmed' : d?.status === 'unclear' ? 'unclear' : 'missing'} />
                      </div>
                      <p className="t-body" style={{ marginTop: 6 }}>{val}</p>
                    </div>
                  );
                })}
              </div>

              {/* Right: Summary */}
              <div className="card sticky-col summary-col" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <SectionHeader label="Summary" />
                <div>
                  <div className="t-meta" style={{ marginBottom: 6 }}>Readiness</div>
                  <ReadinessBar confirmed={confirmedCount} total={decisions.length || 12} />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <StatusBadge
                    kind={activeWs.readiness.ready_to_quote ? 'ready' : 'blocked'}
                    label={activeWs.readiness.ready_to_quote ? 'Ready to quote' : 'Not ready to quote'}
                  />
                  <StatusBadge
                    kind={activeWs.readiness.ready_to_build ? 'ready' : 'blocked'}
                    label={activeWs.readiness.ready_to_build ? 'Ready to build' : `Ready to build (${openCount} open)`}
                  />
                </div>

                <button
                  type="button"
                  className="btn btn--main"
                  onClick={() => gateOrRun('download_pdf', () => window.print())}
                >
                  Download PDF
                </button>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn--outline btn--sm"
                    onClick={() =>
                      gateOrRun('copy_brief', () => {
                        navigator.clipboard?.writeText(plainBrief);
                        showToast('Brief copied');
                      })
                    }
                  >
                    Copy text
                  </button>
                  <button
                    type="button"
                    className="btn btn--outline btn--sm"
                    onClick={() =>
                      gateOrRun('share_link', () => {
                        navigator.clipboard?.writeText(window.location.href);
                        showToast('Link copied');
                      })
                    }
                  >
                    Share link
                  </button>
                </div>

                <div className="t-meta" style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                  Time saved: about {minutesSaved} minutes
                </div>
              </div>
            </div>

            <div className="sticky-footer">
              <button type="button" className="btn btn--outline" onClick={() => navigate(`/project/${id}/scope`)}>
                ← Back
              </button>
              <button type="button" className="btn btn--dark" onClick={() => navigate('/clients')}>
                Clients →
              </button>
            </div>

            <style>{`
              @media (max-width: 1023px) {
                .summary-col { order: -1; }
              }
            `}</style>
          </div>
        );
      }}
    </ProjectWrapper>
  );
};
