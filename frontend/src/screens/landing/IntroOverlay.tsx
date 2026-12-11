import React, { useCallback, useEffect, useRef } from 'react';

/* Intro: a vague client message becomes a clear brief (about 6 s, once per session).
   One parent owns the timeline: phase start times are CSS variables on .intro, and every child
   staggers from them. Only transform and opacity animate. The overlay never traps the page:
   any click, key press or focus change ends it and moves focus to the paste box. */

export const INTRO_KEY = 'briefready:v1:intro-seen';
export const INTRO_TOTAL_MS = 6000;

/** Phase starts (ms), matching the storyboard. */
const PHASES = { type: 0, unclear: 1000, missing: 2000, questions: 3200, reply: 4500, outro: 5500 };

export function introAlreadySeen(): boolean {
  try {
    return window.sessionStorage.getItem(INTRO_KEY) === '1';
  } catch {
    return true; // storage blocked: don't risk replaying on every load
  }
}

export function markIntroSeen(): void {
  try {
    window.sessionStorage.setItem(INTRO_KEY, '1');
  } catch {
    // ignore
  }
}

const MESSAGE: { text: string; unclear?: boolean }[] = [
  { text: 'Build a ' }, { text: 'modern', unclear: true }, { text: ' website ' }, { text: 'quickly', unclear: true },
];

const TAGS = [
  { ask: 'Pages?', answer: 'Pages: 5' },
  { ask: 'Features?', answer: 'Booking + gallery' },
  { ask: 'Who supplies content?', answer: 'Client sends photos' },
  { ask: 'Hosting and domain?', answer: 'Owns domain' },
  { ask: 'By when exactly?', answer: '1 March' },
  { ask: 'What counts as done?', answer: 'Bookings work' },
];

const QUESTIONS = [
  'Which pages do you need?',
  'Which features: booking, payments, gallery?',
  'Who supplies the text and photos?',
  'Do you already have hosting and a domain?',
  'What date, and what counts as done?',
];

const Pill: React.FC<{ kind: 'confirmed' | 'unclear' | 'missing'; className?: string; style?: React.CSSProperties }> = ({ kind, className = '', style }) => (
  <span className={`ipill ipill-${kind} ${className}`} style={style}>
    <span className={`pill-shape ps-${kind}`} />
    {kind === 'confirmed' ? 'CONFIRMED' : kind === 'unclear' ? 'UNCLEAR' : 'MISSING'}
  </span>
);

export const IntroOverlay: React.FC<{ onDone: (reason: 'finished' | 'skipped') => void }> = ({ onDone }) => {
  const doneRef = useRef(false);
  const finish = useCallback((reason: 'finished' | 'skipped') => {
    if (doneRef.current) return;
    doneRef.current = true;
    onDone(reason);
  }, [onDone]);

  useEffect(() => {
    markIntroSeen();
    const t = window.setTimeout(() => finish('finished'), INTRO_TOTAL_MS);
    // Never block the page: any key ends the intro (the parent then focuses the paste box,
    // so a paste or typed character lands there). Enter/Space on the Skip button act normally.
    const onKey = (e: KeyboardEvent) => {
      const onSkip = (e.target as HTMLElement | null)?.classList?.contains('intro-skip');
      if (onSkip && (e.key === 'Enter' || e.key === ' ')) return;
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
      if (e.key === 'Tab') e.preventDefault();
      finish('skipped');
    };
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && !el.closest('.intro')) finish('skipped');
    };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKey, true);
      document.removeEventListener('focusin', onFocus);
    };
  }, [finish]);

  const vars = Object.fromEntries(Object.entries(PHASES).map(([k, v]) => [`--p-${k}`, `${v}ms`])) as React.CSSProperties;
  let letter = 0;

  return (
    <div className="intro" style={vars} onPointerDown={(e) => {
      if (!(e.target as HTMLElement).closest('.intro-skip')) finish('skipped');
    }}>
      <p className="sr-only" aria-live="polite">
        A vague client message is turned into a clear brief with the missing decisions flagged.
      </p>
      <button type="button" className="intro-skip" onClick={() => finish('skipped')}>
        Skip intro <span aria-hidden="true">→</span>
      </button>

      <div className="intro-stage" aria-hidden="true">
        <div className="intro-col intro-chat">
          <span className="intro-label">Client · WhatsApp</span>
          <div className="ibubble ibubble-in ib-request">
            <p className="ib-text">
              {MESSAGE.map((part, pi) => {
                const letters = part.text.split('').map((ch) => {
                  const i = letter++;
                  return <span key={i} className="ich" style={{ '--i': i } as React.CSSProperties}>{ch === ' ' ? ' ' : ch}</span>;
                });
                return part.unclear ? (
                  <span key={pi} className="iword" style={{ '--w': pi === 1 ? 0 : 1 } as React.CSSProperties}>
                    <span className="iword-hl" />
                    <span className="iword-text">{letters}</span>
                    <span className="iword-pills">
                      <Pill kind="unclear" className="ip-unclear" />
                      <Pill kind="confirmed" className="ip-confirmed" />
                    </span>
                  </span>
                ) : <React.Fragment key={pi}>{letters}</React.Fragment>;
              })}
            </p>
            <span className="ib-meta">10:15</span>
          </div>

          <div className="ibubble ibubble-out ib-questions">
            <div className="ibq-head">
              <span>Before I quote, could you confirm:</span>
              <span className="ibq-copy">Copy</span>
            </div>
            <ol>
              {QUESTIONS.map((q, i) => (
                <li key={q} style={{ '--i': i } as React.CSSProperties}><span className="ibq-n">{i + 1}.</span> {q}</li>
              ))}
            </ol>
            <span className="ib-meta">Draft · you send it</span>
          </div>

          <div className="ibubble ibubble-in ib-reply">
            <p className="ib-text">Five pages with booking and a gallery. I’ll send photos. I own the domain. Live by 1 March, done when bookings work.</p>
            <span className="ib-meta">10:42</span>
          </div>
        </div>

        <div className="intro-col intro-brief">
          <div className="imeter">
            <div className="imeter-head">
              <span className="intro-label">Readiness</span>
              <span className="imeter-states">
                <span className="ims ims-1">30% · Not ready to quote</span>
                <span className="ims ims-2">100% · Ready to quote</span>
              </span>
            </div>
            <svg viewBox="0 0 300 12" className="imeter-svg" preserveAspectRatio="none">
              <rect x="0" y="0" width="300" height="12" rx="6" className="imeter-track" />
              <rect x="0" y="0" width="300" height="12" rx="6" className="imeter-fill" />
              <rect x="0" y="0" width="300" height="12" rx="6" className="imeter-ok" />
            </svg>
          </div>

          <div className="itags">
            {TAGS.map((t, i) => (
              <div key={t.ask} className="itag" style={{ '--i': i } as React.CSSProperties}>
                <div className="itag-flip">
                  <div className="itag-face itag-front">
                    <span className="itag-ask">{t.ask}</span>
                    <Pill kind="missing" className="itag-pill" />
                  </div>
                  <div className="itag-face itag-back">
                    <span className="itag-ask">{t.answer}</span>
                    <Pill kind="confirmed" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
