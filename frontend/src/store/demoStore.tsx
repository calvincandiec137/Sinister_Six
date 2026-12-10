import React, { createContext, useCallback, useContext, useEffect, useReducer, useState } from 'react';
import type { AnalyseResponse, ClarifyResponse, Decision } from '../types/api';
import type {
  AuditEntry,
  BriefRecord,
  Channel,
  Client,
  Connector,
  Policy,
  PolicyHistoryEntry,
  Template,
  Thread,
} from '../types/ui';
import {
  computeReadiness,
  DEFAULT_POLICY,
  INITIAL_AUDIT,
  INITIAL_BRIEFS,
  INITIAL_CLIENTS,
  INITIAL_CONNECTORS,
  INITIAL_POLICY_HISTORY,
  INITIAL_TEMPLATES,
  INITIAL_THREADS,
  SALON_REPLY_RAW,
} from '../mock/fixtures';
import { DEMO_TIME_SHORT, DEMO_TODAY_KEY } from '../copy/strings';
import type { ToastItem } from '../components/Toast';

const STORAGE_KEY = 'briefready:v1:demo';
const THEME_KEY = 'briefready:v1:theme';

export type ThemeMode = 'light' | 'dark' | 'auto';

export interface DemoState {
  counter: number;
  lastBriefId: string;
  briefs: Record<string, BriefRecord>;
  threads: Thread[];
  clients: Client[];
  policy: Policy;
  policyHistory: PolicyHistoryEntry[];
  templates: Template[];
  connectors: Record<Channel, Connector>;
  killSwitch: boolean;
  audit: AuditEntry[];
  pastePrefill: string;
  dataCleared: boolean;
}

function getInitialState(): DemoState {
  return {
    counter: 101,
    lastBriefId: 'br_salon',
    briefs: structuredClone(INITIAL_BRIEFS),
    threads: structuredClone(INITIAL_THREADS),
    clients: structuredClone(INITIAL_CLIENTS),
    policy: structuredClone(DEFAULT_POLICY),
    policyHistory: structuredClone(INITIAL_POLICY_HISTORY),
    templates: structuredClone(INITIAL_TEMPLATES),
    connectors: structuredClone(INITIAL_CONNECTORS),
    killSwitch: false,
    audit: structuredClone(INITIAL_AUDIT),
    pastePrefill: '',
    dataCleared: false,
  };
}

function loadSavedState(): { state: DemoState; storageBlocked: boolean } {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { state: getInitialState(), storageBlocked: false };
    const parsed = JSON.parse(raw) as DemoState;
    if (!parsed || !parsed.briefs) return { state: getInitialState(), storageBlocked: false };
    return { state: parsed, storageBlocked: false };
  } catch {
    return { state: getInitialState(), storageBlocked: true };
  }
}

type Action =
  | { type: 'RESET_DEMO' }
  | { type: 'CLEAR_ALL_DATA' }
  | { type: 'RESET_SALON' }
  | { type: 'SET_LAST_BRIEF'; briefId: string }
  | { type: 'SAVE_NEW_BRIEF'; brief: BriefRecord; client?: Client }
  | { type: 'EDIT_DECISION'; briefId: string; decisionId: string; value: string }
  | { type: 'SEND_MESSAGE'; threadId: string; clientName: string; channel: Channel; text: string; briefId?: string }
  | { type: 'RECEIVE_SALON_REPLY' }
  | { type: 'APPLY_CLARIFY'; briefId: string; clarify: ClarifyResponse }
  | { type: 'APPLY_SUGGESTED'; briefId: string; decisionId: string }
  | { type: 'ADD_SCOPE'; briefId: string; scopeText: string }
  | { type: 'IGNORE_SCOPE'; briefId: string; scopeText: string }
  | { type: 'MARK_THREAD_READ'; threadId: string }
  | { type: 'SET_KILL_SWITCH'; value: boolean }
  | { type: 'SET_CONNECTOR_CONNECTED'; channel: Channel; connected: boolean }
  | { type: 'SET_CONNECTOR_TOOL'; channel: Channel; tool: 'read_messages' | 'send_message'; value: boolean }
  | { type: 'SAVE_POLICY'; policy: Policy; summary: string }
  | { type: 'UPDATE_TEMPLATE'; id: string; text: string }
  | { type: 'UPDATE_CLIENT_NOTES'; clientId: string; notes: string }
  | { type: 'DELETE_CLIENT'; clientId: string }
  | { type: 'ADD_AUDIT'; action: string; client: string; channel: Channel | 'System'; result: 'Approved' | 'Blocked' }
  | { type: 'SET_PASTE_PREFILL'; text: string };

function updateDecisionInList(decisions: Decision[], decisionId: string, value: string): Decision[] {
  return decisions.map((d) =>
    d.id === decisionId
      ? {
          ...d,
          status: 'confirmed',
          edited_value: value,
          origin: 'edit',
          gate_state: 'passing',
          reason: 'Edited by you.',
          flags: [],
        }
      : d
  );
}

function reducer(state: DemoState, action: Action): DemoState {
  switch (action.type) {
    case 'RESET_DEMO':
      return getInitialState();

    case 'CLEAR_ALL_DATA':
      return {
        ...getInitialState(),
        briefs: {},
        threads: [],
        clients: [],
        audit: [],
        lastBriefId: '',
        dataCleared: true,
      };

    case 'RESET_SALON': {
      const freshSalon = structuredClone(INITIAL_BRIEFS.br_salon);
      const freshThread = structuredClone(INITIAL_THREADS.find((t) => t.id === 'th_salon')!);
      return {
        ...state,
        lastBriefId: 'br_salon',
        dataCleared: false,
        briefs: { ...state.briefs, br_salon: freshSalon },
        threads: state.threads.some((t) => t.id === 'th_salon')
          ? state.threads.map((t) => (t.id === 'th_salon' ? freshThread : t))
          : [freshThread, ...state.threads],
      };
    }

    case 'SET_LAST_BRIEF':
      return { ...state, lastBriefId: action.briefId };

    case 'SAVE_NEW_BRIEF': {
      const nextClients = action.client
        ? state.clients.some((c) => c.id === action.client!.id)
          ? state.clients.map((c) => (c.id === action.client!.id ? { ...c, briefId: action.brief.id } : c))
          : [action.client, ...state.clients]
        : state.clients;
      return {
        ...state,
        lastBriefId: action.brief.id,
        dataCleared: false,
        briefs: { ...state.briefs, [action.brief.id]: action.brief },
        clients: nextClients,
      };
    }

    case 'EDIT_DECISION': {
      const brief = state.briefs[action.briefId];
      if (!brief) return state;
      const decisions = updateDecisionInList(brief.analysis.decisions, action.decisionId, action.value);
      const readiness = computeReadiness(decisions);
      const clarify = brief.clarify
        ? {
            ...brief.clarify,
            decisions: updateDecisionInList(brief.clarify.decisions, action.decisionId, action.value),
            readiness,
          }
        : undefined;
      return {
        ...state,
        briefs: {
          ...state.briefs,
          [action.briefId]: {
            ...brief,
            analysis: { ...brief.analysis, decisions, readiness },
            clarify,
          },
        },
      };
    }

    case 'SEND_MESSAGE': {
      const msgId = `msg_${state.counter}`;
      const audId = `aud_${state.counter}`;
      const nextCounter = state.counter + 1;

      const threads = state.threads.map((t) =>
        t.id === action.threadId
          ? {
              ...t,
              unread: false,
              messages: [
                ...t.messages,
                {
                  id: msgId,
                  threadId: t.id,
                  sender: 'out' as const,
                  time: DEMO_TIME_SHORT,
                  dateKey: DEMO_TODAY_KEY,
                  text: action.text,
                },
              ],
            }
          : t
      );

      let briefs = state.briefs;
      if (action.briefId && briefs[action.briefId]) {
        briefs = {
          ...briefs,
          [action.briefId]: {
            ...briefs[action.briefId],
            stage: 'waiting',
            statusLabel: 'Waiting for reply',
          },
        };
      }

      const auditEntry: AuditEntry = {
        id: audId,
        time: DEMO_TIME_SHORT,
        action: 'Message sent',
        client: action.clientName,
        channel: action.channel,
        result: 'Approved',
      };

      return {
        ...state,
        counter: nextCounter,
        threads,
        briefs,
        audit: [auditEntry, ...state.audit],
      };
    }

    case 'RECEIVE_SALON_REPLY': {
      const brief = state.briefs.br_salon;
      if (!brief) return state;
      const msgId = `msg_${state.counter}`;
      const threads = state.threads.map((t) =>
        t.id === 'th_salon'
          ? {
              ...t,
              unread: true,
              messages: [
                ...t.messages,
                {
                  id: msgId,
                  threadId: 'th_salon',
                  sender: 'in' as const,
                  time: DEMO_TIME_SHORT,
                  dateKey: DEMO_TODAY_KEY,
                  text: SALON_REPLY_RAW,
                  unread: true,
                },
              ],
            }
          : t
      );
      return {
        ...state,
        counter: state.counter + 1,
        threads,
        briefs: {
          ...state.briefs,
          br_salon: {
            ...brief,
            replyText: SALON_REPLY_RAW,
            stage: 'reply_received',
            statusLabel: 'Reply received',
          },
        },
      };
    }

    case 'APPLY_CLARIFY': {
      const brief = state.briefs[action.briefId];
      if (!brief) return state;
      const currentById = new Map(brief.analysis.decisions.map((d) => [d.id, d]));
      const suggestedUpdates: Record<string, { quote: string; reason: string }> = {
        ...brief.suggestedUpdates,
      };

      const mergedDecisions = action.clarify.decisions.map((incoming) => {
        const existing = currentById.get(incoming.id);
        if (existing && existing.origin === 'edit') {
          if (incoming.quote && incoming.quote !== existing.edited_value) {
            suggestedUpdates[incoming.id] = {
              quote: incoming.quote,
              reason: incoming.reason,
            };
          }
          return existing;
        }
        return incoming;
      });

      const readiness = computeReadiness(mergedDecisions);
      const updatedClarify: ClarifyResponse = {
        ...action.clarify,
        decisions: mergedDecisions,
        readiness,
      };

      return {
        ...state,
        briefs: {
          ...state.briefs,
          [action.briefId]: {
            ...brief,
            analysis: {
              ...brief.analysis,
              decisions: mergedDecisions,
              readiness,
              questions: action.clarify.questions,
            },
            clarify: updatedClarify,
            stage: 'updated',
            statusLabel: readiness.ready_to_quote ? 'Ready to quote' : 'Needs more info',
            suggestedUpdates,
          },
        },
      };
    }

    case 'APPLY_SUGGESTED': {
      const brief = state.briefs[action.briefId];
      if (!brief) return state;
      const suggestion = brief.suggestedUpdates[action.decisionId];
      if (!suggestion) return state;

      const decisions = brief.analysis.decisions.map((d) =>
        d.id === action.decisionId
          ? {
              ...d,
              status: 'confirmed' as const,
              quote: suggestion.quote,
              edited_value: null,
              origin: 'reply' as const,
              gate_state: 'passing' as const,
              reason: suggestion.reason,
            }
          : d
      );
      const readiness = computeReadiness(decisions);
      const nextSuggested = { ...brief.suggestedUpdates };
      delete nextSuggested[action.decisionId];

      return {
        ...state,
        briefs: {
          ...state.briefs,
          [action.briefId]: {
            ...brief,
            analysis: { ...brief.analysis, decisions, readiness },
            clarify: brief.clarify ? { ...brief.clarify, decisions, readiness } : undefined,
            suggestedUpdates: nextSuggested,
          },
        },
      };
    }

    case 'ADD_SCOPE': {
      const brief = state.briefs[action.briefId];
      if (!brief) return state;
      if (brief.addedScopeTexts.includes(action.scopeText)) return state;
      return {
        ...state,
        briefs: {
          ...state.briefs,
          [action.briefId]: {
            ...brief,
            addedScopeTexts: [...brief.addedScopeTexts, action.scopeText],
          },
        },
      };
    }

    case 'IGNORE_SCOPE': {
      const brief = state.briefs[action.briefId];
      if (!brief) return state;
      if (brief.ignoredScopeTexts.includes(action.scopeText)) return state;
      return {
        ...state,
        briefs: {
          ...state.briefs,
          [action.briefId]: {
            ...brief,
            ignoredScopeTexts: [...brief.ignoredScopeTexts, action.scopeText],
          },
        },
      };
    }

    case 'MARK_THREAD_READ':
      return {
        ...state,
        threads: state.threads.map((t) =>
          t.id === action.threadId
            ? { ...t, unread: false, messages: t.messages.map((m) => ({ ...m, unread: false })) }
            : t
        ),
      };

    case 'SET_KILL_SWITCH':
      return {
        ...state,
        killSwitch: action.value,
        counter: state.counter + 1,
        audit: [
          {
            id: `aud_${state.counter}`,
            time: DEMO_TIME_SHORT,
            action: action.value ? 'Kill switch turned on' : 'Kill switch turned off',
            client: 'All',
            channel: 'System',
            result: 'Approved',
          },
          ...state.audit,
        ],
      };

    case 'SET_CONNECTOR_CONNECTED':
      return {
        ...state,
        connectors: {
          ...state.connectors,
          [action.channel]: {
            ...state.connectors[action.channel],
            connected: action.connected,
          },
        },
      };

    case 'SET_CONNECTOR_TOOL':
      return {
        ...state,
        connectors: {
          ...state.connectors,
          [action.channel]: {
            ...state.connectors[action.channel],
            tools: {
              ...state.connectors[action.channel].tools,
              [action.tool]: action.value,
            },
          },
        },
      };

    case 'SAVE_POLICY': {
      const nextVersion = state.policy.version + 1;
      const savedPolicy: Policy = { ...action.policy, version: nextVersion, require_approval: true };
      const entry: PolicyHistoryEntry = {
        version: nextVersion,
        date: '10 Dec 2026',
        author: 'You',
        summary: action.summary,
        policy: savedPolicy,
      };
      return {
        ...state,
        policy: savedPolicy,
        policyHistory: [entry, ...state.policyHistory],
      };
    }

    case 'UPDATE_TEMPLATE':
      return {
        ...state,
        templates: state.templates.map((t) => (t.id === action.id ? { ...t, text: action.text } : t)),
      };

    case 'UPDATE_CLIENT_NOTES':
      return {
        ...state,
        clients: state.clients.map((c) => (c.id === action.clientId ? { ...c, notes: action.notes } : c)),
      };

    case 'DELETE_CLIENT':
      return {
        ...state,
        clients: state.clients.filter((c) => c.id !== action.clientId),
      };

    case 'ADD_AUDIT':
      return {
        ...state,
        counter: state.counter + 1,
        audit: [
          {
            id: `aud_${state.counter}`,
            time: DEMO_TIME_SHORT,
            action: action.action,
            client: action.client,
            channel: action.channel,
            result: action.result,
          },
          ...state.audit,
        ],
      };

    case 'SET_PASTE_PREFILL':
      return { ...state, pastePrefill: action.text };

    default:
      return state;
  }
}

interface DemoContextValue {
  state: DemoState;
  dispatch: React.Dispatch<Action>;
  storageBlocked: boolean;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => void;
  toasts: ToastItem[];
  showToast: (text: string) => void;
  getSentTodayCount: (clientId: string) => number;
  createBriefFromAnalysis: (opts: {
    id: string;
    clientId: string;
    clientName: string;
    business: string;
    channel: Channel;
    rawText: string;
    maskedText: string;
    analysis: AnalyseResponse;
  }) => BriefRecord;
}

const DemoContext = createContext<DemoContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'auto') return saved;
  } catch {
    // ignore
  }
  return 'auto';
}

export const DemoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [{ state: initialState, storageBlocked: initialBlocked }] = useState(loadSavedState);
  const [state, dispatch] = useReducer(reducer, initialState);
  const [storageBlocked, setStorageBlocked] = useState(initialBlocked);
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [toastSeq, setToastSeq] = useState(1);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      setStorageBlocked(true);
    }
  }, [state]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'auto') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', theme);
    }
    try {
      window.localStorage.setItem(THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  const setTheme = useCallback((mode: ThemeMode) => {
    setThemeState(mode);
  }, []);

  const showToast = useCallback(
    (text: string) => {
      const id = `toast_${toastSeq}`;
      setToastSeq((n) => n + 1);
      setToasts((prev) => [...prev, { id, text }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4000);
    },
    [toastSeq]
  );

  const getSentTodayCount = useCallback(
    (clientId: string) => {
      const thread = state.threads.find((t) => t.clientId === clientId);
      if (!thread) return 0;
      return thread.messages.filter((m) => m.sender === 'out' && m.dateKey === DEMO_TODAY_KEY).length;
    },
    [state.threads]
  );

  const createBriefFromAnalysis = useCallback(
    (opts: {
      id: string;
      clientId: string;
      clientName: string;
      business: string;
      channel: Channel;
      rawText: string;
      maskedText: string;
      analysis: AnalyseResponse;
    }): BriefRecord => {
      const brief: BriefRecord = {
        id: opts.id,
        clientId: opts.clientId,
        clientName: opts.clientName,
        business: opts.business,
        channel: opts.channel,
        rawText: opts.rawText,
        maskedText: opts.maskedText,
        createdAt: DEMO_TIME_SHORT,
        statusLabel: 'Ready to send questions',
        analysis: opts.analysis,
        stage: 'review',
        suggestedUpdates: {},
        addedScopeTexts: [],
        ignoredScopeTexts: [],
      };
      return brief;
    },
    []
  );

  return (
    <DemoContext.Provider
      value={{
        state,
        dispatch,
        storageBlocked,
        theme,
        setTheme,
        toasts,
        showToast,
        getSentTodayCount,
        createBriefFromAnalysis,
      }}
    >
      {children}
    </DemoContext.Provider>
  );
};

export function useDemo(): DemoContextValue {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemo must be used inside DemoProvider');
  return ctx;
}
