import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ApiError } from '../types/api';
import { useDemo } from '../store/demoStore';
import { STRINGS } from '../copy/strings';
import { analyse } from '../mock/api';
import { BAKERY_RAW, GYM_RAW, SALON_RAW } from '../mock/fixtures';
import { maskText } from '../shield/mask';
import { Badge } from '../components/Badge';
import { Banner } from '../components/Banner';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { EmptyState } from '../components/EmptyState';
import { Textarea } from '../components/Field';
import { ChatIcon, MailIcon } from '../components/Icons';

export const HomeScreen: React.FC = () => {
  const { state, dispatch, createBriefFromAnalysis, showToast } = useDemo();
  const navigate = useNavigate();

  const [pasteOpen, setPasteOpen] = useState(Boolean(state.pastePrefill));
  const [pasteText, setPasteText] = useState(state.pastePrefill || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError['error'] | null>(null);

  useEffect(() => {
    if (state.pastePrefill) {
      setPasteOpen(true);
      setPasteText(state.pastePrefill);
      dispatch({ type: 'SET_PASTE_PREFILL', text: '' });
    }
  }, [state.pastePrefill, dispatch]);

  const maskResult = useMemo(
    () => maskText(pasteText, state.policy.mask),
    [pasteText, state.policy.mask]
  );

  const handleTrySalon = () => {
    dispatch({ type: 'RESET_SALON' });
    showToast('Opened salon example');
    navigate('/review/br_salon');
  };

  const handleAnalyse = async () => {
    setError(null);
    setLoading(true);
    try {
      const res = await analyse({ text: pasteText });
      const trimmed = pasteText.trim();
      let id = `br_${state.counter}`;
      let clientId = 'cl_priya';
      let clientName = 'Priya';
      let business = 'salon';
      let channel: 'whatsapp' | 'gmail' = 'whatsapp';

      if (trimmed === SALON_RAW) {
        id = 'br_salon';
        clientId = 'cl_priya';
        clientName = 'Priya';
        business = 'salon';
        channel = 'whatsapp';
      } else if (trimmed === GYM_RAW || trimmed === maskResult.masked) {
        id = 'br_gym';
        clientId = 'cl_rohan';
        clientName = 'Rohan';
        business = 'gym';
        channel = 'gmail';
      } else if (trimmed === BAKERY_RAW) {
        id = 'br_bakery';
        clientId = 'cl_neha';
        clientName = 'Neha';
        business = 'bakery';
        channel = 'gmail';
      }

      const brief = createBriefFromAnalysis({
        id,
        clientId,
        clientName,
        business,
        channel,
        rawText: pasteText,
        maskedText: maskResult.masked,
        analysis: res,
      });

      dispatch({ type: 'SAVE_NEW_BRIEF', brief });
      showToast('Analysed message');
      navigate(`/review/${id}`);
    } catch (err) {
      const apiErr = err as ApiError;
      if (apiErr?.error) {
        setError(apiErr.error);
      } else {
        setError({ code: 'UNSUPPORTED_SAMPLE', message: 'This demo can analyse only the sample messages.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const openBriefs = Object.values(state.briefs);

  return (
    <div className="stack-6">
      <header className="stack-2">
        <h1>{STRINGS.home.title}</h1>
        <p className="muted">{STRINGS.home.subtitle}</p>
      </header>

      <div className="row">
        <Button variant="primary" onClick={handleTrySalon}>
          {STRINGS.home.trySalon}
        </Button>
        <Button onClick={() => navigate('/inbox')}>{STRINGS.home.pickInbox}</Button>
        <Button onClick={() => setPasteOpen((v) => !v)}>{STRINGS.home.pasteBtn}</Button>
      </div>

      {pasteOpen && (
        <Card className="stack-4">
          <div className="stack-2">
            <Textarea
              id="home-paste-textarea"
              label="Client message"
              value={pasteText}
              onChange={(e) => {
                setPasteText(e.target.value);
                setError(null);
              }}
              placeholder="Paste a client message here..."
            />
            <div className="row-between muted" style={{ fontSize: 13 }}>
              <span>{pasteText.length} / 6000 characters</span>
              <span>Privacy Shield: {maskResult.summary}</span>
            </div>
          </div>

          {error && (
            <Banner
              tone="warning"
              action={
                error.code === 'UNSUPPORTED_SAMPLE' ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      setPasteText(SALON_RAW);
                      setError(null);
                    }}
                  >
                    Use the salon sample
                  </Button>
                ) : undefined
              }
            >
              <strong>{error.code}:</strong> {error.message}
            </Banner>
          )}

          <div className="row">
            <Button onClick={handleAnalyse} disabled={loading}>
              {loading ? 'Analysing…' : STRINGS.home.analyseBtn}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                setPasteText(SALON_RAW);
                setError(null);
              }}
            >
              Fill salon sample
            </Button>
          </div>
        </Card>
      )}

      <div className="grid-3">
        <Card compact className="row">
          <span className="number-square">1</span>
          <div>
            <strong>Pick a message</strong>
            <p className="muted" style={{ fontSize: 14 }}>
              From WhatsApp, Gmail, or paste text.
            </p>
          </div>
        </Card>
        <Card compact className="row">
          <span className="number-square">2</span>
          <div>
            <strong>Check what is missing</strong>
            <p className="muted" style={{ fontSize: 14 }}>
              See confirmed, unclear, and missing items.
            </p>
          </div>
        </Card>
        <Card compact className="row">
          <span className="number-square">3</span>
          <div>
            <strong>Ask and update</strong>
            <p className="muted" style={{ fontSize: 14 }}>
              Send approved questions and review changes.
            </p>
          </div>
        </Card>
      </div>

      <section className="stack-3">
        <h2>Open briefs</h2>
        {openBriefs.length === 0 ? (
          <EmptyState
            title="No open briefs"
            body="Try the salon example or pick a message from the inbox."
            action={
              <Button variant="primary" onClick={handleTrySalon}>
                {STRINGS.home.trySalon}
              </Button>
            }
          />
        ) : (
          <div className="stack-3">
            {openBriefs.map((brief) => (
              <Card key={brief.id} compact className="row-between">
                <div className="stack-1">
                  <div className="row">
                    <strong>
                      {brief.clientName} ({brief.business})
                    </strong>
                    <Badge tone="neutral">
                      {brief.channel === 'whatsapp' ? <ChatIcon size={13} /> : <MailIcon size={13} />}
                      <span>{brief.channel === 'whatsapp' ? 'WhatsApp' : 'Gmail'}</span>
                    </Badge>
                    <Badge tone={brief.analysis.readiness.ready_to_quote ? 'confirmed' : 'unclear'}>
                      {brief.statusLabel}
                    </Badge>
                  </div>
                  <p className="muted" style={{ fontSize: 14 }}>
                    {brief.analysis.readiness.counts.confirmed} Confirmed,{' '}
                    {brief.analysis.readiness.counts.unclear} Unclear,{' '}
                    {brief.analysis.readiness.counts.missing} Missing
                  </p>
                </div>
                <Button onClick={() => navigate(`/review/${brief.id}`)}>Open</Button>
              </Card>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
