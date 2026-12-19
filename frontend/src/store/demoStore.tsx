import React, { createContext, useCallback, useContext, useEffect, useReducer, useState } from 'react';
import type {
  AuditEntry,
  Channel,
  Client,
  Connector,
  Policy,
  PolicyHistoryEntry,
  Template,
  Thread,
} from '../types/ui';
import {
  DEFAULT_POLICY,
  INITIAL_AUDIT,
  INITIAL_CLIENTS,
  INITIAL_CONNECTORS,
  INITIAL_POLICY_HISTORY,
  INITIAL_TEMPLATES,
  INITIAL_THREADS,
} from '../mock/fixtures';
import { DEMO_TIME_SHORT, DEMO_TODAY_KEY } from '../copy/strings';
import type { ToastItem } from '../components/Toast';

// v2: briefs moved to the backend; older session data is ignored.
import type { Lang } from '../i18n/translations';

const STORAGE_KEY = 'briefready:v2:demo';
const THEME_KEY = 'briefready:v2:theme';
const LANG_KEY = 'briefready:v1:lang';

export type ThemeMode = 'light' | 'dark' | 'auto';

function readInitialLang(): Lang {
  try {
    const saved = window.localStorage.getItem(LANG_KEY);
    if (saved === 'hi' || saved === 'mr' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  return 'en';
}

export interface DemoState {
  counter: number;
  lastProjectId: number | null;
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
    lastProjectId: null,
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
    if (!parsed || !Array.isArray(parsed.threads)) return { state: getInitialState(), storageBlocked: false };
    return { state: parsed, storageBlocked: false };
  } catch {
    return { state: getInitialState(), storageBlocked: true };
  }
}

type Action =
  | { type: 'RESET_DEMO' }
  | { type: 'CLEAR_ALL_DATA' }
  | { type: 'SET_LAST_PROJECT'; projectId: number }
  | { type: 'FORGET_PROJECT'; projectId: number }
  | { type: 'LINK_PROJECT'; clientId: string; projectId: number }
  | { type: 'SEND_MESSAGE'; threadId: string; clientName: string; channel: Channel; text: string }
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

function reducer(state: DemoState, action: Action): DemoState {
  switch (action.type) {
    case 'RESET_DEMO':
      return getInitialState();

    case 'CLEAR_ALL_DATA':
      return {
        ...getInitialState(),
        threads: [],
        clients: [],
        audit: [],
        lastProjectId: null,
        dataCleared: true,
      };

    case 'SET_LAST_PROJECT':
      return { ...state, lastProjectId: action.projectId };

    // A remembered project no longer exists on the server (e.g. a different database): drop stale links.
    case 'FORGET_PROJECT':
      return {
        ...state,
        lastProjectId: state.lastProjectId === action.projectId ? null : state.lastProjectId,
        clients: state.clients.map((c) => (c.projectId === action.projectId ? { ...c, projectId: undefined } : c)),
      };

    case 'LINK_PROJECT':
      return {
        ...state,
        lastProjectId: action.projectId,
        clients: state.clients.map((c) => (c.id === action.clientId ? { ...c, projectId: action.projectId } : c)),
      };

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
        audit: [auditEntry, ...state.audit],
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
  lang: Lang;
  setLang: (lang: Lang) => void;
  toasts: ToastItem[];
  showToast: (text: string) => void;
  getSentTodayCount: (clientId: string) => number;
}

const DemoContext = createContext<DemoContextValue | null>(null);

function readInitialTheme(): ThemeMode {
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore
  }
  return 'dark'; // brand default; the toggle switches to light
}

export const DemoProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [{ state: initialState, storageBlocked: initialBlocked }] = useState(loadSavedState);
  const [state, dispatch] = useReducer(reducer, initialState);
  const [storageBlocked, setStorageBlocked] = useState(initialBlocked);
  const [theme, setThemeState] = useState<ThemeMode>(readInitialTheme);
  const [lang, setLangState] = useState<Lang>(readInitialLang);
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

  const setLang = useCallback((nextLang: Lang) => {
    setLangState(nextLang);
    try {
      window.localStorage.setItem(LANG_KEY, nextLang);
    } catch {
      // ignore
    }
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

  return (
    <DemoContext.Provider
      value={{
        state,
        dispatch,
        storageBlocked,
        theme,
        setTheme,
        lang,
        setLang,
        toasts,
        showToast,
        getSentTodayCount,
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
