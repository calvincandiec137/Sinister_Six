import React, { useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Status } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { highlight, restorePlaceholders } from '../../lib/text';
import { canonicalDecisions } from '../../lib/readiness';
import { Badge } from '../../components/Badge';
import { Banner } from '../../components/Banner';
import { BriefMapLarge, SlotGlyph, statusText } from '../../components/BriefMap';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { LedgerRow } from '../../components/LedgerRow';
import { DecisionDetail } from './DecisionCard';
import { ChecklistSection } from './RequirementsTab';
import { useProject } from './context';

type FilterMode = 'all' | 'open' | Status;

const GROUPS: { status: Status; title: string; hint: string }[] = [
  { status: 'unclear', title: 'Unclear', hint: 'Mentioned, but vague or tentative' },
  { status: 'missing', title: 'Missing', hint: 'Not stated by the client' },
  { status: 'confirmed', title: 'Confirmed', hint: 'Backed by the client’s exact words' },
  { status: 'not_applicable', title: 'Not applicable', hint: 'Marked not applicable' },
];

/** Review = sticky evidence inspector + filterable 12-decision ledger + project checklist. */
export const ReviewTab: React.FC = () => {
  const { ws, update, goTab, label } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [selected, setSelected] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const [pane, setPane] = useState<'message' | 'decisions'>('decisions');
  const [filter, setFilter] = useState<FilterMode>('all');
  const req = ws.messages.find((m) => m.kind === 'request');
  const canonical = canonicalDecisions(ws.decisions);

  const segments = useMemo(() => {
    if (!req) return [];
    const spans = ws.decisions
      .filter((d) => d.source_message_id === req.id && d.start !== null && d.end !== null)
      .map((d) => ({ start: d.start!, end: d.end!, key: d.decision_id, tone: d.status === 'confirmed' ? 'confirmed' as const : 'unclear' as const }));
    const vague = ws.analysis.vague_terms.map((v, i) => ({ start: v.start, end: v.end, key: `vague_${i}`, tone: 'vague' as const }));
    return highlight(req.masked_text, [...spans, ...vague]);
  }, [ws, req]);

  const select = (key: string) => {
    setSelected(key);
    setOpenId(key);
    setFilter('all');
    setPane('decisions');
    window.requestAnimationFrame(() => document.getElementById(`row-${key}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  };

  const v = ws.analysis.verification;
  const maskCount = req ? Object.keys(req.mask_map).length : 0;

  const counts = useMemo(() => ({
    all: canonical.length,
    open: canonical.filter((d) => d.status === 'unclear' || d.status === 'missing').length,
    unclear: canonical.filter((d) => d.status === 'unclear').length,
    missing: canonical.filter((d) => d.status === 'missing').length,
    confirmed: canonical.filter((d) => d.status === 'confirmed').length,
  }), [canonical]);

  const visibleGroups = useMemo(() => {
    if (filter === 'all') return GROUPS;
    if (filter === 'open') return GROUPS.filter((g) => g.status === 'unclear' || g.status === 'missing');
    return GROUPS.filter((g) => g.status === filter);
  }, [filter]);

  return (
    <div className="stack-4">
      {ws.project.suggested_project_type && !ws.project.project_type && (
        <Banner tone="info" action={
          <div className="row-tight">
            <Button size="sm" variant="primary" disabled={!!busy}
              onClick={() => run('type', async () => { update(await api.patchProject(ws.project.id, { project_type: ws.project.suggested_project_type })); showToast('Project type confirmed'); })}>
              Confirm
            </Button>
            <Button size="sm" onClick={() => document.getElementById('checklist')?.scrollIntoView({ behavior: 'smooth' })}>Choose another</Button>
          </div>
        }>
          <strong>Suggested project type: {ws.project.suggested_project_type_label}.</strong>{' '}
          {v.project_type_source === 'ai'
            ? <>AI suggestion{v.project_type_quote ? <> based on “<span className="mono">{v.project_type_quote}</span>”</> : ''}.</>
            : v.project_type_source === 'rule_fallback'
            ? 'AI suggestion was unavailable, so this comes from keywords.'
            : 'This is a suggestion from keywords.'}{' '}
          Confirming adds that type’s checklist items (as Missing, never Confirmed).
        </Banner>
      )}
      <ErrorBanner error={error} />

      <div className="mobile-pane-tabs">
        <div className="segmented" role="group" aria-label="Show">
          <button type="button" aria-pressed={pane === 'message'} onClick={() => setPane('message')}>Client message</button>
          <button type="button" aria-pressed={pane === 'decisions'} onClick={() => setPane('decisions')}>Decisions</button>
        </div>
      </div>

      <div className="review-layout">
        <aside className={`sticky-pane stack-4 ${pane === 'message' ? '' : 'hide-on-mobile'}`} aria-label="Original request">
          <div className="inspector-card">
            <div className="row-between">
              <span className="section-label">Original request</span>
              {req && maskCount > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setShowOriginal((s) => !s)} aria-pressed={showOriginal}>
                  {showOriginal ? 'Show masked' : 'Show original'}
                </Button>
              )}
            </div>
            {req ? (
              showOriginal ? (
                <div className="quote-box">{restorePlaceholders(req.masked_text, req.mask_map)}</div>
              ) : (
                <div className="quote-box">
                  {segments.map((s, i) =>
                    s.key && s.tone !== 'vague' ? (
                      <mark key={i} tabIndex={0} role="button"
                        className={`quote-mark ${s.tone === 'unclear' ? 'quote-mark-vague' : ''} ${selected === s.key ? 'quote-mark-selected' : ''}`}
                        aria-label={`${label(s.key)} evidence`}
                        onClick={() => select(s.key!)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(s.key!); } }}>
                        {s.text}
                      </mark>
                    ) : s.tone === 'vague' ? (
                      <span key={i} className="vague-term" title="Vague term">{s.text}</span>
                    ) : (
                      <React.Fragment key={i}>{s.text}</React.Fragment>
                    )
                  )}
                </div>
              )
            ) : <p className="subtle">No original request.</p>}
            <p className="subtle">
              {showOriginal ? 'Original text — visible only to you, never sent to AI.' : 'Masked text as seen by AI. Click any highlight to inspect its decision.'}
            </p>
          </div>

          <div className="inspector-card">
            <span className="section-label">Verification & Privacy</span>
            <div className="inspector-metrics">
              <div className="inspector-metric">
                <span className="m-label">Evidence Lock</span>
                <span className="m-val">
                  {ws.analysis.mode ? `${v.quotes_verified ?? 0} / ${v.quotes_proposed ?? 0} exact` : 'Pending'}
                </span>
              </div>
              <div className="inspector-metric">
                <span className="m-label">PII Masked</span>
                <span className="m-val">{maskCount} {maskCount === 1 ? 'token' : 'tokens'}</span>
              </div>
            </div>

            {ws.analysis.vague_terms.length > 0 && (
              <div className="stack-1">
                <span className="subtle">Vague terms flagged:</span>
                <div className="row-tight">
                  {ws.analysis.vague_terms.map((t, i) => (
                    <Badge key={`${t.text}-${i}`} tone="unclear">“{t.text}”</Badge>
                  ))}
                </div>
              </div>
            )}

            <div className="divider" />
            <div className="row-tight" style={{ fontSize: 12, color: 'var(--muted)' }}>
              <span className="row-tight"><SlotGlyph status="confirmed" size="xs" /> Confirmed</span>
              <span className="row-tight"><SlotGlyph status="unclear" size="xs" /> Unclear</span>
              <span className="row-tight"><SlotGlyph status="missing" size="xs" /> Missing</span>
            </div>
            <span className="subtle">
              {v.quotes_failed ? `${v.quotes_failed} unverified AI quote(s) rejected. ` : ''}
              Code, not the AI, decides every status.
            </span>
          </div>
        </aside>

        <div className={`stack-5 ${pane === 'decisions' ? '' : 'hide-on-mobile'}`}>
          <section className="stack-3" aria-labelledby="decisions-h">
            <div className="row-between">
              <div className="stack-1">
                <h2 id="decisions-h">The 12 decisions</h2>
                <span className="subtle">Click a tile or row to verify or edit</span>
              </div>
              <div className="segmented" role="group" aria-label="Filter decisions">
                <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>All ({counts.all})</button>
                <button type="button" aria-pressed={filter === 'open'} onClick={() => setFilter('open')}>Open ({counts.open})</button>
                <button type="button" aria-pressed={filter === 'unclear'} onClick={() => setFilter('unclear')}>Unclear ({counts.unclear})</button>
                <button type="button" aria-pressed={filter === 'missing'} onClick={() => setFilter('missing')}>Missing ({counts.missing})</button>
                <button type="button" aria-pressed={filter === 'confirmed'} onClick={() => setFilter('confirmed')}>Confirmed ({counts.confirmed})</button>
              </div>
            </div>

            <BriefMapLarge items={canonical.map((d) => ({ id: d.decision_id, label: d.label, status: d.status }))}
              selected={selected} onSelect={select} />

            <div className="ledger">
              {visibleGroups.map((g) => {
                const items = canonical.filter((d) => d.status === g.status);
                if (items.length === 0) return null;
                return (
                  <React.Fragment key={g.status}>
                    <div className="ledger-group-head">
                      <span className="row-tight"><SlotGlyph status={g.status} size="xs" /> <strong className="strong" style={{ fontSize: 12 }}>{g.title}</strong> · {g.hint}</span>
                      <span className="mono">{items.length}</span>
                    </div>
                    {items.map((d) => (
                      <LedgerRow key={d.decision_id} id={d.decision_id} open={openId === d.decision_id} selected={selected === d.decision_id}
                        onToggle={() => { setSelected(d.decision_id); setOpenId(openId === d.decision_id ? null : d.decision_id); }}
                        glyph={<SlotGlyph status={d.status} title={statusText(d.status)} />}
                        label={d.label}
                        preview={d.quote ? `“${d.quote}”` : d.user_value ?? (d.status === 'not_applicable' ? 'Not applicable' : 'Not stated')}
                        previewEmpty={!d.quote && !d.user_value}
                        previewTitle={d.quote ?? d.user_value ?? undefined}
                        trailing={d.edited ? <Badge tone="violet">Edited by you</Badge> : undefined}>
                        <DecisionDetail d={d} />
                      </LedgerRow>
                    ))}
                  </React.Fragment>
                );
              })}
            </div>

            <div className="row-tight">
              <Button size="sm" variant="primary" onClick={() => goTab('ask')}>Ask the client about open items</Button>
              <Button size="sm" variant="secondary" onClick={() => goTab('brief')}>View the brief</Button>
            </div>
          </section>

          <ChecklistSection />
        </div>
      </div>
    </div>
  );
};
