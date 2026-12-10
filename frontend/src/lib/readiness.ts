import type { Decision, Status } from '../types/api';

/* Two clearly named denominators (see docs): the 12 canonical decisions are the headline;
   project-template and custom checklist items are reported separately. Ready-to-quote/build always
   comes from the server's readiness booleans, never from these helpers. */

export interface Progress {
  confirmed: number;
  unclear: number;
  missing: number;
  notApplicable: number;
  /** confirmed + unclear + missing (N/A excluded) */
  applicable: number;
  total: number;
}

function tally(items: Decision[]): Progress {
  const by = (s: Status) => items.filter((d) => d.status === s).length;
  const confirmed = by('confirmed');
  const unclear = by('unclear');
  const missing = by('missing');
  const notApplicable = by('not_applicable');
  return { confirmed, unclear, missing, notApplicable, applicable: confirmed + unclear + missing, total: items.length };
}

/** The 12 canonical decisions, in the server's registry order. */
export function canonicalDecisions(decisions: Decision[]): Decision[] {
  return decisions.filter((d) => d.kind === 'canonical' && !d.removed);
}

export function checklistItems(decisions: Decision[]): Decision[] {
  return decisions.filter((d) => d.kind !== 'canonical' && !d.removed);
}

export function canonicalProgress(decisions: Decision[]): Progress {
  return tally(canonicalDecisions(decisions));
}

export function checklistProgress(decisions: Decision[]): Progress {
  return tally(checklistItems(decisions));
}
