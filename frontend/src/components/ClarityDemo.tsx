import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { Status } from '../types/api';
import { SALON_RAW } from '../mock/fixtures';
import { BriefMapLarge, type SlotItem } from './BriefMap';
import { Button } from './Button';

/* ILLUSTRATION ONLY — not a live analysis. It shows, with the bundled salon sample, how a vague
   request fills the 12-slot brief. The outcome below (2 confirmed, 3 unclear, 7 missing) matches
   what BriefReady's deterministic rules produce for this exact message.
   Progressive enhancement: the final state is the default markup; the animation is opt-in
   (added only after mount, when visible, and only without prefers-reduced-motion). */

const HIGHLIGHTS: { phrase: string; tone: 'c' | 'u'; decision: string; delay: number }[] = [
  { phrase: 'modern', tone: 'u', decision: 'design_brand', delay: 250 },
  { phrase: 'something simple with online booking', tone: 'u', decision: 'features', delay: 650 },
  { phrase: "I'll send my own photos and the text", tone: 'c', decision: 'content_owner', delay: 1050 },
  { phrase: 'launch before 1 March', tone: 'c', decision: 'deadline', delay: 1450 },
  { phrase: 'Budget not too high', tone: 'u', decision: 'budget', delay: 1850 },
];

const LABELS: [string, string][] = [
  ['pages', 'Pages'], ['features', 'Features'], ['content_owner', 'Content'], ['design_brand', 'Design'],
  ['hosting', 'Hosting'], ['domain', 'Domain'], ['deadline', 'Deadline'], ['budget', 'Budget'],
  ['revisions', 'Revisions'], ['acceptance', 'Acceptance'], ['maintenance', 'Maintenance'], ['approver', 'Approver'],
];

const QUESTIONS = [
  'How many pages? (a) 1 (b) 3 to 5 (c) 6 to 10 (d) not sure, suggest',
  'What budget range do you have? (a) under INR 20,000 (b) INR 20,000 to 40,000 (c) above INR 40,000 (d) not sure, suggest',
];

function segments(text: string) {
  const marks = HIGHLIGHTS.map((h) => ({ ...h, start: text.indexOf(h.phrase) })).filter((h) => h.start >= 0).sort((a, b) => a.start - b.start);
  const out: React.ReactNode[] = [];
  let cursor = 0;
  marks.forEach((m, i) => {
    if (m.start > cursor) out.push(text.slice(cursor, m.start));
    out.push(<span key={i} className={`demo-hl ${m.tone}`} style={{ '--d': `${m.delay}ms` } as React.CSSProperties}>{m.phrase}</span>);
    cursor = m.start + m.phrase.length;
  });
  out.push(text.slice(cursor));
  return out;
}

export const ClarityDemo: React.FC = () => {
  const ref = useRef<HTMLElement>(null);
  const [run, setRun] = useState(0); // 0 = static final state; >0 = animation run id

  const statusOf = (id: string): Status => {
    const h = HIGHLIGHTS.find((x) => x.decision === id);
    return h ? (h.tone === 'c' ? 'confirmed' : 'unclear') : 'missing';
  };
  const items: SlotItem[] = LABELS.map(([id, label]) => ({ id, label, status: statusOf(id) }));
  const delays = Object.fromEntries(LABELS.map(([id]) => {
    const h = HIGHLIGHTS.find((x) => x.decision === id);
    return [id, h ? h.delay + 180 : 2300];
  }));

  const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const el = ref.current;
    if (!el || reduced() || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setRun(1);
        io.disconnect();
      }
    }, { threshold: 0.35 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const replay = useCallback(() => { if (!reduced()) setRun((r) => r + 1); }, []);

  return (
    <figure ref={ref} className="demo" data-animate={run > 0 ? '' : undefined} key={run} aria-label="Illustration of a sample analysis">
      <figcaption className="demo-caption">
        <span>Illustration · sample message · not a live analysis</span>
        <Button size="sm" variant="ghost" onClick={replay} aria-label="Replay illustration">Replay</Button>
      </figcaption>
      <div className="stack-2">
        <span className="section-label">A client writes</span>
        <div className="bubble" style={{ maxWidth: '100%', fontSize: 14 }}>{segments(SALON_RAW)}</div>
      </div>
      <div className="demo-arrow" style={{ '--d': '2100ms' } as React.CSSProperties}>the brief fills in</div>
      <BriefMapLarge items={items} delays={delays} />
      <div className="row-tight subtle">
        <span>2 confirmed · 3 unclear · 7 missing</span>
      </div>
      <div className="stack-2">
        <span className="section-label">So you ask</span>
        {QUESTIONS.map((q, i) => (
          <div key={q} className="demo-q" style={{ '--d': `${2600 + i * 350}ms` } as React.CSSProperties}>{i + 1}. {q}</div>
        ))}
      </div>
    </figure>
  );
};
