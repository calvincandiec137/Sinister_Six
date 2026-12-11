import React from 'react';

/* Dense expandable row: one line when collapsed, detail + actions only when expanded.
   The header is a real button with aria-expanded; the body is a labelled region. */
export const LedgerRow: React.FC<{
  id: string;
  glyph: React.ReactNode;
  label: React.ReactNode;
  preview: React.ReactNode;
  previewEmpty?: boolean;
  previewTitle?: string;
  trailing?: React.ReactNode;
  open: boolean;
  selected?: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ id, glyph, label, preview, previewEmpty, previewTitle, trailing, open, selected, onToggle, children }) => (
  <div className={`ledger-row ${open ? 'is-open' : ''} ${selected ? 'is-selected' : ''}`} id={`row-${id}`}>
    <button type="button" className="ledger-row-head" aria-expanded={open} aria-controls={`row-body-${id}`} onClick={onToggle}>
      {glyph}
      <span className="ledger-label">{label}</span>
      <span className={`ledger-preview ${previewEmpty ? 'is-empty' : ''}`} title={previewTitle}>{preview}</span>
      <span className="row-tight">
        {trailing}
        <svg className="ledger-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="m9 6 6 6-6 6" />
        </svg>
      </span>
    </button>
    <div className="ledger-body" id={`row-body-${id}`} role="region" aria-label={typeof label === 'string' ? label : undefined} aria-hidden={!open}>
      <div><div className="ledger-body-inner">{open ? children : null}</div></div>
    </div>
  </div>
);
