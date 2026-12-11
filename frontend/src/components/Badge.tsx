import React from 'react';

export type DecisionStatus = 'confirmed' | 'unclear' | 'missing' | 'not_applicable';

const STATUS_WORD: Record<DecisionStatus, string> = {
  confirmed: 'Confirmed', unclear: 'Unclear', missing: 'Missing', not_applicable: 'Not applicable',
};

/** Shape for a status: filled circle, triangle, hollow square (or a dash for N/A). */
export const StatusShape: React.FC<{ status: DecisionStatus }> = ({ status }) =>
  status === 'not_applicable' ? <span aria-hidden="true">—</span> : <span className={`pill-shape ps-${status}`} aria-hidden="true" />;

export const StatusBadge: React.FC<{ status: DecisionStatus }> = ({ status }) => (
  <span className={`br-badge br-badge-${status === 'not_applicable' ? 'neutral' : status}`}>
    <StatusShape status={status} />
    <span>{STATUS_WORD[status]}</span>
  </span>
);

export const SeverityBadge: React.FC<{ severity: 'high' | 'medium' | 'low' }> = ({ severity }) => (
  <span className={`br-badge br-badge-${severity === 'high' ? 'missing' : severity === 'medium' ? 'unclear' : 'neutral'}`}>
    {severity === 'high' ? 'High' : severity === 'medium' ? 'Medium' : 'Low'} severity
  </span>
);

export const Badge: React.FC<{
  tone?: 'neutral' | 'violet' | 'confirmed' | 'unclear' | 'missing';
  children: React.ReactNode;
}> = ({ tone = 'neutral', children }) => (
  <span className={`br-badge br-badge-${tone}`}>{children}</span>
);
