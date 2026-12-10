import React from 'react';

export interface TabItem {
  id: string;
  label: string;
}

export const Tabs: React.FC<{
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel: string;
}> = ({ items, activeId, onChange, ariaLabel }) => (
  <div className="br-tabs" role="tablist" aria-label={ariaLabel}>
    {items.map((item) => (
      <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={item.id === activeId}
        className="br-tab"
        onClick={() => onChange(item.id)}
      >
        {item.label}
      </button>
    ))}
  </div>
);
