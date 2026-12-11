import React, { useEffect } from 'react';
import { CheckIcon, ChevronIcon, CrossIcon, MissingIcon, WarnIcon } from './Icons';

export const SectionHeader: React.FC<{ label: string }> = ({ label }) => (
  <div className="section-head">
    <div className="section-head__label">{label}</div>
    <div className="section-head__bar" />
  </div>
);

export type BadgeKind =
  | 'confirmed'
  | 'unclear'
  | 'missing'
  | 'blocked'
  | 'ready'
  | 'waiting'
  | 'new'
  | 'connected'
  | 'disconnected';

const BADGE_LABELS: Record<BadgeKind, string> = {
  confirmed: 'Confirmed',
  unclear: 'Unclear',
  missing: 'Missing',
  blocked: 'Blocked',
  ready: 'Ready',
  waiting: 'Waiting',
  new: 'New',
  connected: 'Connected',
  disconnected: 'Not connected',
};

export const StatusBadge: React.FC<{ kind: BadgeKind; label?: string }> = ({ kind, label }) => {
  const text = label || BADGE_LABELS[kind];
  const cls =
    kind === 'connected'
      ? 'badge--confirmed'
      : kind === 'disconnected'
        ? 'badge--new'
        : `badge--${kind}`;

  const renderIcon = () => {
    if (kind === 'confirmed' || kind === 'ready' || kind === 'connected') return <CheckIcon size={14} />;
    if (kind === 'unclear' || kind === 'waiting') return <WarnIcon size={14} />;
    if (kind === 'blocked') return <CrossIcon size={14} />;
    return <MissingIcon size={14} />;
  };

  return (
    <span className={`badge ${cls}`}>
      {renderIcon()}
      <span>{text}</span>
    </span>
  );
};

export const KpiCard: React.FC<{
  label: string;
  value: string | number;
  note?: string;
  topColor?: 'teal' | 'ok' | 'warn' | 'bad' | 'info' | 'navy';
  icon?: React.ReactNode;
}> = ({ label, value, note, topColor = 'teal', icon }) => (
  <div className={`card card--top-${topColor}`} style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
    {icon && (
      <div
        style={{
          width: 44,
          height: 44,
          background: 'var(--subtle)',
          border: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          color: 'var(--navy-dark)',
        }}
      >
        {icon}
      </div>
    )}
    <div style={{ minWidth: 0 }}>
      <div className="t-micro">{label}</div>
      <div className="t-kpi" style={{ marginTop: 4 }}>{value}</div>
      {note && <div className="t-meta" style={{ marginTop: 4 }}>{note}</div>}
    </div>
  </div>
);

export const ReadinessBar: React.FC<{ confirmed: number; total: number; showText?: boolean }> = ({
  confirmed,
  total,
  showText = true,
}) => {
  const pct = total > 0 ? Math.min(100, Math.round((confirmed / total) * 100)) : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div
        style={{
          flex: 1,
          minWidth: 64,
          height: 8,
          background: 'var(--subtle)',
          border: '1px solid var(--border)',
        }}
        role="progressbar"
        aria-valuenow={confirmed}
        aria-valuemin={0}
        aria-valuemax={total}
      >
        <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent)' }} />
      </div>
      {showText && <span className="t-meta" style={{ fontWeight: 700, color: 'var(--text)' }}>{confirmed}/{total}</span>}
    </div>
  );
};

export const Toggle: React.FC<{
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}> = ({ checked, onChange, label }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    onClick={() => onChange(!checked)}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: checked ? 'flex-end' : 'flex-start',
      width: 68,
      height: 32,
      minHeight: 44,
      padding: '0 4px',
      background: 'transparent',
      border: 'none',
      cursor: 'pointer',
    }}
  >
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: 64,
        height: 28,
        padding: '2px 6px',
        background: checked ? 'var(--accent-strong)' : 'var(--subtle)',
        border: `1px solid ${checked ? 'var(--accent-strong)' : 'var(--border)'}`,
        color: checked ? '#FFFFFF' : 'var(--text-2)',
        fontSize: 13,
        fontWeight: 700,
      }}
    >
      {checked ? (
        <>
          <span>On</span>
          <span style={{ width: 14, height: 18, background: '#FFFFFF' }} />
        </>
      ) : (
        <>
          <span style={{ width: 14, height: 18, background: 'var(--text-3)' }} />
          <span>Off</span>
        </>
      )}
    </span>
  </button>
);

export const Loader: React.FC<{ steps: string[]; stepIndex: number }> = ({ steps, stepIndex }) => {
  const pct = Math.min(100, Math.round(((stepIndex + 1) / Math.max(1, steps.length)) * 100));
  return (
    <div className="card" style={{ padding: 28 }}>
      <div style={{ height: 4, background: 'var(--subtle)', marginBottom: 16 }}>
        <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent)', transition: 'width 200ms ease' }} />
      </div>
      <div className="t-card-title" style={{ marginBottom: 12 }}>
        {steps[stepIndex] || steps[0]}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ height: 16, width: '85%', background: 'var(--subtle)' }} />
        <div style={{ height: 16, width: '65%', background: 'var(--subtle)' }} />
      </div>
    </div>
  );
};

export const EmptyState: React.FC<{
  icon: React.ReactNode;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ icon, text, actionLabel, onAction }) => (
  <div
    className="card"
    style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      textAlign: 'center',
      padding: '36px 24px',
      gap: 14,
    }}
  >
    <div
      style={{
        width: 48,
        height: 48,
        background: 'var(--subtle)',
        border: '1px solid var(--border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {icon}
    </div>
    <p className="t-secondary">{text}</p>
    {actionLabel && onAction && (
      <button type="button" className="btn btn--main" onClick={onAction}>
        {actionLabel}
      </button>
    )}
  </div>
);

export const Modal: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, onClose, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="scrim" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 className="t-card-title">{title}</h2>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="Close" onClick={onClose}>
            <CrossIcon size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const Drawer: React.FC<{
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}> = ({ open, title, onClose, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="drawer-scrim" role="dialog" aria-modal="true" aria-label={title} onClick={onClose}>
      <div className="drawer" onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid var(--border)', paddingBottom: 12 }}>
          <h2 className="t-card-title">{title}</h2>
          <button type="button" className="btn btn--ghost btn--sm" aria-label="Close" onClick={onClose}>
            <CrossIcon size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
};

export const Stepper: React.FC<{
  current: number;
  onStep: (stepIndex: number) => void;
}> = ({ current, onStep }) => {
  const steps = ['Review', 'Ask', 'Replies', 'Scope', 'Brief'];
  const pct = Math.round(((current + 1) / steps.length) * 100);
  return (
    <div style={{ marginBottom: 20 }}>
      <div className="stepper-desktop" style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
        {steps.map((label, idx) => {
          const done = idx < current;
          const active = idx === current;
          return (
            <React.Fragment key={label}>
              <button
                type="button"
                onClick={() => onStep(idx)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  minHeight: 44,
                  padding: '0 12px',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    width: 26,
                    height: 26,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 13,
                    fontWeight: 700,
                    background: done ? 'var(--accent-strong)' : active ? 'var(--navy-dark)' : 'var(--surface)',
                    color: done || active ? '#FFFFFF' : 'var(--text-3)',
                    border: `1px solid ${done ? 'var(--accent-strong)' : active ? 'var(--navy-dark)' : 'var(--border)'}`,
                  }}
                >
                  {done ? <CheckIcon size={14} color="#FFFFFF" /> : idx + 1}
                </span>
                <span style={{ fontSize: 15, fontWeight: active ? 700 : 400, color: active ? 'var(--text)' : 'var(--text-2)' }}>
                  {label}
                </span>
              </button>
              {idx < steps.length - 1 && (
                <div style={{ flex: 1, height: 1, background: done ? 'var(--accent)' : 'var(--border)', minWidth: 16 }} />
              )}
            </React.Fragment>
          );
        })}
      </div>
      <div className="stepper-mobile" style={{ display: 'none' }}>
        <div className="t-meta" style={{ marginBottom: 6, fontWeight: 700, color: 'var(--text)' }}>
          Step {current + 1} of 5 - {steps[current]}
        </div>
        <div style={{ height: 4, background: 'var(--subtle)' }}>
          <div style={{ width: `${pct}%`, height: '100%', background: 'var(--accent)' }} />
        </div>
      </div>
      <style>{`
        @media (max-width: 767px) {
          .stepper-desktop { display: none !important; }
          .stepper-mobile { display: block !important; }
        }
      `}</style>
    </div>
  );
};

export const ChecklistRow: React.FC<{
  label: string;
  status: 'confirmed' | 'unclear' | 'missing' | 'not_applicable';
  quote: string | null;
  reason: string;
  suggestedQuestion: string | null;
  open: boolean;
  onToggle: () => void;
  onConfirm?: () => void;
  onAddQuestion?: () => void;
}> = ({ label, status, quote, reason, suggestedQuestion, open, onToggle, onConfirm, onAddQuestion }) => {
  const icon =
    status === 'confirmed' ? (
      <CheckIcon size={16} color="var(--ok)" />
    ) : status === 'unclear' ? (
      <WarnIcon size={16} color="var(--warn)" />
    ) : (
      <MissingIcon size={16} color="var(--bad)" />
    );

  const badgeKind: BadgeKind =
    status === 'confirmed' ? 'confirmed' : status === 'unclear' ? 'unclear' : 'missing';

  return (
    <div style={{ borderBottom: '1px solid var(--border)' }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        style={{
          width: '100%',
          minHeight: 48,
          padding: '10px 12px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          background: open ? 'var(--subtle)' : 'var(--surface)',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span style={{ flexShrink: 0, display: 'inline-flex' }}>{icon}</span>
        <span style={{ fontWeight: 700, minWidth: 130 }}>{label}</span>
        <span className={quote ? 't-quote' : 't-meta'} style={{ flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {quote ? `"${quote}"` : 'Not stated'}
        </span>
        <ChevronIcon size={16} open={open} />
      </button>
      {open && (
        <div style={{ padding: '12px 16px 16px 38px', background: 'var(--subtle)', borderTop: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div><StatusBadge kind={badgeKind} /></div>
          <div className="t-secondary"><strong>Why:</strong> {reason}</div>
          {quote && <div className="t-quote">"{quote}"</div>}
          {suggestedQuestion && (
            <div className="t-secondary"><strong>Ask:</strong> {suggestedQuestion}</div>
          )}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 4 }}>
            {status !== 'confirmed' && onConfirm && (
              <button type="button" className="btn btn--outline btn--sm" onClick={onConfirm}>
                Mark confirmed
              </button>
            )}
            {status !== 'confirmed' && onAddQuestion && (
              <button type="button" className="btn btn--outline btn--sm" onClick={onAddQuestion}>
                Add to questions
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
