import React from 'react';
import { CheckIcon } from '../components/Icons';
import { TopBar } from '../components/Layout';
import { MessageComposer } from '../components/MessageComposer';

export const LandingPage: React.FC = () => {
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', flexDirection: 'column' }}>
      <TopBar />

      <main
        style={{
          maxWidth: 1040,
          width: '100%',
          margin: '0 auto',
          padding: '48px 20px 56px',
          display: 'flex',
          flexDirection: 'column',
          gap: 28,
        }}
      >
        <div style={{ textAlign: 'center', maxWidth: 760, margin: '0 auto' }}>
          <h1 className="t-hero">
            Turn a vague client message
            <br />
            into a <span style={{ color: 'var(--accent-strong)' }}>clear brief.</span>
          </h1>
          <p className="t-secondary" style={{ marginTop: 14, fontSize: 19 }}>
            See what the client said, what is unclear, and what to ask.
          </p>
        </div>

        <MessageComposer />

        <div className="grid-3" style={{ marginTop: 8 }}>
          <div className="card card--top-teal">
            <div className="t-micro" style={{ color: 'var(--accent-strong)' }}>1 Paste</div>
            <div className="t-card-title" style={{ marginTop: 6 }}>Paste message</div>
            <p className="t-secondary" style={{ marginTop: 6 }}>
              Drop in any WhatsApp or email request from a client.
            </p>
          </div>
          <div className="card card--top-warn">
            <div className="t-micro" style={{ color: 'var(--warn-text)' }}>2 See the gaps</div>
            <div className="t-card-title" style={{ marginTop: 6 }}>See the gaps</div>
            <p className="t-secondary" style={{ marginTop: 6 }}>
              Confirmed facts, vague words, and missing items in one list.
            </p>
          </div>
          <div className="card card--top-navy">
            <div className="t-micro" style={{ color: 'var(--navy-dark)' }}>3 Ask the client</div>
            <div className="t-card-title" style={{ marginTop: 6 }}>Ask the client</div>
            <p className="t-secondary" style={{ marginTop: 6 }}>
              Approve clear questions and lock the brief from their reply.
            </p>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
            marginTop: 4,
            textAlign: 'center',
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CheckIcon size={16} color="var(--ok)" />
            <span>Phone and email are hidden before analysis</span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <CheckIcon size={16} color="var(--ok)" />
            <span>Every quote is checked against the client&apos;s own words</span>
          </div>
        </div>
      </main>
    </div>
  );
};
