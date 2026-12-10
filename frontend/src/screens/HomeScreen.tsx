import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useHealth } from '../api/useHealth';
import type { DashboardProject } from '../types/api';
import { AnalyseForm } from '../components/AnalyseForm';
import { ClarityDemo } from '../components/ClarityDemo';
import { CheckIcon, XSmallIcon } from '../components/Icons';
import { AgentTrack } from '../components/Tracks';

const REAL = [
  'Analysis with Groq AI, or deterministic rules when AI is off',
  'Briefs, decisions, versions and the change log, saved on the server',
  'Questions, drafts, approvals, reply matching and scope checks',
];
const DEMO = [
  'Inbox threads and client history',
  'Gmail and WhatsApp connections, kill switch and demo audit log',
  'The Policy page tester (runs in your browser)',
];

/** Entry experience: the promise, a working composer, an illustration of the idea, the agents, and honesty. */
export const HomeScreen: React.FC = () => {
  const navigate = useNavigate();
  const { health, error: healthError } = useHealth();
  const [latest, setLatest] = useState<DashboardProject | null>(null);

  useEffect(() => {
    api.dashboard().then((d) => setLatest(d.projects[0] ?? null)).catch(() => setLatest(null));
  }, []);

  return (
    <div className="landing stack-7">
      <section className="hero" aria-labelledby="hero-h">
        <div className="stack-5">
          <div className="stack-3">
            <h1 id="hero-h">Turn uncertainty into <em>clarity</em> before work begins.</h1>
            <p className="lede">
              Paste a vague client request. BriefReady shows what was actually said, what is still missing, and exactly
              what to ask — before you quote.
            </p>
          </div>

          <div className="composer stack-3">
            <AnalyseForm compact />
          </div>

          <div className="row-tight subtle" aria-live="polite">
            {healthError ? (
              <span><span className="status-dot err" style={{ display: 'inline-block', marginRight: 6 }} />Server unreachable — start the backend to analyse.</span>
            ) : health ? (
              <span className="row-tight">
                <span className={`status-dot ${health.ai.mode === 'ai' ? 'ok' : 'warn'}`} />
                {health.ai.mode === 'ai' ? <>AI mode · <span className="mono">{health.ai.model}</span></> : 'Rules-only mode (no AI key configured)'}
              </span>
            ) : <span>Checking server…</span>}
            {latest && (
              <>
                <span aria-hidden="true">·</span>
                <Link to={`/projects/${latest.id}`}>Continue: {latest.name} →</Link>
              </>
            )}
          </div>
        </div>

        <ClarityDemo />
      </section>

      <section className="stack-4" aria-labelledby="agents-h">
        <div className="row-between">
          <div className="stack-1">
            <h2 id="agents-h">Four agents, one brief — and you decide at every step</h2>
            <span className="subtle">The AI proposes. Code checks every quote against the client’s exact words. You approve.</span>
          </div>
          <button type="button" className="br-btn br-btn-sm" onClick={() => navigate('/security')}>How data is handled</button>
        </div>
        <AgentTrack />
      </section>

      <section className="honest-band" aria-label="What is real in this build">
        <div className="stack-2">
          <span className="section-label">Real, on the server</span>
          <ul className="check-list">
            {REAL.map((r) => <li key={r}><span className="tick"><CheckIcon /></span>{r}</li>)}
          </ul>
        </div>
        <div className="stack-2">
          <span className="section-label">Simulated in this demo</span>
          <ul className="check-list">
            {DEMO.map((r) => <li key={r}><span className="cross"><XSmallIcon /></span>{r}</li>)}
          </ul>
          <span className="subtle">BriefReady never sends a message. Approved messages are copied and sent by you.</span>
        </div>
      </section>

      <footer className="site-footer">
        <span className="display" style={{ fontSize: 18, color: 'var(--text)' }}>BriefReady</span>
        <span className="row-tight">
          <Link to="/dashboard">Dashboard</Link>
          <Link to="/policy">Guardrails</Link>
          <Link to="/security">Privacy and security</Link>
        </span>
      </footer>
    </div>
  );
};
