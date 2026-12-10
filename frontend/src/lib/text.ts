// Pure helpers shared by the workspace screens (unit-tested in text.test.ts).

const PLACEHOLDER_RE = /\[(NAME|EMAIL|PHONE|LINK|HANDLE|ORGANIZATION)_\d+\]/g;

/** Restore authorised placeholders in the browser. Unknown placeholders stay masked. */
export function restorePlaceholders(text: string, mapping: Record<string, string>): string {
  return text.replace(PLACEHOLDER_RE, (ph) => mapping[ph] ?? ph);
}

export interface Segment {
  text: string;
  key?: string;
  tone?: 'confirmed' | 'unclear' | 'vague';
}

/** Split text into highlighted segments from non-overlapping spans (earliest wins). */
export function highlight(text: string, spans: { start: number; end: number; key: string; tone: Segment['tone'] }[]): Segment[] {
  const valid = spans
    .filter((s) => s.start >= 0 && s.end <= text.length && s.start < s.end && text.slice(s.start, s.end).length > 0)
    .sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Segment[] = [];
  let cursor = 0;
  for (const s of valid) {
    if (s.start < cursor) continue;
    if (s.start > cursor) out.push({ text: text.slice(cursor, s.start) });
    out.push({ text: text.slice(s.start, s.end), key: s.key, tone: s.tone });
    cursor = s.end;
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor) });
  return out;
}

/** True when the user changed generated text (drives the "Edited by you" indicator). */
export function isEdited(original: string, current: string): boolean {
  return original.replace(/\r\n/g, '\n').trim() !== current.replace(/\r\n/g, '\n').trim();
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Move an item within a list (for question reordering). */
export function move<T>(list: T[], index: number, delta: number): T[] {
  const target = index + delta;
  if (target < 0 || target >= list.length) return list;
  const next = list.slice();
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
