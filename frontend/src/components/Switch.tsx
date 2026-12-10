import React from 'react';

export interface SwitchProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  disabledReason?: string;
}

export const Switch: React.FC<SwitchProps> = ({
  id,
  label,
  checked,
  onChange,
  disabled = false,
  disabledReason,
}) => (
  <div className="row">
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      className="br-switch"
      onClick={() => onChange(!checked)}
    >
      <span className="br-switch-box">{checked ? 'On' : 'Off'}</span>
      <span>{label}</span>
    </button>
    {disabled && disabledReason && (
      <span className="muted" style={{ fontSize: 13 }}>
        {disabledReason}
      </span>
    )}
  </div>
);
