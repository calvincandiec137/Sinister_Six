import React from 'react';
import type { Status } from '../types/api';

/* The signature visual: the brief as slots that fill in.
   Missing = dashed empty slot, Unclear = hatched, Confirmed = solid, N/A = muted with a dash.
   Takes real items only (never synthesised from aggregate counts). */

export interface SlotItem {
  id: string;
  label: string;
  status: Status;
}

const STATUS_TEXT: Record<Status, string> = {
  confirmed: 'Confirmed', unclear: 'Unclear', missing: 'Missing', not_applicable: 'Not applicable',
};

export function statusText(s: Status): string {
  return STATUS_TEXT[s];
}

export const SlotGlyph: React.FC<{ status: Status; size?: 'xs' | 'sm' | 'md'; title?: string }> = ({ status, size = 'sm', title }) => (
  <span className={`slot slot-${status} size-${size}`} role={title ? 'img' : undefined} aria-label={title}
    aria-hidden={title ? undefined : true} title={title} />
);

/** Compact map: a 6 x 2 grid of slots. Optional selection makes slots buttons. */
export const BriefMap: React.FC<{
  items: SlotItem[];
  size?: 'xs' | 'sm' | 'md';
  selected?: string | null;
  onSelect?: (id: string) => void;
  label?: string;
}> = ({ items, size = 'sm', selected, onSelect, label = 'Brief map' }) => (
  <div className={`brief-map size-${size}`} role="group" aria-label={label}>
    {items.map((it) => {
      const text = `${it.label}: ${STATUS_TEXT[it.status]}`;
      return onSelect ? (
        <button key={it.id} type="button" className={`slot slot-${it.status} size-${size} ${selected === it.id ? 'is-selected' : ''}`}
          title={text} aria-label={text} aria-pressed={selected === it.id} onClick={() => onSelect(it.id)} />
      ) : (
        <span key={it.id} className={`slot slot-${it.status} size-${size}`} title={text} role="img" aria-label={text} />
      );
    })}
  </div>
);

/** Large labelled map: 4 x 3 tiles with a slot glyph and the decision name. */
export const BriefMapLarge: React.FC<{
  items: SlotItem[];
  selected?: string | null;
  onSelect?: (id: string) => void;
  delays?: Record<string, number>;
}> = ({ items, selected, onSelect, delays }) => (
  <div className="brief-map-lg" role="group" aria-label="Brief map: 12 decisions">
    {items.map((it) => {
      const style = delays?.[it.id] !== undefined ? ({ '--d': `${delays[it.id]}ms` } as React.CSSProperties) : undefined;
      const inner = (
        <>
          <SlotGlyph status={it.status} size="sm" />
          <span>{it.label}</span>
        </>
      );
      const cls = `map-tile st-${it.status} ${selected === it.id ? 'is-selected' : ''}`;
      return onSelect ? (
        <button key={it.id} type="button" className={cls} style={style} onClick={() => onSelect(it.id)}
          aria-label={`${it.label}: ${STATUS_TEXT[it.status]}`} aria-pressed={selected === it.id}>{inner}</button>
      ) : (
        <div key={it.id} className={cls} style={style} aria-label={`${it.label}: ${STATUS_TEXT[it.status]}`} role="img">{inner}</div>
      );
    })}
  </div>
);
