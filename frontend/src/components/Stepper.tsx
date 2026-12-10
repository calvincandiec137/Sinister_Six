import React from 'react';

export const Stepper: React.FC<{
  steps: string[];
  currentIndex: number;
  nextText?: string;
}> = ({ steps, currentIndex, nextText }) => (
  <div className="stack-2">
    <div className="br-stepper" role="list" aria-label="Brief progress">
      {steps.map((label, idx) => {
        const stateClass =
          idx < currentIndex ? 'br-step-done' : idx === currentIndex ? 'br-step-current' : '';
        return (
          <div
            key={label}
            role="listitem"
            aria-current={idx === currentIndex ? 'step' : undefined}
            className={`br-step ${stateClass}`}
          >
            <span>{idx + 1}.</span>
            <span>{label}</span>
          </div>
        );
      })}
    </div>
    {nextText && (
      <p className="muted" style={{ fontSize: 14 }}>
        <strong>Next:</strong> {nextText}
      </p>
    )}
  </div>
);
