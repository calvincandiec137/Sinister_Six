import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { analyseText, ClientRequestError } from '../api/client';
import { EXAMPLE_CHIPS } from '../data/johnDoeData';
import { useApp } from '../store/appStore';
import type { Channel } from '../types/api';
import { Loader } from './ui';

const LOADING_STEPS = [
  'Hiding contact details',
  'Finding what the client said',
  'Checking every quote',
];

export const MessageComposer: React.FC<{
  compactChips?: boolean;
  inputRef?: React.RefObject<HTMLTextAreaElement>;
  placeholder?: string;
}> = ({ compactChips = false, inputRef, placeholder = "Paste your client's message here..." }) => {
  const { currentUser, setVisitorWorkspace, saveVisitorAnalysisToAccount, addSafetyEvent } = useApp();
  const navigate = useNavigate();

  const [text, setText] = useState('');
  const [loading, setLoading] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading) return;
    setStepIndex(0);
    const id = setInterval(() => {
      setStepIndex((i) => (i + 1 < LOADING_STEPS.length ? i + 1 : i));
    }, 900);
    return () => clearInterval(id);
  }, [loading]);

  const runAnalysis = async (
    rawText: string,
    meta?: { clientName?: string; business?: string; channel?: Channel }
  ) => {
    const trimmed = rawText.trim();
    if (trimmed.length < 10) return;
    setError(null);
    setLoading(true);
    try {
      const ws = await analyseText({
        text: trimmed.slice(0, 6000),
        client_name: meta?.clientName,
        business: meta?.business,
        channel: meta?.channel,
      });
      if (currentUser) {
        const cid = saveVisitorAnalysisToAccount(ws);
        if (ws.analysis.injection_suspected) {
          addSafetyEvent(String(ws.client?.name || 'Client'), 'Hidden instruction in a client message', 'Ignored', 'Hidden instruction shield');
        }
        navigate(`/project/${cid}/review`);
      } else {
        setVisitorWorkspace(ws);
        navigate('/project/visitor/review');
      }
    } catch (err) {
      if (err instanceof ClientRequestError && err.code === 'NETWORK') {
        setError('We could not reach BriefReady. Check your connection and try again.');
      } else {
        setError('We could not analyse this message. Try again.');
      }
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: 760, margin: '0 auto', width: '100%' }}>
        <Loader steps={LOADING_STEPS} stepIndex={stepIndex} />
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 760, margin: '0 auto', width: '100%' }}>
      <div
        className="composer-box"
        style={{
          position: 'relative',
          border: '2px solid var(--navy-dark)',
          background: '#FFFFFF',
          height: 140,
        }}
      >
        <textarea
          ref={inputRef}
          aria-label="Client message"
          value={text}
          maxLength={6000}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder}
          style={{
            width: '100%',
            height: '100%',
            border: 'none',
            background: 'transparent',
            padding: '14px 66px 14px 16px',
            resize: 'none',
            fontSize: 17,
            outline: 'none',
          }}
        />
        <button
          type="button"
          aria-label="Analyse message"
          disabled={text.trim().length < 10}
          onClick={() => runAnalysis(text)}
          style={{
            position: 'absolute',
            right: 10,
            bottom: 10,
            width: 44,
            height: 44,
            background: 'var(--accent-strong)',
            color: '#FFFFFF',
            border: 'none',
            cursor: text.trim().length < 10 ? 'not-allowed' : 'pointer',
            opacity: text.trim().length < 10 ? 0.45 : 1,
            fontSize: 20,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          →
        </button>
      </div>

      {text.length > 5000 && (
        <div className="t-meta" style={{ textAlign: 'right', marginTop: 4 }}>
          {text.length} / 6000
        </div>
      )}

      {error && (
        <div className="field__error" style={{ marginTop: 8 }}>
          {error}
        </div>
      )}

      <div
        className="chips-row"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          marginTop: 12,
          flexWrap: 'wrap',
        }}
      >
        <span className="t-meta">Try an example:</span>
        {EXAMPLE_CHIPS.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className="btn btn--outline btn--sm"
            style={{ textTransform: 'none', fontWeight: 400, flexShrink: 0 }}
            onClick={() => {
              setText(chip.text);
              runAnalysis(chip.text, {
                clientName: chip.clientName,
                business: chip.business,
                channel: chip.channel,
              });
            }}
          >
            {compactChips ? chip.shortLabel : chip.label}
          </button>
        ))}
      </div>

      <style>{`
        @media (max-width: 767px) {
          .composer-box { height: 160px !important; }
          .chips-row { flex-wrap: nowrap !important; overflow-x: auto; padding-bottom: 4px; }
        }
      `}</style>
    </div>
  );
};
