import React from 'react';
import { CheckIcon, SquareIcon, TriangleIcon } from './Icons';

export type DecisionStatus = 'confirmed' | 'unclear' | 'missing';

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
  return (
    <span className="br-badge br-badge-missing">
      <SquareIcon />
      <span>Missing</span>
    </span>
  );
};

export const Badge: React.FC<{
  tone?: 'neutral' | 'violet' | 'confirmed' | 'unclear' | 'missing';
  children: React.ReactNode;
}> = ({ tone = 'neutral', children }) => (
  <span className={`br-badge br-badge-${tone}`}>{children}</span>
);
