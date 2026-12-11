import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { addQuestion, patchDecisions, patchProject } from '../api/client';
import { CheckIcon, ChevronIcon, MissingIcon, ShieldIcon, WarnIcon } from '../components/Icons';
import { ProjectWrapper, useResolvedProject } from '../components/ProjectWrapper';
import { ChecklistRow, KpiCard, ReadinessBar, SectionHeader, StatusBadge } from '../components/ui';
import { useApp } from '../store/appStore';
import type { DecisionOut, Workspace } from '../types/api';

type FilterKind = 'all' | 'confirmed' | 'unclear' | 'missing';

export const ProjectReviewPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    currentUser,
    openSignIn,
    setVisitorWorkspace,
    upsertProjectWorkspace,
    updateClientRecord,
    saveVisitorAnalysisToAccount,
    showToast,
  } = useApp();
  const { client, ws } = useResolvedProject();

  const [filter, setFilter] = useState<FilterKind>('all');
  const [openRowId, setOpenRowId] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [clientNameDraft, setClientNameDraft] = useState('');
  const [hideTypeBanner, setHideTypeBanner] = useState(false);

  const channelLabel = ws?.project.channel === 'gmail' ? 'Gmail' : 'WhatsApp';
  const displayClient = client?.name || String(ws?.client?.name || 'Client');
  const displayBiz = client?.business || String(ws?.client?.business || '');
  const titleText = `${displayClient}${displayBiz ? ` · ${displayBiz}` : ''} · ${channelLabel}`;

  const saveWorkspace = (nextWs: Workspace) => {
    if (!currentUser || id === 'visitor') {
      setVisitorWorkspace(nextWs);
    } else if (client) {
      upsertProjectWorkspace(client.id, nextWs);
    }
  };

  const handleSaveName = () => {
    const clean = clientNameDraft.trim();
    if (clean && client) {
      updateClientRecord(client.id, (c) => ({ ...c, name: clean }));
    }
    if (clean && ws) {
      saveWorkspace({ ...ws, client: { ...ws.client, name: clean } });
    }
    setEditingTitle(false);
  };

  const handleConfirmDecision = async (d: DecisionOut) => {
    if (!ws) return;
    if (client?.backendProjectId || (!currentUser && ws.project.id)) {
      try {
        const updated = await patchDecisions(ws.project.id, [
          { decision_id: d.decision_id, status: 'confirmed', value: d.quote || d.current_value || 'Confirmed' },
        ]);
        saveWorkspace(updated);
        showToast(`${d.label} marked confirmed`);
        return;
      } catch {
        // fall through to local update
      }
    }
    const nextDecisions = ws.decisions.map((item) =>
      item.decision_id === d.decision_id ? { ...item, status: 'confirmed' as const, current_value: d.quote || 'Confirmed' } : item
    );
    const confirmedCount = nextDecisions.filter((x) => x.status === 'confirmed').length;
    saveWorkspace({
      ...ws,
      decisions: nextDecisions,
      readiness: {
        ...ws.readiness,
        counts: {
          confirmed: confirmedCount,
          unclear: nextDecisions.filter((x) => x.status === 'unclear').length,
          missing: nextDecisions.filter((x) => x.status === 'missing').length,
        },
      },
    });
    showToast(`${d.label} marked confirmed`);
  };

  const handleAddToQuestions = async (d: DecisionOut) => {
    if (!ws) return;
    const qText = d.suggested_question || `Could you clarify ${d.label.toLowerCase()}?`;
    if (client?.backendProjectId || (!currentUser && ws.project.id)) {
      try {
        const updated = await addQuestion(ws.project.id, qText);
        saveWorkspace(updated);
        showToast('Added to questions');
        return;
      } catch {
        // fall through
      }
    }
    if (ws.question_round) {
      const nextQ = {
        id: Date.now(),
        n: ws.question_round.questions.length + 1,
        text: qText,
        original_text: qText,
        closes: [d.decision_id],
        options: [],
        selected: true,
        edited: false,
        source: 'user',
        score: d.weight,
        stale: false,
      };
      saveWorkspace({
        ...ws,
        question_round: {
          ...ws.question_round,
          questions: [...ws.question_round.questions, nextQ],
        },
      });
      showToast('Added to questions');
    }
  };

  const handleConfirmType = async () => {
    if (!ws?.project.suggested_project_type) return;
    setHideTypeBanner(true);
    try {
      const updated = await patchProject(ws.project.id, { project_type: ws.project.suggested_project_type });
      saveWorkspace(updated);
    } catch {
      // ignore
    }
  };

  const handleSendToClient = () => {
    if (!currentUser) {
      openSignIn(true, { type: 'open_send', clientId: id });
      return;
    }
    const targetId = client?.id || id;
    navigate(`/project/${targetId}/ask?send=1`);
  };

  const handleSaveToClients = () => {
    if (!currentUser) {
      openSignIn(true, { type: 'save_client', clientId: id });
      return;
    }
    if (ws && !client) {
      const newId = saveVisitorAnalysisToAccount(ws);
      showToast('Saved to your clients');
      navigate(`/project/${newId}/review`);
    } else {
      showToast('Already saved in your clients');
    }
  };

  return (
    <ProjectWrapper
      step={0}
      title={titleText}
      headerActions={
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn btn--outline btn--sm"
            aria-label="Edit client name"
            onClick={() => {
              setClientNameDraft(displayClient);
              setEditingTitle((v) => !v);
            }}
          >
            Edit name
          </button>
          <button type="button" className="btn btn--outline btn--sm" onClick={() => navigate('/')}>
            Analyse another
          </button>
        </div>
      }
    >
      {({ isVisitor, ws: activeWs }) => {
        const canonical = activeWs.decisions.filter((d) => !d.removed);
        const orderRank = { unclear: 0, missing: 1, confirmed: 2, not_applicable: 3 };
        const sorted = [...canonical].sort((a, b) => orderRank[a.status] - orderRank[b.status]);
        const filtered = sorted.filter((d) => (filter === 'all' ? true : d.status === filter));

        const confirmedCount = activeWs.readiness.counts.confirmed ?? canonical.filter((d) => d.status === 'confirmed').length;
        const unclearCount = activeWs.readiness.counts.unclear ?? canonical.filter((d) => d.status === 'unclear').length;
        const missingCount = activeWs.readiness.counts.missing ?? canonical.filter((d) => d.status === 'missing').length;
        const totalCount = canonical.length || 12;

        const questions = (activeWs.question_round?.questions || []).slice(0, 5);
        const openWeight = canonical.filter((d) => d.status !== 'confirmed').reduce((s, d) => s + (d.weight || 1), 0);
        const closedWeight = questions.reduce((s, q) => s + (q.score || 1), 0);

        const maskedText = activeWs.messages[0]?.masked_text || '';
        const quotedItems = canonical.filter((d) => d.quote && d.start !== null && d.end !== null);
        const verifiedCount = Number(activeWs.analysis.verification?.quotes_verified ?? quotedItems.length);
        const proposedCount = Number(activeWs.analysis.verification?.quotes_proposed ?? quotedItems.length);

        const previewLines = [
          `Hi ${displayClient}, a few quick questions so I can quote accurately:`,
          ...questions.map((q, idx) => `${idx + 1}. ${q.text}`),
        ].join('\n');

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
            {editingTitle && (
              <div className="card" style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <input
                  className="input"
                  style={{ maxWidth: 280 }}
                  value={clientNameDraft}
                  onChange={(e) => setClientNameDraft(e.target.value)}
                  aria-label="Client name"
                />
                <button type="button" className="btn btn--main btn--sm" onClick={handleSaveName}>Save</button>
                <button type="button" className="btn btn--outline btn--sm" onClick={() => setEditingTitle(false)}>Cancel</button>
              </div>
            )}

            {activeWs.analysis.injection_suspected && (
              <div className="card card--top-bad" style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <ShieldIcon size={20} color="var(--bad)" />
                <span>This message contained a hidden instruction. It was ignored and did not affect the brief.</span>
              </div>
            )}

            {!hideTypeBanner && activeWs.project.suggested_project_type_label && !activeWs.project.project_type && (
              <div
                className="card card--top-info"
                style={{
                  background: 'var(--info-bg)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 12,
                }}
              >
                <span>Suggested type: <strong>{activeWs.project.suggested_project_type_label}</strong>.</span>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn--main btn--sm" onClick={handleConfirmType}>Confirm</button>
                  <button type="button" className="btn btn--outline btn--sm" onClick={() => setHideTypeBanner(true)}>Choose another</button>
                </div>
              </div>
            )}

            <div className="grid-4">
              <div className="card card--top-teal">
                <div className="t-micro">Readiness</div>
                <div className="t-kpi" style={{ margin: '6px 0 8px' }}>{confirmedCount}/{totalCount}</div>
                <ReadinessBar confirmed={confirmedCount} total={totalCount} showText={false} />
              </div>
              <KpiCard label="Confirmed" value={confirmedCount} topColor="ok" icon={<CheckIcon size={18} color="var(--ok)" />} />
              <KpiCard label="Unclear" value={unclearCount} topColor="warn" icon={<WarnIcon size={18} color="var(--warn)" />} />
              <KpiCard label="Missing" value={missingCount} topColor="bad" icon={<MissingIcon size={18} color="var(--bad)" />} />
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <StatusBadge
                kind={activeWs.readiness.ready_to_quote ? 'ready' : 'blocked'}
                label={activeWs.readiness.ready_to_quote ? 'Ready to quote' : 'Not ready to quote'}
              />
              <StatusBadge
                kind={activeWs.readiness.ready_to_build ? 'ready' : 'blocked'}
                label={activeWs.readiness.ready_to_build ? 'Ready to build' : 'Not ready to build'}
              />
            </div>

            <div className="split-7-5">
              {/* Left column: What we found */}
              <div className="card" style={{ padding: 0 }}>
                <div style={{ padding: '20px 20px 14px', borderBottom: '1px solid var(--border)' }}>
                  <SectionHeader label={`What we found (${confirmedCount}/${totalCount})`} />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {(
                      [
                        ['all', `All ${totalCount}`],
                        ['confirmed', `Confirmed ${confirmedCount}`],
                        ['unclear', `Unclear ${unclearCount}`],
                        ['missing', `Missing ${missingCount}`],
                      ] as const
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        type="button"
                        className={`btn btn--sm ${filter === k ? 'btn--dark' : 'btn--outline'}`}
                        onClick={() => setFilter(k)}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  {filtered.map((d) => (
                    <ChecklistRow
                      key={d.decision_id}
                      label={d.label}
                      status={d.status}
                      quote={d.quote}
                      reason={d.reason}
                      suggestedQuestion={d.suggested_question}
                      open={openRowId === d.decision_id}
                      onToggle={() => setOpenRowId((cur) => (cur === d.decision_id ? null : d.decision_id))}
                      onConfirm={() => handleConfirmDecision(d)}
                      onAddQuestion={() => handleAddToQuestions(d)}
                    />
                  ))}
                </div>

                <div style={{ padding: 16, borderTop: '1px solid var(--border)' }}>
                  <button
                    type="button"
                    onClick={() => setShowOriginal((v) => !v)}
                    aria-expanded={showOriginal}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontWeight: 700,
                      minHeight: 44,
                      padding: 0,
                    }}
                  >
                    <ChevronIcon size={16} open={showOriginal} />
                    <span>Original request (highlights)</span>
                  </button>
                  {showOriginal && (
                    <div style={{ marginTop: 10 }}>
                      <div style={{ background: 'var(--subtle)', border: '1px solid var(--border)', padding: 14, lineHeight: 1.7 }}>
                        {maskedText}
                      </div>
                      {quotedItems.length > 0 && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                          {quotedItems.map((q) => (
                            <button
                              key={q.decision_id}
                              type="button"
                              className="btn btn--outline btn--sm"
                              style={{ textTransform: 'none', fontStyle: 'italic' }}
                              onClick={() => setOpenRowId(q.decision_id)}
                            >
                              "{q.quote}"
                            </button>
                          ))}
                        </div>
                      )}
                      <div className="t-meta" style={{ marginTop: 10 }}>
                        {verifiedCount} of {Math.max(verifiedCount, proposedCount)} quotes match the client&apos;s words.
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Right column: Next: Ask the client */}
              <div className="card sticky-col" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div>
                  <SectionHeader label={`Next: Ask the client (${questions.length}/${totalCount})`} />
                  <p className="t-secondary">
                    {questions.length} questions close {Math.min(closedWeight, openWeight || closedWeight)} of {openWeight || closedWeight} gaps
                  </p>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {questions.map((q, idx) => (
                    <div key={q.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
                      <div style={{ fontWeight: 700 }}>{idx + 1}. {q.text}</div>
                      {q.options && q.options.length > 0 && (
                        <div style={{ paddingLeft: 16, marginTop: 4, display: 'flex', flexDirection: 'column', gap: 2 }}>
                          {q.options.map((opt, oi) => (
                            <div key={oi} className="t-meta">({String.fromCharCode(97 + oi)}) {opt}</div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
                  <div className="t-micro" style={{ marginBottom: 8 }}>Message preview</div>
                  <div
                    style={{
                      background: 'var(--subtle)',
                      border: '1px solid var(--border)',
                      padding: 12,
                      whiteSpace: 'pre-wrap',
                      maxHeight: 160,
                      overflow: 'hidden',
                      fontSize: 16,
                    }}
                  >
                    {previewLines}
                  </div>
                  {!isVisitor && (
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      style={{ paddingLeft: 0 }}
                      onClick={() => navigate(`/project/${client?.id || id}/ask`)}
                    >
                      Read more
                    </button>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <button type="button" className="btn btn--main" onClick={handleSendToClient}>
                    Send to client
                  </button>
                  <button type="button" className="btn btn--outline" onClick={handleSaveToClients}>
                    Save to my clients
                  </button>
                </div>
              </div>
            </div>

            {!isVisitor && (
              <div className="sticky-footer">
                <button type="button" className="btn btn--outline" onClick={() => navigate('/')}>
                  ← Back
                </button>
                <button type="button" className="btn btn--main" onClick={() => navigate(`/project/${client?.id || id}/ask`)}>
                  Next: Ask client →
                </button>
              </div>
            )}
          </div>
        );
      }}
    </ProjectWrapper>
  );
};
