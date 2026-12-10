import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import type { Decision } from '../types/api';
import { useDemo } from '../store/demoStore';
import { STRINGS } from '../copy/strings';
import { clarify } from '../mock/api';
import { SALON_REPLY_RAW } from '../mock/fixtures';
import { Badge, StatusBadge } from '../components/Badge';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Input } from '../components/Field';
import { Stepper } from '../components/Stepper';
import { Table } from '../components/Table';
import { Tabs } from '../components/Tabs';
import { SendModal } from '../components/SendModal';

interface TextSegment {
  text: string;
  decisionId?: string;
  isVague?: boolean;
}

function buildHighlightedSegments(text: string, decisions: Decision[]): TextSegment[] {
  interface Span {
    start: number;
    end: number;
    decisionId: string;
    isVague: boolean;
  }
  const spans: Span[] = [];
  for (const d of decisions) {
    if (d.origin === 'request' && d.start !== null && d.end !== null && d.start < d.end && d.end <= text.length) {
      spans.push({
        start: d.start,
        end: d.end,
        decisionId: d.id,
        isVague: d.status === 'unclear',
      });
    }
  }
  spans.sort((a, b) => a.start - b.start);

  const segments: TextSegment[] = [];
  let cursor = 0;
  for (const sp of spans) {
    if (sp.start < cursor) continue;
    if (sp.start > cursor) {
      segments.push({ text: text.slice(cursor, sp.start) });
    }
    segments.push({
      text: text.slice(sp.start, sp.end),
      decisionId: sp.decisionId,
      isVague: sp.isVague,
    });
    cursor = sp.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) });
  }
  return segments;
}

export const ReviewScreen: React.FC = () => {
  const { briefId } = useParams<{ briefId?: string }>();
  const navigate = useNavigate();
  const { state, dispatch, showToast } = useDemo();

  const resolvedId = briefId || state.lastBriefId || 'br_salon';
  const brief = state.briefs[resolvedId];

  const [rightTab, setRightTab] = useState<'decisions' | 'questions' | 'brief'>('decisions');
  const [mobilePane, setMobilePane] = useState<'message' | 'review'>('review');
  const [selectedDecisionId, setSelectedDecisionId] = useState<string | null>(null);
  const [expandedReasons, setExpandedReasons] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [checkedQuestions, setCheckedQuestions] = useState<Record<string, boolean>>({});
  const [sendModalOpen, setSendModalOpen] = useState(false);
  const [updatingReply, setUpdatingReply] = useState(false);

  const markRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (brief && brief.id !== state.lastBriefId) {
      dispatch({ type: 'SET_LAST_BRIEF', briefId: brief.id });
    }
  }, [brief, state.lastBriefId, dispatch]);

  useEffect(() => {
    if (!brief) return;
    const init: Record<string, boolean> = {};
    for (const q of brief.analysis.questions) {
      init[q.id] = true;
    }
    setCheckedQuestions(init);
  }, [brief?.id, brief?.analysis.questions.length]);

  useEffect(() => {
    if (!brief || brief.id !== 'br_salon' || brief.stage !== 'waiting') return;
    const timer = window.setTimeout(() => {
      dispatch({ type: 'RECEIVE_SALON_REPLY' });
      showToast('Reply received');
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [brief?.id, brief?.stage, dispatch, showToast]);

  const segments = useMemo(() => {
    if (!brief) return [];
    return buildHighlightedSegments(brief.maskedText, brief.analysis.decisions);
  }, [brief]);

  if (!brief) {
    return (
      <div className="stack-4">
        <h1>{STRINGS.review.title}</h1>
        <EmptyState
          title="Brief not found"
          body="Open the salon example or pick a message from the inbox."
          action={
            <Button variant="primary" onClick={() => navigate('/')}>
              Go to Home
            </Button>
          }
        />
      </div>
    );
  }

  const { decisions, readiness, questions } = brief.analysis;
  const labelById = new Map(decisions.map((d) => [d.id, d.label]));

  const stepperIndex =
    brief.stage === 'review'
      ? 1
      : brief.stage === 'waiting'
      ? 2
      : 3;

  const nextStepText =
    brief.stage === 'review'
      ? 'Check open items and send questions to the client.'
      : brief.stage === 'waiting'
      ? 'Waiting for the client to reply.'
      : brief.stage === 'reply_received'
      ? 'Click Update review to see what changed.'
      : readiness.ready_to_quote
      ? 'Ready to quote. Review remaining build items or copy the brief.'
      : 'Review updated items and ask any remaining questions.';

  const openDecisions = decisions.filter((d) => d.status !== 'confirmed');
  const totalOpenWeight = openDecisions.reduce((sum, d) => sum + d.weight, 0);

  const selectedQuestions = questions.filter((q) => checkedQuestions[q.id] !== false);
  const closedIds = new Set<string>();
  for (const q of selectedQuestions) {
    for (const id of q.closes) closedIds.add(id);
  }

  const closedWeight = openDecisions
    .filter((d) => closedIds.has(d.id))
    .reduce((sum, d) => sum + d.weight, 0);

  const leftForLaterLabels = openDecisions
    .filter((d) => !closedIds.has(d.id))
    .map((d) => d.label);

  const formattedQuestionsMessage = [
    STRINGS.questionGreeting,
    ...selectedQuestions.map((q, idx) => `${idx + 1}. ${q.text}`),
    STRINGS.questionClosing,
  ].join('\n');

  const blockingLabels = [
    ...readiness.blocking_quote_ids,
    ...readiness.blocking_build_ids,
  ]
    .filter((v, i, arr) => arr.indexOf(v) === i)
    .map((id) => labelById.get(id) ?? id);

  const handleSelectDecision = (id: string) => {
    setSelectedDecisionId(id);
    const el = markRefs.current[id];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleCopy = async (text: string, toastMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard may be unavailable in headless mode; still show toast
    }
    showToast(toastMsg);
  };

  const handleUpdateReview = async () => {
    setUpdatingReply(true);
    try {
      const res = await clarify({ replyText: brief.replyText ?? SALON_REPLY_RAW });
      dispatch({ type: 'APPLY_CLARIFY', briefId: brief.id, clarify: res });
      showToast('Updated review');
    } finally {
      setUpdatingReply(false);
    }
  };

  const buildBriefText = (markdown: boolean): string => {
    const title = markdown ? `# Project brief (draft): ${brief.clientName} (${brief.business})` : `Project brief (draft): ${brief.clientName} (${brief.business})`;
    const lines = decisions.map((d) => {
      const val =
        d.edited_value ??
        (d.status === 'confirmed' && d.quote ? d.quote : 'To be confirmed');
      return markdown ? `- **${d.label}:** ${val}` : `- ${d.label}: ${val}`;
    });
    const deliverables = decisions
      .filter((d) => d.status === 'confirmed' || Boolean(d.edited_value))
      .map((d) => `- ${d.label}: ${d.edited_value ?? d.quote}`);

    return [
      title,
      '',
      ...lines,
      '',
      markdown ? '## Deliverables checklist' : 'Deliverables checklist',
      ...(deliverables.length > 0 ? deliverables : ['- None confirmed yet']),
    ].join('\n');
  };

  const thread = state.threads.find((t) => t.clientId === brief.clientId);
  const client = state.clients.find((c) => c.id === brief.clientId);
  const sendDisabledReason = state.killSwitch
    ? 'Kill switch is on.'
    : !state.policy.actions.send
    ? 'Sending is turned off in Policy.'
    : !state.policy.channels[brief.channel]
    ? 'This channel is turned off in Policy.'
    : !state.connectors[brief.channel].connected || !state.connectors[brief.channel].tools.send_message
    ? 'This channel is disconnected in Connections.'
    : selectedQuestions.length === 0
    ? 'Select at least one question.'
    : '';

  return (
    <div className="stack-5">
      <header className="stack-2">
        <h1>
          {STRINGS.review.title}: {brief.clientName} ({brief.business})
        </h1>
        <p className="muted">{STRINGS.review.subtitle}</p>
      </header>

      <Stepper
        steps={['Pick', 'Review', 'Ask client', 'Update']}
        currentIndex={stepperIndex}
        nextText={nextStepText}
      />

      {brief.analysis.injection_suspected && (
        <Banner tone="warning">
          <strong>{STRINGS.injectionBanner}</strong>
        </Banner>
      )}

      {brief.stage === 'waiting' && (
        <Banner tone="info">
          <strong>Waiting for reply</strong> — Questions sent to {brief.clientName}.
          {brief.id === 'br_salon' ? ' Simulated reply arrives in 3 seconds…' : ''}
        </Banner>
      )}

      {brief.stage === 'reply_received' && (
        <Banner
          tone="info"
          action={
            <Button variant="primary" disabled={updatingReply} onClick={handleUpdateReview}>
              {updatingReply ? 'Analysing…' : 'Update review'}
            </Button>
          }
        >
          <strong>Reply received</strong> from {brief.clientName}.
        </Banner>
      )}

      {brief.clarify && (
        <Card className="stack-4">
          <h2>What changed from the reply</h2>
          <p>
            <strong>Before: not ready to quote. Now: ready to quote.</strong>
          </p>
          <Table headers={['Decision', 'Before', 'After', 'Quote from reply']}>
            {brief.clarify.changes.map((c) => (
              <tr key={c.decision_id}>
                <td data-label="Decision">
                  <strong>{labelById.get(c.decision_id) ?? c.decision_id}</strong>
                </td>
                <td data-label="Before">
                  <StatusBadge status={c.before_status} />
                </td>
                <td data-label="After">
                  <StatusBadge status={c.after_status} />
                </td>
                <td data-label="Quote from reply">
                  <span className="mono">{c.after_quote ?? '—'}</span>
                </td>
              </tr>
            ))}
          </Table>

          {brief.clarify.scope_drift.length > 0 && (
            <div className="stack-3">
              <h3>New scope in this reply</h3>
              {brief.clarify.scope_drift.map((item) => {
                const isAdded = brief.addedScopeTexts.includes(item.text);
                const isIgnored = brief.ignoredScopeTexts.includes(item.text);
                return (
                  <Banner key={item.text} tone="warning">
                    <div className="stack-2" style={{ width: '100%' }}>
                      <div className="row-between">
                        <div>
                          <strong>{item.text}:</strong> <span className="mono">"{item.quote}"</span>
                          <p style={{ fontSize: 14, marginTop: 4 }}>
                            {isAdded
                              ? 'Added to review.'
                              : isIgnored
                              ? 'Ignored.'
                              : 'Not added. New scope needs the client\'s confirmation.'}
                          </p>
                        </div>
                        {!isAdded && !isIgnored && (
                          <div className="row">
                            <Button
                              size="sm"
                              onClick={() => {
                                dispatch({ type: 'ADD_SCOPE', briefId: brief.id, scopeText: item.text });
                                showToast('Added to review');
                              }}
                            >
                              Add to review
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => {
                                dispatch({ type: 'IGNORE_SCOPE', briefId: brief.id, scopeText: item.text });
                                showToast('Ignored scope item');
                              }}
                            >
                              Ignore
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  </Banner>
                );
              })}
            </div>
          )}
        </Card>
      )}

      <div className="mobile-pane-tabs">
        <Tabs
          ariaLabel="Review panes"
          activeId={mobilePane}
          onChange={(id) => setMobilePane(id as 'message' | 'review')}
          items={[
            { id: 'message', label: 'Message' },
            { id: 'review', label: 'Review' },
          ]}
        />
      </div>

      <div className="review-grid">
        <div className={`stack-4 ${mobilePane === 'message' ? '' : 'hide-on-mobile'}`}>
          <Card className="stack-3">
            <h2>Client message</h2>
            <p className="muted" style={{ fontSize: 13 }}>
              Click a highlighted quote to select its decision.
            </p>
            <div className="quote-box">
              {segments.map((seg, idx) =>
                seg.decisionId ? (
                  <mark
                    key={`${seg.decisionId}_${idx}`}
                    ref={(el) => {
                      if (seg.decisionId) markRefs.current[seg.decisionId] = el;
                    }}
                    className={`quote-mark ${seg.isVague ? 'quote-mark-vague' : ''} ${
                      selectedDecisionId === seg.decisionId ? 'quote-mark-selected' : ''
                    }`}
                    tabIndex={0}
                    role="button"
                    onClick={() => setSelectedDecisionId(seg.decisionId!)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedDecisionId(seg.decisionId!);
                      }
                    }}
                  >
                    {seg.text}
                  </mark>
                ) : (
                  <React.Fragment key={idx}>{seg.text}</React.Fragment>
                )
              )}
            </div>

            {brief.replyText && (
              <div className="stack-2">
                <h3>Client reply</h3>
                <div className="quote-box">{brief.replyText}</div>
              </div>
            )}
          </Card>
        </div>

        <div className={`stack-4 ${mobilePane === 'review' ? '' : 'hide-on-mobile'}`}>
          <Card className="stack-3" aria-live="polite">
            <h2>Readiness</h2>
            <div className="grid-2">
              <div
                className={`readiness-tile ${
                  readiness.ready_to_quote ? 'readiness-tile-yes' : 'readiness-tile-no'
                }`}
              >
                <div style={{ fontSize: 13, fontWeight: 700 }}>Ready to quote</div>
                <div style={{ fontSize: 24, fontWeight: 700 }}>
                  {readiness.ready_to_quote ? 'Yes' : 'No'}
                </div>
              </div>
              <div
                className={`readiness-tile ${
                  readiness.ready_to_build ? 'readiness-tile-yes' : 'readiness-tile-no'
                }`}
              >
                <div style={{ fontSize: 13, fontWeight: 700 }}>Ready to build</div>
                <div style={{ fontSize: 24, fontWeight: 700 }}>
                  {readiness.ready_to_build ? 'Yes' : 'No'}
                </div>
              </div>
            </div>
            <p>
              <strong>{readiness.counts.confirmed} Confirmed</strong>,{' '}
              <strong>{readiness.counts.unclear} Unclear</strong>,{' '}
              <strong>{readiness.counts.missing} Missing</strong>
            </p>
            <p className="muted" style={{ fontSize: 14 }}>
              <strong>Blocked by:</strong>{' '}
              {blockingLabels.length > 0 ? blockingLabels.join(', ') : 'Nothing'}
            </p>
          </Card>

          <Tabs
            ariaLabel="Review sections"
            activeId={rightTab}
            onChange={(id) => setRightTab(id as 'decisions' | 'questions' | 'brief')}
            items={[
              { id: 'decisions', label: 'Decisions' },
              { id: 'questions', label: 'Questions' },
              { id: 'brief', label: 'Brief' },
            ]}
          />

          {rightTab === 'decisions' && (
            <div className="stack-3">
              {decisions.map((d) => {
                const isSelected = selectedDecisionId === d.id;
                const isEditing = editingId === d.id;
                const suggestion = brief.suggestedUpdates[d.id];
                const displayQuote = d.edited_value ?? d.quote;

                return (
                  <Card
                    key={d.id}
                    compact
                    className="stack-2"
                    style={isSelected ? { outline: '3px solid var(--violet)' } : undefined}
                  >
                    <div className="row-between">
                      <button
                        type="button"
                        onClick={() => handleSelectDecision(d.id)}
                        style={{
                          background: 'transparent',
                          border: 'none',
                          padding: 0,
                          fontWeight: 700,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        {d.label}
                      </button>
                      <div className="row">
                        {d.origin === 'edit' && <Badge tone="violet">Edited by you</Badge>}
                        <StatusBadge status={d.status} />
                      </div>
                    </div>

                    <p className={displayQuote ? 'mono' : 'muted'}>
                      {displayQuote ?? 'Not stated'}
                    </p>

                    {suggestion && (
                      <Banner
                        tone="info"
                        action={
                          <Button
                            size="sm"
                            onClick={() => {
                              dispatch({ type: 'APPLY_SUGGESTED', briefId: brief.id, decisionId: d.id });
                              showToast('Applied suggested update');
                            }}
                          >
                            Apply
                          </Button>
                        }
                      >
                        Suggested update, not applied: <span className="mono">{suggestion.quote}</span>
                      </Banner>
                    )}

                    {expandedReasons[d.id] && (
                      <p className="muted" style={{ fontSize: 14 }}>
                        {d.reason}
                      </p>
                    )}

                    {isEditing ? (
                      <div className="stack-2">
                        <Input
                          id={`edit-${d.id}`}
                          label={`Edit ${d.label}`}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                        />
                        <div className="row">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => {
                              if (!editValue.trim()) return;
                              dispatch({
                                type: 'EDIT_DECISION',
                                briefId: brief.id,
                                decisionId: d.id,
                                value: editValue.trim(),
                              });
                              setEditingId(null);
                              showToast(`Saved ${d.label}`);
                            }}
                          >
                            Save
                          </Button>
                          <Button size="sm" onClick={() => setEditingId(null)}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="row">
                        <Button
                          size="sm"
                          onClick={() =>
                            setExpandedReasons((prev) => ({ ...prev, [d.id]: !prev[d.id] }))
                          }
                        >
                          Why this status?
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => {
                            setEditingId(d.id);
                            setEditValue(d.edited_value ?? d.quote ?? '');
                          }}
                        >
                          Edit
                        </Button>
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}

          {rightTab === 'questions' && (
            <Card className="stack-4">
              <p>
                <strong>
                  {selectedQuestions.length} questions close {closedWeight} of {totalOpenWeight} open
                  weight.
                </strong>
              </p>

              <div className="stack-3">
                {questions.map((q, idx) => (
                  <label
                    key={q.id}
                    className="row"
                    style={{ alignItems: 'flex-start', cursor: 'pointer' }}
                  >
                    <input
                      type="checkbox"
                      checked={checkedQuestions[q.id] !== false}
                      onChange={(e) =>
                        setCheckedQuestions((prev) => ({ ...prev, [q.id]: e.target.checked }))
                      }
                      style={{ width: 20, height: 20, marginTop: 4 }}
                    />
                    <div className="stack-1">
                      <span>
                        <strong>{idx + 1}.</strong> {q.text}
                      </span>
                      <span className="muted" style={{ fontSize: 13 }}>
                        closes {q.closes.map((id) => labelById.get(id) ?? id).join(', ')}
                      </span>
                    </div>
                  </label>
                ))}
              </div>

              <p className="muted" style={{ fontSize: 14 }}>
                <strong>Left for later:</strong>{' '}
                {leftForLaterLabels.length > 0 ? leftForLaterLabels.join(', ') : 'None'}
              </p>

              <div className="stack-2">
                <div className="row">
                  <Button
                    variant="primary"
                    disabled={Boolean(sendDisabledReason)}
                    onClick={() => setSendModalOpen(true)}
                  >
                    Send to client
                  </Button>
                  <Button
                    onClick={() => handleCopy(formattedQuestionsMessage, 'Copied questions')}
                    disabled={selectedQuestions.length === 0}
                  >
                    Copy questions
                  </Button>
                </div>
                {sendDisabledReason && (
                  <p className="muted" style={{ fontSize: 13 }}>
                    {sendDisabledReason}
                  </p>
                )}
              </div>
            </Card>
          )}

          {rightTab === 'brief' && (
            <Card className="stack-4">
              <h2>Project brief (draft)</h2>
              <div className="stack-2">
                {decisions.map((d) => {
                  const val =
                    d.edited_value ??
                    (d.status === 'confirmed' && d.quote ? d.quote : 'To be confirmed');
                  return (
                    <div key={d.id} className="row-between">
                      <strong>{d.label}</strong>
                      <span className={val === 'To be confirmed' ? 'muted' : 'mono'}>{val}</span>
                    </div>
                  );
                })}
              </div>

              <div className="stack-2">
                <h3>Deliverables checklist</h3>
                {decisions
                  .filter((d) => d.status === 'confirmed' || Boolean(d.edited_value))
                  .map((d) => (
                    <div key={d.id}>
                      ✓ {d.label}: <span className="mono">{d.edited_value ?? d.quote}</span>
                    </div>
                  ))}
              </div>

              <div className="row">
                <Button onClick={() => handleCopy(buildBriefText(true), 'Copied brief (Markdown)')}>
                  Copy brief (Markdown)
                </Button>
                <Button onClick={() => handleCopy(buildBriefText(false), 'Copied brief (plain text)')}>
                  Copy brief (plain text)
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      <SendModal
        open={sendModalOpen}
        onClose={() => setSendModalOpen(false)}
        clientId={brief.clientId}
        clientName={brief.clientName}
        recipientContact={client?.contactEmail ?? `${brief.clientName.toLowerCase()}.demo@example.com`}
        channel={brief.channel}
        threadId={thread?.id ?? 'th_salon'}
        initialMessage={formattedQuestionsMessage}
        briefId={brief.id}
      />
    </div>
  );
};
