import React from 'react';
import { CheckIcon, SquareIcon, TriangleIcon } from './Icons';

export type DecisionStatus = 'confirmed' | 'unclear' | 'missing' | 'not_applicable';

export const StatusBadge: React.FC<{ status: DecisionStatus }> = ({ status }) => {
  if (status === 'confirmed') {
    return (
      <span className="br-badge br-badge-confirmed">
        <CheckIcon />
        <span>Confirmed</span>
      </span>
    );
  }
  if (status === 'unclear') {
    return (
      <span className="br-badge br-badge-unclear">
        <TriangleIcon />
        <span>Unclear</span>
      </span>
    );
  }
  if (status === 'not_applicable') {
    return (
      <span className="br-badge br-badge-neutral">
        <span aria-hidden="true">—</span>
        <span>Not applicable</span>
      </span>
    );
  }
  return (
    <span className="br-badge br-badge-missing">
      <SquareIcon />
      <span>Missing</span>
    </span>
  );
};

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
