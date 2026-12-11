import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { applyProposals, clarifyReply } from '../api/client';
import { ProjectWrapper, useResolvedProject } from '../components/ProjectWrapper';
import { ReadinessBar, SectionHeader, StatusBadge } from '../components/ui';
import { EXAMPLE_REPLY } from '../data/johnDoeData';
import { useApp } from '../store/appStore';
import type { Status } from '../types/api';

interface ChangeRow {
  label: string;
  before: Status;
  after: Status;
}

export const ProjectRepliesPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { upsertProjectWorkspace, updateClientRecord, addActivityEvent, showToast } = useApp();
  const { client, ws } = useResolvedProject();

  const [replyText, setReplyText] = useState('');
  const [analysing, setAnalysing] = useState(false);
  const [changes, setChanges] = useState<ChangeRow[]>([]);
  const [beforeCount, setBeforeCount] = useState<number>(ws?.readiness.counts.confirmed ?? 0);

  const handleAnalyseReply = async () => {
    const clean = replyText.trim();
    if (!clean || !ws || !client) return;
    setAnalysing(true);
    const prevDecisions = ws.decisions;
    setBeforeCount(prevDecisions.filter((d) => d.status === 'confirmed').length);

    const nowTime = new Date().toTimeString().slice(0, 5);
    let nextWs = ws;

    if (client.backendProjectId) {
      try {
        const res = await clarifyReply(client.backendProjectId, clean);
        const pendingIds = res.workspace.proposals.filter((p) => p.state === 'pending').map((p) => p.id);
        nextWs = pendingIds.length ? await applyProposals(client.backendProjectId, pendingIds) : res.workspace;
      } catch {
        // local fallback below
      }
    }

    if (nextWs === ws) {
      const lower = clean.toLowerCase();
      const updatedDecisions = prevDecisions.map((d) => {
        if (d.status === 'confirmed') return d;
        if (d.decision_id === 'pages' && /pages?|home|contact|services/i.test(lower)) {
          return { ...d, status: 'confirmed' as const, quote: 'five pages: home, services, prices, gallery, contact', current_value: 'five pages' };
        }
        if (d.decision_id === 'budget' && /\d|inr|rs|\$/i.test(lower)) {
          return { ...d, status: 'confirmed' as const, quote: 'up to INR 40,000', current_value: 'up to INR 40,000' };
        }
        if (d.decision_id === 'revisions' && /round/i.test(lower)) {
          return { ...d, status: 'confirmed' as const, quote: 'two rounds', current_value: 'two rounds' };
        }
        if (d.decision_id === 'approver' && /decide|approve/i.test(lower)) {
          return { ...d, status: 'confirmed' as const, quote: 'I decide', current_value: 'Client decides' };
        }
        if (d.decision_id === 'domain' && /domain/i.test(lower)) {
          return { ...d, status: 'confirmed' as const, quote: 'I already own the domain', current_value: 'Client owns domain' };
        }
        if (d.decision_id === 'hosting' && /hosting/i.test(lower)) {
          return { ...d, status: 'confirmed' as const, quote: 'you pick hosting', current_value: 'Freelancer picks hosting' };
        }
        return d;
      });
      const confirmed = updatedDecisions.filter((d) => d.status === 'confirmed').length;
      nextWs = {
        ...ws,
        decisions: updatedDecisions,
        readiness: {
          ...ws.readiness,
          counts: {
            confirmed,
            unclear: updatedDecisions.filter((d) => d.status === 'unclear').length,
            missing: updatedDecisions.filter((d) => d.status === 'missing').length,
          },
        },
      };
    }

    const diff: ChangeRow[] = nextWs.decisions
      .map((afterD) => {
        const beforeD = prevDecisions.find((b) => b.decision_id === afterD.decision_id);
        return {
          label: afterD.label,
          before: beforeD?.status || 'missing',
          after: afterD.status,
        };
      })
      .filter((r) => r.before !== r.after || r.after !== 'confirmed')
      .slice(0, 8);

    setChanges(diff);
    upsertProjectWorkspace(client.id, nextWs);
    updateClientRecord(client.id, (c) => ({
      ...c,
      messages: [...c.messages, { id: `m-${Date.now()}`, sender: 'client', text: clean, time: `11 Dec, ${nowTime}` }],
    }));
    addActivityEvent(`Reply received from ${client.name}`);
    setReplyText('');
    setAnalysing(false);
    showToast('Reply analysed');
  };

  return (
    <ProjectWrapper step={2} title={`${client?.name || 'Client'} · Replies`}>
      {({ ws: activeWs }) => {
        const afterCount = activeWs.readiness.counts.confirmed ?? 0;
        const msgs = client?.messages || [];

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div className="grid-2">
              {/* Left: Conversation */}
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <SectionHeader label="Conversation" />

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {msgs.map((m) => (
                    <div
                      key={m.id}
                      style={{
                        alignSelf: m.sender === 'you' ? 'flex-end' : 'flex-start',
                        maxWidth: '86%',
                        background: m.sender === 'you' ? 'var(--navy-dark)' : 'var(--subtle)',
                        color: m.sender === 'you' ? '#FFFFFF' : 'var(--text)',
                        border: '1px solid var(--border)',
                        padding: '10px 14px',
                      }}
                    >
                      <div style={{ whiteSpace: 'pre-wrap' }}>{m.text}</div>
                      <div style={{ fontSize: 13, marginTop: 4, opacity: 0.75 }}>{m.time}</div>
                    </div>
                  ))}
                  {msgs.length <= 1 && (
                    <p className="t-secondary">Waiting for the client&apos;s reply. Paste it here when it arrives.</p>
                  )}
                </div>

                <textarea
                  className="textarea"
                  rows={4}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Paste the client's reply..."
                  aria-label="Client reply"
                />

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <button type="button" className="btn btn--outline" onClick={() => setReplyText(EXAMPLE_REPLY)}>
                    Insert example reply
                  </button>
                  <button
                    type="button"
                    className="btn btn--main"
                    disabled={analysing || replyText.trim().length < 3}
                    onClick={handleAnalyseReply}
                  >
                    {analysing ? 'Analysing...' : 'Analyse reply'}
                  </button>
                </div>
              </div>

              {/* Right: What changed */}
              <div className="card sticky-col" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <SectionHeader label="What changed" />

                {changes.length === 0 ? (
                  <p className="t-secondary">Waiting for the client&apos;s reply. Paste it here when it arrives.</p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {changes.map((c) => (
                      <div
                        key={c.label}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          paddingBottom: 8,
                          borderBottom: '1px solid var(--border)',
                        }}
                      >
                        <span style={{ fontWeight: 700 }}>{c.label}</span>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <StatusBadge kind={c.before === 'not_applicable' ? 'missing' : c.before} />
                          <span>→</span>
                          <StatusBadge kind={c.after === 'not_applicable' ? 'missing' : c.after} />
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div className="t-micro">Readiness</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="t-meta" style={{ width: 54 }}>Before</span>
                    <div style={{ flex: 1 }}><ReadinessBar confirmed={beforeCount} total={12} /></div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="t-meta" style={{ width: 54 }}>Now</span>
                    <div style={{ flex: 1 }}><ReadinessBar confirmed={afterCount} total={12} /></div>
                  </div>
                </div>
              </div>
            </div>

            <div className="sticky-footer">
              <button type="button" className="btn btn--outline" onClick={() => navigate(`/project/${id}/ask`)}>
                ← Back
              </button>
              <button type="button" className="btn btn--main" onClick={() => navigate(`/project/${id}/scope`)}>
                Next: Scope →
              </button>
            </div>
          </div>
        );
      }}
    </ProjectWrapper>
  );
};
