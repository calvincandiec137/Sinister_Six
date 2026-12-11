import React from 'react';

/* Presentation-only building blocks shared by screens. No data fetching here. */

export const PageHeader: React.FC<{
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  breadcrumb?: React.ReactNode;
}> = ({ eyebrow, title, subtitle, actions, breadcrumb }) => (
  <header className="page-header fade-in">
    <div className="page-title">
      {breadcrumb && <nav className="breadcrumb" aria-label="Breadcrumb">{breadcrumb}</nav>}
      {eyebrow && <span className="eyebrow">{eyebrow}</span>}
      <h1>{title}</h1>
      {subtitle && <p className="muted">{subtitle}</p>}
    </div>
    {actions && <div className="row">{actions}</div>}
  </header>
);

export const StatCard: React.FC<{
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  tone?: 'violet' | 'yellow' | 'red';
}> = ({ label, value, hint, tone }) => (
  <div className={`stat-card ${tone ? `tone-${tone}` : ''}`}>
    <span className="stat-label">{label}</span>
    <span className="stat-value">{value}</span>
    {hint && <span className="stat-hint">{hint}</span>}
  </div>
);

export const Skeleton: React.FC<{ height?: number; width?: number | string; style?: React.CSSProperties }> = ({ height = 14, width = '100%', style }) => (
  <span className="skeleton" style={{ height, width, ...style }} aria-hidden="true" />
);

export const SkeletonCard: React.FC<{ lines?: number }> = ({ lines = 3 }) => (
  <div className="br-card stack-3" aria-hidden="true">
    <Skeleton height={18} width="40%" />
    {Array.from({ length: lines }, (_, i) => <Skeleton key={i} width={`${90 - i * 12}%`} />)}
  </div>
);

export const LoadingBlock: React.FC<{ label: string; cards?: number }> = ({ label, cards = 2 }) => (
  <div className="stack-4" role="status" aria-live="polite">
    <span className="sr-only">{label}</span>
    {Array.from({ length: cards }, (_, i) => <SkeletonCard key={i} />)}
  </div>
);

export const ReadinessMeter: React.FC<{ counts: { confirmed: number; unclear: number; missing: number } }> = ({ counts }) => {
  const total = Math.max(1, counts.confirmed + counts.unclear + counts.missing);
  return (
    <div className="meter" role="img"
      aria-label={`${counts.confirmed} confirmed, ${counts.unclear} unclear, ${counts.missing} missing`}>
      {counts.confirmed > 0 && <span className="m-confirmed" style={{ width: `${(counts.confirmed / total) * 100}%` }} />}
      {counts.unclear > 0 && <span className="m-unclear" style={{ width: `${(counts.unclear / total) * 100}%` }} />}
      {counts.missing > 0 && <span className="m-missing" style={{ width: `${(counts.missing / total) * 100}%` }} />}
    </div>
  );
};
