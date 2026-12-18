import { createContext, useContext } from 'react';
import type { Workspace } from '../../types/api';

export type TabId = 'review' | 'ask' | 'replies' | 'scope' | 'brief' | 'proposal' | 'invoice' | 'history';

export const TAB_IDS: TabId[] = ['review', 'ask', 'replies', 'scope', 'brief', 'proposal', 'invoice', 'history'];

/** Old tab ids (before consolidation) keep working in URLs and in goTab() calls. */
export const TAB_ALIASES: Record<string, TabId> = {
  overview: 'review',
  requirements: 'review',
  questions: 'ask',
  drafts: 'ask',
  timeline: 'history',
};

export function resolveTab(raw: string | null | undefined): TabId {
  if (!raw) return 'review';
  if ((TAB_IDS as string[]).includes(raw)) return raw as TabId;
  return TAB_ALIASES[raw] ?? 'review';
}

export interface ProjectCtx {
  ws: Workspace;
  /** Replace local state with the server's authoritative workspace after a mutation. */
  update: (ws: Workspace) => void;
  reload: () => Promise<void>;
  /** Accepts new ids and legacy aliases (e.g. 'drafts', 'requirements'). */
  goTab: (t: TabId | string) => void;
  label: (decisionId: string | null | undefined) => string;
}

export const ProjectContext = createContext<ProjectCtx | null>(null);

export function useProject(): ProjectCtx {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error('useProject must be used inside ProjectScreen');
  return ctx;
}
