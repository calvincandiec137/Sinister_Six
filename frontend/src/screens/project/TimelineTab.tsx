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
  return (
    <section className="reading stack-4" aria-labelledby="history-h">
      <div className="stack-1">
        <h2 id="history-h">History · change log</h2>
        <p className="subtle">
          Every AI suggestion and every human decision, recorded separately and in order. This is an audit log of changes,
          not a set of brief snapshots. Current brief: v{ws.project.brief_version}.
        </p>
      </div>
      <ol className="timeline">
        {events.map((e) => (
          <li key={e.id} className={`stack-1 actor-${e.actor}`}>
            <div className="row-tight">
              <Badge tone={ACTOR[e.actor].tone}>{ACTOR[e.actor].label}</Badge>
              <span className="subtle">{formatTime(e.created_at)} · {e.type.replace(/_/g, ' ')}</span>
            </div>
            <span style={{ fontSize: 14 }}>{e.summary}</span>
          </li>
        ))}
      </ol>
    </section>
  );
};
