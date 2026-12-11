import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Workspace } from '../types/api';
import { canonicalDecisions, canonicalProgress } from '../lib/readiness';
import { highlight } from '../lib/text';
import { Badge } from './Badge';
import { BriefMapLarge } from './BriefMap';
import { Button } from './Button';
import { ArrowRightIcon } from './Icons';

/* The moment a vague message becomes a brief, using ONLY the server's real result:
   phrases the server actually extracted light up and fill their real slots. While the request is in
   flight we show an honest waiting state (no fake progress). Skipped entirely under reduced motion. */

export const STEP_MS = 240;
export const START_MS = 350;
export const SETTLE_MS = 1500;

/** Total time of the "done" sequence for a given number of evidence quotes. */
export function revealDuration(quotes: number): number {
  return START_MS + Math.min(quotes, 12) * STEP_MS + SETTLE_MS;
}

export const AnalysisReveal: React.FC<{
  phase: 'working' | 'done';
  rawText: string;
  aiMode: 'ai' | 'rules_only' | null;
  ws: Workspace | null;
  onOpen: () => void;
}> = ({ phase, rawText, aiMode, ws, onOpen }) => {
  const openRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    if (phase === 'done') openRef.current?.focus();
    else boxRef.current?.focus();
  }, [phase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (phase === 'done' && (e.key === 'Escape' || e.key === 'Enter')) { e.preventDefault(); onOpen(); }
      if (e.key === 'Tab') { e.preventDefault(); openRef.current?.focus(); } // single control: keep focus inside
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, onOpen]);

  const req = ws?.messages.find((m) => m.kind === 'request');
  const canon = ws ? canonicalDecisions(ws.decisions) : [];
  const withQuote = req ? canon.filter((d) => d.source_message_id === req.id && d.start !== null && d.end !== null)
    .sort((a, b) => (a.start ?? 0) - (b.start ?? 0)) : [];
  const delayOf = new Map(withQuote.map((d, i) => [d.decision_id, START_MS + i * STEP_MS]));
  const lastDelay = START_MS + withQuote.length * STEP_MS;
  const segs = req ? highlight(req.masked_text, withQuote.map((d) => ({
    start: d.start!, end: d.end!, key: d.decision_id, tone: d.status === 'confirmed' ? 'confirmed' as const : 'unclear' as const,
  }))) : [];
  const cp = ws ? canonicalProgress(ws.decisions) : null;
  const questions = ws?.question_round?.questions.filter((q) => q.selected).length ?? 0;

  return createPortal(
    <div className="reveal" role="dialog" aria-modal="true" aria-labelledby="reveal-title">
      <div className={`reveal-inner ${phase === 'done' ? 'is-done' : 'is-working'}`} data-animate="" ref={boxRef} tabIndex={-1}>
        <div className="stack-1">
          <span className="section-label">{phase === 'working' ? 'On the server' : aiMode === 'ai' ? 'Analysed with AI' : 'Analysed with rules'}</span>
          <h2 id="reveal-title" className="display reveal-title">
            {phase === 'working' ? 'Reading the message…' : 'Here’s what the client actually said.'}
          </h2>
          <p className="subtle" aria-live="polite">
            {phase === 'working'
              ? `Masking personal details, then ${aiMode === 'ai' ? 'Groq' : 'the rules engine'} looks for evidence. Code checks every quote word for word.`
              : `${withQuote.length} exact quote${withQuote.length === 1 ? '' : 's'} found · names and contact details masked before analysis.`}
          </p>
        </div>

        <div className="quote-box reveal-text" aria-label={phase === 'working' ? 'Your message' : 'Masked message with evidence highlighted'}>
          {phase === 'working' || !req ? rawText : segs.map((s, i) => s.key ? (
            <span key={i} className={`demo-hl ${s.tone === 'confirmed' ? 'c' : 'u'}`} style={{ '--d': `${delayOf.get(s.key) ?? 0}ms` } as React.CSSProperties}>{s.text}</span>
          ) : <React.Fragment key={i}>{s.text}</React.Fragment>)}
        </div>

        {phase === 'working' || !ws ? (
          <div className="brief-map-lg reveal-wait" aria-hidden="true">
            {Array.from({ length: 12 }, (_, i) => (
              <div key={i} className="map-tile"><span className="slot slot-missing size-sm" /><span className="skeleton" style={{ height: 10, width: '70%' }} /></div>
            ))}
          </div>
        ) : (
          <BriefMapLarge
            items={canon.map((d) => ({ id: d.decision_id, label: d.label, status: d.status }))}
            delays={Object.fromEntries(canon.map((d) => [d.decision_id, (delayOf.get(d.decision_id) ?? lastDelay) + 140]))}
          />
        )}

        <div className="row-between reveal-foot" style={{ '--d': `${lastDelay + 250}ms` } as React.CSSProperties}>
          {phase === 'done' && cp ? (
            <span className="row-tight" aria-live="polite">
              <Badge tone="confirmed">{cp.confirmed} confirmed</Badge>
              <Badge tone="unclear">{cp.unclear} unclear</Badge>
              <Badge tone="missing">{cp.missing} missing</Badge>
              {questions > 0 && <span className="subtle">· {questions} questions ready to ask</span>}
              {ws?.analysis.injection_suspected && <Badge tone="unclear">Instructions in the message were ignored</Badge>}
            </span>
          ) : <span className="subtle">This usually takes a few seconds.</span>}
          <Button variant="primary" ref={openRef} disabled={phase !== 'done'} onClick={onOpen}>
            Open brief now <ArrowRightIcon />
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
};
