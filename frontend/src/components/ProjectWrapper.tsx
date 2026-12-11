import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { getTimeline } from '../api/client';
import type { ClientRecord } from '../data/johnDoeData';
import { useApp } from '../store/appStore';
import type { TimelineEvent, Workspace } from '../types/api';
import { ClockIcon, MissingIcon } from './Icons';
import { AccountShell, TopBar } from './Layout';
import { Drawer, EmptyState, Stepper } from './ui';

export interface ResolvedProject {
  isVisitor: boolean;
  client: ClientRecord | null;
  ws: Workspace | null;
}

export function useResolvedProject(): ResolvedProject {
  const { id } = useParams<{ id: string }>();
  const { currentUser, visitorWorkspace, workspace } = useApp();

  if (!currentUser || id === 'visitor') {
    return { isVisitor: !currentUser, client: null, ws: visitorWorkspace };
  }
  const client = workspace.clients.find((c) => c.id === id) || null;
  return { isVisitor: false, client, ws: client?.workspace || null };
}

export const ProjectWrapper: React.FC<{
  step: number;
  title: string;
  headerActions?: React.ReactNode;
  children: (ctx: { isVisitor: boolean; client: ClientRecord | null; ws: Workspace }) => React.ReactNode;
}> = ({ step, title, headerActions, children }) => {
  const { id } = useParams<{ id: string }>();
  const { currentUser } = useApp();
  const { isVisitor, client, ws } = useResolvedProject();
  const navigate = useNavigate();

  const [historyOpen, setHistoryOpen] = useState(false);
  const [events, setEvents] = useState<TimelineEvent[]>([]);

  useEffect(() => {
    if (!historyOpen || !ws || !client?.backendProjectId) return;
    getTimeline(client.backendProjectId)
      .then(setEvents)
      .catch(() => {});
  }, [historyOpen, ws, client?.backendProjectId]);

  const stepPaths = ['review', 'ask', 'replies', 'scope', 'brief'];

  const handleStep = (idx: number) => {
    const pid = id || client?.id || 'visitor';
    navigate(`/project/${pid}/${stepPaths[idx]}`);
  };

  if (!currentUser && !ws) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
        <TopBar />
        <main className="content">
          <EmptyState
            icon={<MissingIcon size={22} />}
            text="No project open. Analyse a message to start one."
            actionLabel="Analyse a message"
            onAction={() => navigate('/')}
          />
        </main>
      </div>
    );
  }

  if (currentUser && !ws) {
    return (
      <AccountShell title="Project">
        <EmptyState
          icon={<MissingIcon size={22} />}
          text="No project open. Analyse a message to start one."
          actionLabel="Analyse a message"
          onAction={() => navigate('/')}
        />
      </AccountShell>
    );
  }

  const content = (
    <>
      {!isVisitor && <Stepper current={step} onStep={handleStep} />}
      {children({ isVisitor, client, ws: ws! })}

      <Drawer open={historyOpen} title="Project history" onClose={() => setHistoryOpen(false)}>
        {events.length > 0 ? (
          events.map((ev) => (
            <div key={ev.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
              <div className="t-meta">{new Date(ev.created_at).toLocaleString()}</div>
              <div className="t-body">{ev.summary}</div>
            </div>
          ))
        ) : client?.messages.length ? (
          client.messages.map((m) => (
            <div key={m.id} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
              <div className="t-meta">{m.time}</div>
              <div className="t-body">
                {m.sender === 'you' ? 'Message sent: ' : 'Message received: '}
                {m.text.slice(0, 90)}
              </div>
            </div>
          ))
        ) : (
          <p className="t-secondary">Message received and analysed.</p>
        )}
      </Drawer>
    </>
  );

  if (isVisitor) {
    return (
      <div style={{ minHeight: '100vh', background: 'var(--bg)' }}>
        <TopBar />
        <main className="content">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 20 }}>
            <h1 className="t-page-title">{title}</h1>
            <div style={{ display: 'flex', gap: 10 }}>{headerActions}</div>
          </div>
          {content}
        </main>
      </div>
    );
  }

  return (
    <AccountShell
      title={title}
      headerActions={
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {headerActions}
          <button
            type="button"
            className="btn btn--outline btn--sm"
            aria-label="Open project history"
            onClick={() => setHistoryOpen(true)}
          >
            <ClockIcon size={16} />
          </button>
        </div>
      }
    >
      {content}
    </AccountShell>
  );
};
