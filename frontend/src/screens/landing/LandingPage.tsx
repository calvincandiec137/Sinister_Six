import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useDemo } from '../../store/demoStore';
import { useAccount } from '../../store/account';
import { useHealth } from '../../api/useHealth';
import { AnalyseForm } from '../../components/AnalyseForm';
import { ArrowRightIcon, MoonIcon, SunIcon } from '../../components/Icons';
import { LangSwitcher } from '../../components/LangSwitcher';
import { getDict } from '../../i18n/translations';
import { IntroOverlay, introAlreadySeen } from './IntroOverlay';
import { ARCH, FLOW, WOW_FEATURES } from './content';

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

/** Scroll reveal (progressive enhancement): content is visible by default; motion is added only after mount. */
function useReveal(rootRef: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root || prefersReducedMotion() || !('IntersectionObserver' in window)) return;
    root.classList.add('js-reveal');
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add('is-in');
          io.unobserve(e.target);
        }
      }
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
    root.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [rootRef]);
}

const k = (n: number) => ({ '--k': n } as React.CSSProperties);

const Mark: React.FC<{ kind: 'confirmed' | 'unclear' | 'missing' }> = ({ kind }) => (
  <span className={`br-badge br-badge-${kind} mark-pill`}>
    <span className={`pill-shape ps-${kind}`} aria-hidden="true" />
    {kind === 'confirmed' ? 'Confirmed' : kind === 'unclear' ? 'Unclear' : 'Missing'}
  </span>
);

export const LandingPage: React.FC = () => {
  const { theme, setTheme, lang } = useDemo();
  const dict = getDict(lang);
  const { locked, promptSignIn } = useAccount();
  const { health, error: healthError } = useHealth();
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  // off = no intro this visit; late = intro playing or finished on its own (hero enters with the outro);
  // now = intro skipped (hero enters immediately).
  const [showIntro, setShowIntro] = useState(() => !(introAlreadySeen() || prefersReducedMotion()));
  const [entry, setEntry] = useState<'off' | 'late' | 'now'>(() => (showIntro ? 'late' : 'off'));
  const isDark = theme !== 'light';
  useReveal(rootRef);

  const endIntro = useCallback((reason: 'finished' | 'skipped') => {
    setShowIntro(false);
    if (reason === 'skipped') setEntry('now');
    pasteRef.current?.focus({ preventScroll: true });
  }, []);

  // Keep the page from scrolling under the intro; the paste box stays focusable.
  useEffect(() => {
    if (!showIntro) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [showIntro]);

  return (
    <div className={`landing-page ${entry === 'off' ? '' : `intro-${entry}`}`} ref={rootRef}>
      {showIntro && <IntroOverlay onDone={endIntro} />}
      <a className="skip-link" href="#hero-paste">Skip to the paste box</a>

      <header className="lp-nav">
        <div className="lp-nav-inner">
          <Link to="/" className="lp-brand" aria-label="BriefReady home">
            <span className="brand-glyphs" aria-hidden="true">
              <span className="pill-shape ps-confirmed" /><span className="pill-shape ps-unclear" /><span className="pill-shape ps-missing" />
            </span>
            BriefReady
          </Link>
          <nav className="lp-links" aria-label="Page sections">
            <a href="#flow">{dict.howItWorks}</a>
            <a href="#architecture">{dict.architecture}</a>
            <a href="#why-unique">{dict.highlights}</a>
          </nav>
          <div className="lp-actions">
            <LangSwitcher />
            <button type="button" className="icon-btn" onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}>
              {isDark ? <SunIcon /> : <MoonIcon />}
            </button>
            {locked
              ? <button type="button" className="lp-btn lp-btn-ghost" onClick={() => promptSignIn()}>{dict.signIn}</button>
              : <Link className="lp-btn lp-btn-ghost" to="/dashboard">{dict.navDashboard}</Link>}
            <Link className="lp-btn lp-btn-primary" to="/new">{dict.openApp}</Link>
          </div>
        </div>
      </header>

      <main id="main">
        {/* ------------------------------------------------------------ hero */}
        <section className="lp-hero" aria-labelledby="hero-h">
          <div className="hero-grid" aria-hidden="true">
            <div className="hero-grid-base" />
            <div className="hero-grid-shine"><div className="hero-grid-shine-inner" /></div>
          </div>

          <div className="lp-hero-inner">
            <span className="eyebrow hero-anim" style={k(0)}>{dict.heroPill}</span>
            <h1 id="hero-h" className="hero-title hero-anim" style={k(1)}>{dict.heroTitle1} {dict.heroTitle2}</h1>
            <p className="hero-lede hero-anim" style={k(2)}>
              {dict.heroLede}
            </p>

            <div className="hero-quotes hero-anim" style={k(3)}>
              <figure className="quote-card quote-before">
                <blockquote>{dict.quoteBeforePrefix}<mark className="q-unclear">{dict.quoteModern}</mark>{dict.quoteBeforeMid}<mark className="q-unclear">{dict.quoteQuickly}</mark>.”</blockquote>
                <figcaption><Mark kind="unclear" /><span>What the client sent</span></figcaption>
              </figure>
              <span className="quote-arrow" aria-hidden="true"><ArrowRightIcon size={20} /></span>
              <figure className="quote-card quote-after">
                <blockquote>{dict.quoteAfter}</blockquote>
                <figcaption><Mark kind="confirmed" /><span>What you quote from</span></figcaption>
              </figure>
            </div>

            <div className="hero-composer-wrap hero-anim" style={k(4)}>
              <AnalyseForm hero textareaRef={pasteRef} />
            </div>

            <p className="hero-status label-mono hero-anim" style={k(5)} aria-live="polite">
              {healthError ? (
                <><span className="status-dot err" /> Server unreachable: start the backend to analyse</>
              ) : health ? (
                <><span className={`status-dot ${health.ai.mode === 'ai' ? 'ok' : 'warn'}`} />
                  {health.ai.mode === 'ai' ? `AI mode · ${health.ai.model}` : 'Rules-only mode · no AI key configured'}</>
              ) : 'Checking server…'}
              <span aria-hidden="true"> · </span>No sign-in needed to review a brief
            </p>
          </div>
        </section>

        {/* ------------------------------------------------------------ current flow */}
        <section className="lp-section" id="flow" aria-labelledby="flow-h">
          <div className="lp-section-inner">
            <header className="section-head" data-reveal>
              <span className="eyebrow">{dict.flowTag}</span>
              <h2 id="flow-h" className="section-title">{dict.flowTitle}</h2>
              <p className="section-lede">
                {dict.flowLead}
              </p>
            </header>

            <div className="flow-pipeline">
              {FLOW.map((s, i) => (
                <React.Fragment key={s.title}>
                  {i > 0 && (
                    <span className="flow-connector" aria-hidden="true">
                      <i />
                    </span>
                  )}
                  <div className={`flow-step ${s.gate ? 'is-gate' : ''}`} data-reveal style={{ '--i': i } as React.CSSProperties}>
                    <div className="flow-step-head">
                      <span className="flow-n">{String(i + 1).padStart(2, '0')}</span>
                      <span className="flow-tag">{s.tag}</span>
                    </div>
                    <h3>{dict.flowSteps[i]?.title ?? s.title}</h3>
                    <p>{dict.flowSteps[i]?.line ?? s.body}</p>
                  </div>
                </React.Fragment>
              ))}
            </div>

            <div className="arch" id="architecture" aria-labelledby="arch-h">
              <header className="section-head" data-reveal>
                <span className="eyebrow">{dict.archTag}</span>
                <h2 id="arch-h" className="section-title">{dict.archTitle}</h2>
                <p className="section-lede">{dict.archLead}</p>
              </header>
              <div className="arch-diagram" data-reveal>
                {ARCH.map((col, ci) => (
                  <React.Fragment key={col.title}>
                    {ci > 0 && <span className="arch-wire" aria-hidden="true"><i /></span>}
                    <div className="arch-col">
                      <span className="label-mono">{col.layer}</span>
                      <h3>{col.title}</h3>
                      <ul>{col.items.map((it) => <li key={it}>{it}</li>)}</ul>
                    </div>
                  </React.Fragment>
                ))}
              </div>
              <ul className="principles" data-reveal>
                <li><span className="pill-shape ps-confirmed" aria-hidden="true" /> Evidence Lock: a value is confirmed only if its quote appears word for word in the client’s message.</li>
                <li><span className="pill-shape ps-unclear" aria-hidden="true" /> Vague words such as “modern” or “quickly” are flagged as unclear, never treated as answers.</li>
                <li><span className="pill-shape ps-missing" aria-hidden="true" /> Twelve canonical decisions decide readiness; missing ones become questions.</li>
              </ul>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------ what makes it unique */}
        <section className="lp-section lp-section-alt" id="why-unique" aria-labelledby="r3-h">
          <div className="lp-section-inner">
            <header className="section-head" data-reveal>
              <span className="eyebrow">{dict.wowTag}</span>
              <h2 id="r3-h" className="section-title">{dict.wowTitle}</h2>
              <p className="section-lede">{dict.wowLead}</p>
            </header>
            <div className="r3-grid">
              {WOW_FEATURES.map((f, i) => (
                <article key={f.title} className="r3-card" data-reveal style={{ '--i': i } as React.CSSProperties}>
                  <span className="r3-n">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{dict.wowCards[i]?.title ?? f.title}</h3>
                  <p className="r3-problem"><span className="label-mono">Typical AI tools</span>{f.others}</p>
                  <p><span className="label-mono">BriefReady</span>{dict.wowCards[i]?.line ?? f.ours}</p>
                  <p className="r3-impact">{dict.wowCards[i]?.tag ?? f.impact}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------ closing call to action */}
        <section className="lp-cta" aria-labelledby="cta-h" data-reveal>
          <h2 id="cta-h" className="section-title">{dict.ctaTitle}</h2>
          <p className="section-lede" style={{ margin: '0 auto var(--sp-4)' }}>{dict.ctaLede}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button type="button" className="lp-btn lp-btn-primary lp-btn-lg" onClick={() => {
              document.getElementById('hero-h')?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
              pasteRef.current?.focus({ preventScroll: true });
            }}>Paste a client message</button>
            <button type="button" className="lp-btn lp-btn-ghost lp-btn-lg" onClick={() => (locked ? promptSignIn('the guest dashboard') : navigate('/dashboard'))}>
              Explore with a guest ID
            </button>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-footer-inner">
          <div className="stack-2">
            <span className="lp-footer-mark">BriefReady</span>
            <span className="muted">Evidence-backed client briefs. BriefReady never sends a message for you.</span>
          </div>
          <nav className="lp-footer-cols" aria-label="Footer">
            <div className="stack-2">
              <span className="label-mono">Product</span>
              <Link to="/new">Open app</Link>
              <a href="#flow">How it works</a>
              <a href="#why-unique">Why BriefReady</a>
            </div>
            <div className="stack-2">
              <span className="label-mono">Trust</span>
              <Link to="/security">Privacy and security</Link>
              <Link to="/policy">Guardrails</Link>
            </div>
          </nav>
        </div>
        <div className="lp-footer-base label-mono">
          <span>Built by Team Sinister Six</span>
          <span>React · FastAPI · Groq</span>
        </div>
      </footer>
    </div>
  );
};
