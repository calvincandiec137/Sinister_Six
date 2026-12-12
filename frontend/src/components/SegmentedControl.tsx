import React from 'react';
import { Button } from './Button';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
}

interface SegmentedControlProps<T extends string> {
  label: string;
  value: T;
  options: SegmentedOption<T>[];
  onChange: (value: T) => void;
}

export function SegmentedControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: SegmentedControlProps<T>): React.ReactElement {
  return (
    <div className="segmented" role="group" aria-label={label} style={{ maxWidth: '100%' }}>
      {options.map((option) => (
        <Button
          key={option.value}
          variant={option.value === value ? 'primary' : 'secondary'}
          aria-pressed={option.value === value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          style={{ minHeight: 44 }}
        >
          {option.label}
        </Button>
      ))}
    </div>
  );
}
