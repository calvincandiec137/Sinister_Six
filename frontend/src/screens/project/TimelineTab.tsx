import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { TimelineEvent } from '../../types/api';
import { formatTime } from '../../lib/text';
import { Badge } from '../../components/Badge';
import { ErrorBanner } from '../../components/ErrorBanner';
import { LoadingBlock } from '../../components/Layout';
import { useProject } from './context';

const ACTOR: Record<TimelineEvent['actor'], { label: string; tone: 'violet' | 'confirmed' | 'neutral' }> = {
  ai: { label: 'AI', tone: 'violet' }, user: { label: 'You', tone: 'confirmed' }, system: { label: 'System', tone: 'neutral' },
};

export const TimelineTab: React.FC = () => {
  const { ws } = useProject();
  const [events, setEvents] = useState<TimelineEvent[] | null>(null);
  const [err, setErr] = useState<Error | null>(null);

  useEffect(() => {
    api.timeline(ws.project.id).then((e) => { setEvents(e); setErr(null); }).catch(setErr);
  }, [ws]);

  if (err) return <ErrorBanner error={err} />;
  if (!events) return <LoadingBlock label="Loading timeline" />;
  const aiCount = events.filter((e) => e.actor === 'ai').length;
  const userCount = events.filter((e) => e.actor === 'user').length;
  const sysCount = events.filter((e) => e.actor === 'system').length;

  return (
    <div className="timeline-layout">
      <section className="br-card stack-4" aria-labelledby="history-h">
        <div className="stack-1">
          <h2 id="history-h">History · change log</h2>
          <p className="subtle">
            Every AI suggestion and every human decision, recorded separately and in order. Current brief: v{ws.project.brief_version}.
          </p>
        </div>
        <ol className="timeline">
          {events.map((e) => (
            <li key={e.id} className={`stack-1 actor-${e.actor}`}>
              <div className="row-tight">
                <Badge tone={ACTOR[e.actor].tone}>{ACTOR[e.actor].label}</Badge>
                <span className="subtle">{formatTime(e.created_at)} · {e.type.replace(/_/g, ' ')}</span>
              </div>
              <span style={{ fontSize: 13.5 }}>{e.summary}</span>
            </li>
          ))}
        </ol>
      </section>

      <aside className="stack-4" aria-label="Audit summary">
        <div className="inspector-card">
          <span className="section-label">Audit summary</span>
          <div className="inspector-metrics">
            <div className="inspector-metric">
              <span className="m-label">Total events</span>
              <span className="m-val">{events.length}</span>
            </div>
            <div className="inspector-metric">
              <span className="m-label">Brief version</span>
              <span className="m-val">v{ws.project.brief_version}</span>
            </div>
            <div className="inspector-metric">
              <span className="m-label">Human actions</span>
              <span className="m-val">{userCount}</span>
            </div>
            <div className="inspector-metric">
              <span className="m-label">AI / System</span>
              <span className="m-val">{aiCount + sysCount}</span>
            </div>
          </div>
          <span className="subtle">This audit trail logs every change separately so AI suggestions never overwrite human edits silently.</span>
        </div>
      </aside>
    </div>
  );
};
