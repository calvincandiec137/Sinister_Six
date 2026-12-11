import React, { useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { MissingIcon, WarnIcon } from '../components/Icons';
import { AccountShell } from '../components/Layout';
import { MessageComposer } from '../components/MessageComposer';
import { EmptyState, ReadinessBar, SectionHeader, StatusBadge } from '../components/ui';
import { useApp } from '../store/appStore';

function getGreeting(name: string): string {
  const hour = new Date().getHours();
  const first = name.split(/\s+/)[0] || 'there';
  if (hour < 12) return `Good morning, ${first}`;
  if (hour < 17) return `Good afternoon, ${first}`;
  return `Good evening, ${first}`;
}

export const HomePage: React.FC = () => {
  const { currentUser, workspace, setActiveClientId } = useApp();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const attention = workspace.clients.filter(
    (c) => c.statusKind === 'new' || c.statusKind === 'waiting' || c.nextAction === 'Send questions'
  ).slice(0, 5);

  const recentBriefs = workspace.clients
    .filter((c) => c.readinessConfirmed !== null)
    .slice(0, 3);

  return (
    <AccountShell title="Home">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
        <div style={{ maxWidth: 760, margin: '0 auto', width: '100%' }}>
          <h2 className="t-page-title" style={{ marginBottom: 16 }}>
            {getGreeting(currentUser?.name || 'John')}
          </h2>
          <MessageComposer
            compactChips
            inputRef={inputRef}
            placeholder="Paste a client message..."
          />
        </div>

        <div className="grid-2">
          <div className="card">
            <SectionHeader label="Needs your attention" />
            {attention.length === 0 ? (
              <p className="t-secondary">Nothing needs your attention. Analyse a message to begin.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                {attention.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setActiveClientId(c.id);
                      if (c.statusKind === 'new') navigate(`/inbox?client=${c.id}`);
                      else if (c.statusKind === 'waiting') navigate(`/project/${c.id}/replies`);
                      else navigate(`/project/${c.id}/ask`);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '12px 8px',
                      minHeight: 44,
                      background: 'transparent',
                      border: 'none',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      {c.statusKind === 'waiting' ? (
                        <WarnIcon size={16} color="var(--warn)" />
                      ) : (
                        <MissingIcon size={16} color="var(--navy-dark)" />
                      )}
                      <span>
                        <strong>{c.name}</strong> —{' '}
                        {c.statusKind === 'new'
                          ? 'new message'
                          : c.statusKind === 'waiting'
                            ? 'waiting for reply'
                            : 'send questions'}
                      </span>
                    </span>
                    <span className="t-meta">→</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="card">
            <SectionHeader label="Recent briefs" />
            {recentBriefs.length === 0 ? (
              <EmptyState
                icon={<MissingIcon size={22} />}
                text="No briefs yet."
                actionLabel="Analyse a message"
                onAction={() => inputRef.current?.focus()}
              />
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {recentBriefs.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setActiveClientId(c.id);
                      navigate(`/project/${c.id}/review`);
                    }}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '100px 1fr auto',
                      alignItems: 'center',
                      gap: 12,
                      padding: '10px 8px',
                      minHeight: 44,
                      background: 'transparent',
                      border: 'none',
                      borderBottom: '1px solid var(--border)',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    <span style={{ fontWeight: 700 }}>{c.name}</span>
                    <ReadinessBar confirmed={c.readinessConfirmed ?? 0} total={12} />
                    <StatusBadge kind={c.statusKind === 'ready' ? 'ready' : 'waiting'} label={c.statusKind === 'ready' ? 'Ready' : 'Open'} />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </AccountShell>
  );
};
