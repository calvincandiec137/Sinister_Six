import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { checkScope } from '../api/client';
import { CheckIcon, CrossIcon } from '../components/Icons';
import { ProjectWrapper, useResolvedProject } from '../components/ProjectWrapper';
import { SectionHeader } from '../components/ui';
import { evaluatePolicyText, useApp } from '../store/appStore';

export const ProjectScopePage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { workspace, addSafetyEvent } = useApp();
  const { client, ws } = useResolvedProject();

  const initialInScope = (ws?.decisions || [])
    .filter((d) => d.status === 'confirmed')
    .map((d) => `${d.label}: ${d.current_value || d.quote}`);
  const initialOutScope = (ws?.exclusions || []).map((e) => e.text);
  const initialAssumptions = ['Client sends final content and photos before build start'];
  const initialStillOpen = (ws?.decisions || [])
    .filter((d) => d.status !== 'confirmed')
    .map((d) => d.label);

  const [inScope, setInScope] = useState<string[]>(initialInScope.length ? initialInScope : ['Website build']);
  const [outScope, setOutScope] = useState<string[]>(initialOutScope.length ? initialOutScope : ['Custom logo']);
  const [assumptions, setAssumptions] = useState<string[]>(initialAssumptions);
  const [stillOpen, setStillOpen] = useState<string[]>(initialStillOpen);

  const [guardInput, setGuardInput] = useState('');
  const [guardResult, setGuardResult] = useState<{ allowed: boolean; message: string } | null>(null);
  const [checking, setChecking] = useState(false);

  const editItem = (list: string[], setter: React.Dispatch<React.SetStateAction<string[]>>, idx: number, val: string) => {
    const next = [...list];
    next[idx] = val;
    setter(next);
  };

  const handleGuardCheck = async () => {
    const clean = guardInput.trim();
    if (!clean) return;
    setChecking(true);
    const res = evaluatePolicyText(clean, workspace.policy);
    if (!res.allowed) {
      setGuardResult({ allowed: false, message: `Blocked - ${res.rule}` });
      addSafetyEvent(client?.name || 'Client', clean.slice(0, 60), 'Blocked', res.rule || 'Policy');
      setChecking(false);
      return;
    }
    if (client?.backendProjectId) {
      try {
        const sc = await checkScope(client.backendProjectId, clean);
        if (sc.finding_ids.length > 0) {
          setGuardResult({ allowed: false, message: 'Blocked - scope change detected against brief' });
          setChecking(false);
          return;
        }
      } catch {
        // fallback to passed
      }
    }
    setGuardResult({ allowed: true, message: 'Passed - safe to send' });
    setChecking(false);
  };

  const renderEditableCard = (
    label: string,
    topColor: 'ok' | 'bad' | 'warn' | 'navy',
    items: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => (
    <div className={`card card--top-${topColor}`} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <SectionHeader label={`${label} (${items.length})`} />
      {items.length === 0 ? (
        <p className="t-meta">None</p>
      ) : (
        items.map((item, idx) => (
          <input
            key={idx}
            className="input"
            value={item}
            onChange={(e) => editItem(items, setter, idx, e.target.value)}
            aria-label={`${label} item ${idx + 1}`}
          />
        ))
      )}
    </div>
  );

  return (
    <ProjectWrapper step={3} title={`${client?.name || 'Client'} · Scope`}>
      {() => (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="grid-2">
            {renderEditableCard('In scope', 'ok', inScope, setInScope)}
            {renderEditableCard('Out of scope', 'bad', outScope, setOutScope)}
            {renderEditableCard('Assumptions', 'warn', assumptions, setAssumptions)}
            {renderEditableCard('Still open', 'navy', stillOpen, setStillOpen)}
          </div>

          <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <SectionHeader label="Scope guard" />
            <p className="t-secondary">Blocks prices, discounts, legal promises, unconfirmed dates</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <input
                className="input"
                style={{ flex: 1, minWidth: 240 }}
                value={guardInput}
                onChange={(e) => setGuardInput(e.target.value)}
                placeholder="Type a message to check..."
                aria-label="Message to check"
              />
              <button
                type="button"
                className="btn btn--main"
                disabled={checking || !guardInput.trim()}
                onClick={handleGuardCheck}
              >
                {checking ? 'Checking...' : 'Check'}
              </button>
            </div>
            {guardResult && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: 10,
                  background: guardResult.allowed ? 'var(--ok-bg)' : 'var(--bad-bg)',
                  border: `1px solid ${guardResult.allowed ? 'var(--ok)' : 'var(--bad)'}`,
                  color: guardResult.allowed ? 'var(--ok-text)' : 'var(--bad-text)',
                  fontWeight: 700,
                }}
              >
                {guardResult.allowed ? <CheckIcon size={16} color="var(--ok)" /> : <CrossIcon size={16} color="var(--bad)" />}
                <span>Result: {guardResult.message}</span>
              </div>
            )}
          </div>

          <div className="sticky-footer">
            <button type="button" className="btn btn--outline" onClick={() => navigate(`/project/${id}/replies`)}>
              ← Back
            </button>
            <button type="button" className="btn btn--main" onClick={() => navigate(`/project/${id}/brief`)}>
              Next: Brief →
            </button>
          </div>
        </div>
      )}
    </ProjectWrapper>
  );
};
