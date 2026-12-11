import React, { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { addQuestion, createDraft, decideApproval, putQuestions, submitApproval } from '../api/client';
import { CheckIcon, CrossIcon } from '../components/Icons';
import { ProjectWrapper, useResolvedProject } from '../components/ProjectWrapper';
import { Modal, SectionHeader, StatusBadge } from '../components/ui';
import { evaluatePolicyText, useApp } from '../store/appStore';
import type { QuestionOut, Workspace } from '../types/api';

export const ProjectAskPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { workspace, upsertProjectWorkspace, updateClientRecord, addSafetyEvent, addActivityEvent, showToast } = useApp();
  const { client, ws } = useResolvedProject();

  const [editingId, setEditingId] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [editOptions, setEditOptions] = useState<string[]>([]);
  const [addingQ, setAddingQ] = useState(false);
  const [newQText, setNewQText] = useState('');
  const [greeting, setGreeting] = useState(`Hi ${client?.name || 'there'}, thanks for the details. A few quick questions so I can quote accurately:`);
  const [closing, setClosing] = useState('Please reply by number whenever you have a minute.');
  const [draftMode, setDraftMode] = useState<'ai' | 'template'>('ai');
  const [sendStep, setSendStep] = useState<'draft' | 'waiting' | 'approved' | 'sent'>('draft');
  const [sentTime, setSentTime] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [drafting, setDrafting] = useState(false);

  const questions: QuestionOut[] = ws?.question_round?.questions || [];
  const selectedQuestions = questions.filter((q) => q.selected).slice(0, workspace.policy.maxQuestions || 5);
  const channelLabel = ws?.project.channel === 'gmail' ? 'Gmail' : 'WhatsApp';

  const fullMessage = [
    greeting,
    '',
    ...selectedQuestions.map((q, i) => {
      const opts = q.options?.length ? `\n   ${q.options.map((o, oi) => `(${String.fromCharCode(97 + oi)}) ${o}`).join('  ')}` : '';
      return `${i + 1}. ${q.text}${opts}`;
    }),
    '',
    closing,
  ].join('\n');

  const policyCheck = evaluatePolicyText(fullMessage, workspace.policy);

  useEffect(() => {
    if (searchParams.get('send') === '1' && policyCheck.allowed && sendStep !== 'sent') {
      setConfirmOpen(true);
    }
  }, [searchParams, policyCheck.allowed, sendStep]);

  const saveWs = (nextWs: Workspace) => {
    if (client) upsertProjectWorkspace(client.id, nextWs);
  };

  const syncQuestions = async (nextList: QuestionOut[]) => {
    if (!ws) return;
    const renumbered = nextList.map((q, idx) => ({ ...q, n: idx + 1 }));
    if (client?.backendProjectId) {
      try {
        const updated = await putQuestions(
          client.backendProjectId,
          renumbered.map((q) => ({ id: q.id, text: q.text, selected: q.selected }))
        );
        saveWs(updated);
        return;
      } catch {
        // fallback to local
      }
    }
    if (ws.question_round) {
      saveWs({ ...ws, question_round: { ...ws.question_round, questions: renumbered } });
    }
  };

  const handleMove = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= questions.length) return;
    const copy = [...questions];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    syncQuestions(copy);
  };

  const handleToggleSelect = (q: QuestionOut) => {
    const selectedCount = questions.filter((x) => x.selected).length;
    if (!q.selected && selectedCount >= 5) {
      showToast('Maximum 5 questions selected');
      return;
    }
    syncQuestions(questions.map((x) => (x.id === q.id ? { ...x, selected: !x.selected } : x)));
  };

  const handleSaveEdit = (q: QuestionOut) => {
    const clean = editText.trim();
    if (!clean) return;
    const next = questions.map((x) =>
      x.id === q.id ? { ...x, text: clean, options: editOptions.map((o) => o.trim()).filter(Boolean), edited: true } : x
    );
    syncQuestions(next);
    setEditingId(null);
  };

  const handleAddQuestion = async () => {
    const clean = newQText.trim();
    if (clean.length < 3 || !ws) return;
    if (client?.backendProjectId) {
      try {
        const updated = await addQuestion(client.backendProjectId, clean);
        saveWs(updated);
        setNewQText('');
        setAddingQ(false);
        return;
      } catch {
        // local fallback
      }
    }
    if (ws.question_round) {
      const nextQ: QuestionOut = {
        id: Date.now(),
        n: questions.length + 1,
        text: clean,
        original_text: clean,
        closes: [],
        options: [],
        selected: questions.filter((q) => q.selected).length < 5,
        edited: false,
        source: 'user',
        score: 1,
        stale: false,
      };
      saveWs({ ...ws, question_round: { ...ws.question_round, questions: [...questions, nextQ] } });
      setNewQText('');
      setAddingQ(false);
    }
  };

  const handleDraft = async (useTemplate: boolean) => {
    setDrafting(true);
    setDraftMode(useTemplate ? 'template' : 'ai');
    if (client?.backendProjectId) {
      try {
        const d = await createDraft({
          project_id: client.backendProjectId,
          use_template: useTemplate,
          question_ids: selectedQuestions.map((q) => q.id),
        });
        const v = d.variants[0];
        if (v) {
          setGreeting(`${v.greeting}\n${v.intro}`.trim());
          setClosing(v.closing);
        }
      } catch {
        // fallback text below
      }
    }
    if (useTemplate) {
      setGreeting(`Hi ${client?.name || 'there'},\nCould you share the details below so I can prepare your quote?`);
      setClosing('Thank you!');
    } else {
      setGreeting(`Hi ${client?.name || 'there'}, thanks for sharing your project idea. A few quick questions to lock the details:`);
      setClosing('Just reply by number when you have a moment.');
    }
    setDrafting(false);
  };

  const handleConfirmSend = async () => {
    if (!policyCheck.allowed) {
      addSafetyEvent(client?.name || 'Client', `Draft blocked: ${policyCheck.rule}`, 'Blocked', policyCheck.rule || 'Policy');
      setConfirmOpen(false);
      return;
    }
    if (client?.backendProjectId) {
      try {
        const d = await createDraft({ project_id: client.backendProjectId, question_ids: selectedQuestions.map((q) => q.id) });
        const app = await submitApproval(client.backendProjectId, {
          draft_id: d.draft_id,
          tone: 'plain',
          final_text: fullMessage,
          edited: true,
        });
        await decideApproval(app.id, 'approve');
        await decideApproval(app.id, 'mark_sent');
      } catch {
        // proceed with local state update
      }
    }
    const nowTime = new Date().toTimeString().slice(0, 5);
    setSendStep('sent');
    setSentTime(nowTime);
    setConfirmOpen(false);
    if (client) {
      updateClientRecord(client.id, (c) => ({
        ...c,
        statusText: 'Waiting',
        statusKind: 'waiting',
        nextAction: 'Wait for reply',
        lastContact: '11 Dec 2026',
        messages: [...c.messages, { id: `m-${Date.now()}`, sender: 'you', text: fullMessage, time: `11 Dec, ${nowTime}` }],
      }));
      addActivityEvent(`Questions sent to ${client.name} on ${channelLabel}`);
    }
    showToast(`Sent to ${client?.name || 'client'}`);
  };

  return (
    <ProjectWrapper step={1} title={`${client?.name || 'Client'} · Ask client`}>
      {() => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="grid-2">
            {/* Left: Questions */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <SectionHeader label={`Questions  ${selectedQuestions.length} selected / max 5`} />

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {questions.map((q, idx) => (
                  <div key={q.id} style={{ border: '1px solid var(--border)', padding: 12, background: q.selected ? 'var(--surface)' : 'var(--subtle)' }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                      <input
                        type="checkbox"
                        checked={q.selected}
                        onChange={() => handleToggleSelect(q)}
                        aria-label={`Select question ${idx + 1}`}
                        style={{ width: 20, height: 20, marginTop: 4 }}
                      />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        {editingId === q.id ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <input
                              className="input"
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              aria-label="Question text"
                            />
                            {editOptions.map((opt, oi) => (
                              <input
                                key={oi}
                                className="input"
                                value={opt}
                                onChange={(e) => {
                                  const next = [...editOptions];
                                  next[oi] = e.target.value;
                                  setEditOptions(next);
                                }}
                                aria-label={`Option ${oi + 1}`}
                              />
                            ))}
                            <div style={{ display: 'flex', gap: 8 }}>
                              <button type="button" className="btn btn--main btn--sm" onClick={() => handleSaveEdit(q)}>Save</button>
                              <button type="button" className="btn btn--outline btn--sm" onClick={() => setEditingId(null)}>Cancel</button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div style={{ fontWeight: 700 }}>{idx + 1}. {q.text}</div>
                            {q.options?.length > 0 && (
                              <div style={{ paddingLeft: 12, marginTop: 4 }}>
                                {q.options.map((opt, oi) => (
                                  <div key={oi} className="t-meta">({String.fromCharCode(97 + oi)}) {opt}</div>
                                ))}
                              </div>
                            )}
                            <div className="t-meta" style={{ marginTop: 6 }}>
                              closes: {q.closes?.length ? q.closes.join(', ') : 'General'}
                            </div>
                          </>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                        <button type="button" className="btn btn--ghost btn--sm" aria-label="Move up" disabled={idx === 0} onClick={() => handleMove(idx, -1)}>↑</button>
                        <button type="button" className="btn btn--ghost btn--sm" aria-label="Move down" disabled={idx === questions.length - 1} onClick={() => handleMove(idx, 1)}>↓</button>
                        <button
                          type="button"
                          className="btn btn--outline btn--sm"
                          onClick={() => {
                            setEditingId(q.id);
                            setEditText(q.text);
                            setEditOptions(q.options || []);
                          }}
                        >
                          Edit
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {addingQ ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    className="input"
                    style={{ flex: 1, minWidth: 200 }}
                    value={newQText}
                    onChange={(e) => setNewQText(e.target.value)}
                    placeholder="Type a question..."
                    aria-label="New question"
                  />
                  <button type="button" className="btn btn--main btn--sm" onClick={handleAddQuestion}>Add</button>
                  <button type="button" className="btn btn--outline btn--sm" onClick={() => setAddingQ(false)}>Cancel</button>
                </div>
              ) : (
                <button type="button" className="btn btn--outline" onClick={() => setAddingQ(true)}>
                  + Add question
                </button>
              )}
            </div>

            {/* Right: Message */}
            <div className="card sticky-col" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <SectionHeader label="Message" />
                <StatusBadge kind="new" label={`To: ${client?.name || 'Client'} · ${channelLabel}`} />
              </div>

              <div className="field">
                <label className="field__label" htmlFor="msg-greeting">Greeting &amp; intro</label>
                <textarea
                  id="msg-greeting"
                  className="textarea"
                  rows={2}
                  value={greeting}
                  onChange={(e) => setGreeting(e.target.value)}
                />
              </div>

              <div style={{ background: 'var(--subtle)', border: '1px solid var(--border)', padding: 14, whiteSpace: 'pre-wrap' }}>
                {fullMessage}
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, padding: '8px 0', borderTop: '1px solid var(--border)', borderBottom: '1px solid var(--border)' }}>
                {(
                  [
                    ['draft', 'Draft'],
                    ['waiting', 'Waiting for approval'],
                    ['approved', 'Approved'],
                    ['sent', `Sent${sentTime ? ` (${sentTime})` : ''}`],
                  ] as const
                ).map(([key, label]) => {
                  const active = sendStep === key;
                  return (
                    <span key={key} style={{ fontWeight: active ? 700 : 400, color: active ? 'var(--text)' : 'var(--text-3)', fontSize: 15 }}>
                      {active ? '● ' : '○ '}
                      {label}
                    </span>
                  );
                })}
              </div>

              {policyCheck.allowed ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--ok-text)', fontWeight: 700 }}>
                  <CheckIcon size={16} color="var(--ok)" />
                  <span>Policy check passed</span>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, background: 'var(--bad-bg)', border: '1px solid var(--bad)', padding: 10, color: 'var(--bad-text)', fontWeight: 700 }}>
                  <CrossIcon size={16} color="var(--bad)" />
                  <span>Blocked: {policyCheck.rule}</span>
                </div>
              )}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <button type="button" className="btn btn--outline" disabled={drafting} onClick={() => handleDraft(false)}>
                  {drafting && draftMode === 'ai' ? 'Drafting...' : 'Draft with AI'}
                </button>
                <button type="button" className="btn btn--outline" disabled={drafting} onClick={() => handleDraft(true)}>
                  Use template
                </button>
              </div>

              <button
                type="button"
                className="btn btn--main"
                disabled={!policyCheck.allowed || selectedQuestions.length === 0}
                onClick={() => setConfirmOpen(true)}
              >
                Approve and send
              </button>

              <p className="t-meta">
                AI writes only the greeting, the intro, and the closing. The questions are inserted word for word.
              </p>
            </div>
          </div>

          <Modal open={confirmOpen} title="Approve and send" onClose={() => setConfirmOpen(false)}>
            <p className="t-body" style={{ marginBottom: 20 }}>
              Send {selectedQuestions.length} questions to {client?.name || 'Client'} on {channelLabel}?
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button type="button" className="btn btn--outline" onClick={() => setConfirmOpen(false)}>Cancel</button>
              <button type="button" className="btn btn--main" onClick={handleConfirmSend}>Send</button>
            </div>
          </Modal>

          <div className="sticky-footer">
            <button type="button" className="btn btn--outline" onClick={() => navigate(`/project/${id}/review`)}>
              ← Back
            </button>
            <button
              type="button"
              className={sendStep === 'sent' ? 'btn btn--main' : 'btn btn--outline'}
              onClick={() => navigate(`/project/${id}/replies`)}
            >
              Next: Replies →
            </button>
          </div>
        </div>
      )}
    </ProjectWrapper>
  );
};
