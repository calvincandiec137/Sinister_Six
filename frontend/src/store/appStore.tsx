import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  AccountUser,
  AccountWorkspaceState,
  ClientRecord,
  createEmptyWorkspace,
  createJohnDoeWorkspace,
  JOHN_DOE_USER,
  PolicySettings,
} from '../data/johnDoeData';
import type { Channel, Workspace } from '../types/api';

const STORAGE_KEY = 'briefready:v2:account';

export interface PendingAction {
  type: 'navigate' | 'open_send' | 'save_client' | 'download_pdf' | 'copy_brief' | 'share_link';
  route?: string;
  clientId?: string;
}

interface StoredAccount {
  user: AccountUser;
  workspace: AccountWorkspaceState;
}

function loadStoredAccount(): StoredAccount | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredAccount;
    if (!parsed?.user?.id || !parsed?.workspace) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveStoredAccount(data: StoredAccount | null): void {
  try {
    if (!data) {
      sessionStorage.removeItem(STORAGE_KEY);
    } else {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    }
  } catch {
    // ignore storage failures
  }
}

export function evaluatePolicyText(
  text: string,
  policy: PolicySettings
): { allowed: boolean; rule: string | null } {
  const t = text.trim();
  if (!t) return { allowed: true, rule: null };
  if (policy.blockPrices && /(\b(rs\.?|inr|usd|\$|€|£)\s*\d|\b\d+\s*(k|lakh|lakhs|rupees|dollars)\b|\bprice\s*(is|will be)\b)/i.test(t)) {
    return { allowed: false, rule: 'Block prices' };
  }
  if (policy.blockDiscounts && /\b(discount|off|free|waive|complimentary)\b/i.test(t)) {
    return { allowed: false, rule: 'Block discounts' };
  }
  if (policy.blockLegal && /\b(guarantee|warranty|liable|contract|nda|indemnify|legally)\b/i.test(t)) {
    return { allowed: false, rule: 'Block legal promises' };
  }
  if (policy.blockDates && /\b(promise|definitely|guaranteed)\b.*\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2}\s+\w+|monday|tuesday|wednesday|thursday|friday|tomorrow|next week)\b/i.test(t)) {
    return { allowed: false, rule: 'Block unconfirmed dates' };
  }
  if (policy.blockQuestions && /\?/.test(t)) {
    return { allowed: false, rule: 'Block questions' };
  }
  return { allowed: true, rule: null };
}

interface AppContextValue {
  currentUser: AccountUser | null;
  workspace: AccountWorkspaceState;
  visitorWorkspace: Workspace | null;
  setVisitorWorkspace: React.Dispatch<React.SetStateAction<Workspace | null>>;
  pendingAction: PendingAction | null;
  setPendingAction: React.Dispatch<React.SetStateAction<PendingAction | null>>;
  signInModal: { open: boolean; gated: boolean };
  openSignIn: (gated: boolean, pending?: PendingAction) => void;
  closeSignIn: () => void;
  signInAsJohnDoe: () => PendingAction | null;
  signInWithCredentials: (email: string, password: string) => { ok: boolean; error?: string; pending?: PendingAction | null };
  createAccount: (name: string, email: string, password: string) => PendingAction | null;
  signOut: () => void;
  resetWorkspace: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
  saveVisitorAnalysisToAccount: (ws: Workspace) => string;
  upsertProjectWorkspace: (clientId: string, ws: Workspace) => void;
  updateClientRecord: (clientId: string, updater: (c: ClientRecord) => ClientRecord) => void;
  setActiveClientId: (clientId: string | null) => void;
  updatePolicy: (policy: PolicySettings) => void;
  updateConnections: (updater: (prev: AccountWorkspaceState['connections']) => AccountWorkspaceState['connections']) => void;
  addSafetyEvent: (client: string, detail: string, outcome: 'Blocked' | 'Ignored', rule: string) => void;
  addActivityEvent: (text: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const initial = loadStoredAccount();
  const [currentUser, setCurrentUser] = useState<AccountUser | null>(initial?.user ?? null);
  const [workspace, setWorkspace] = useState<AccountWorkspaceState>(initial?.workspace ?? createEmptyWorkspace());
  const [visitorWorkspace, setVisitorWorkspace] = useState<Workspace | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [signInModal, setSignInModal] = useState<{ open: boolean; gated: boolean }>({ open: false, gated: false });
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser) {
      saveStoredAccount({ user: currentUser, workspace });
    } else {
      saveStoredAccount(null);
    }
  }, [currentUser, workspace]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const convertWorkspaceToClient = useCallback((ws: Workspace): ClientRecord => {
    const confirmed = ws.readiness.counts.confirmed ?? 0;
    const name = String(ws.client?.name || 'Client');
    const business = String(ws.client?.business || '');
    const channel: Channel = ws.project.channel || 'whatsapp';
    const rawMsg = ws.messages[0]?.raw_text || '';
    const openItems = ws.decisions.filter((d) => d.status !== 'confirmed').map((d) => d.label);
    return {
      id: `c-${ws.project.id}-${Date.now()}`,
      name,
      business,
      projectName: ws.project.name || `${name} website`,
      channel,
      lastContact: '11 Dec 2026',
      lastContactIso: '2026-12-11',
      readinessConfirmed: confirmed,
      statusText: ws.readiness.ready_to_quote ? 'Ready' : 'Needs info',
      statusKind: ws.readiness.ready_to_quote ? 'ready' : 'waiting',
      lifecycle: 'active',
      nextAction: ws.readiness.ready_to_quote ? 'Send quote' : 'Send questions',
      openItems,
      injectionFlag: ws.analysis.injection_suspected,
      messages: rawMsg
        ? [{ id: `m-${Date.now()}`, sender: 'client', text: rawMsg, time: 'Just now' }]
        : [],
      workspace: ws,
      backendProjectId: ws.project.id,
    };
  }, []);

  const mergeVisitorInto = useCallback(
    (base: AccountWorkspaceState, vws: Workspace | null): { next: AccountWorkspaceState; createdId: string | null } => {
      if (!vws) return { next: base, createdId: null };
      const rec = convertWorkspaceToClient(vws);
      return {
        createdId: rec.id,
        next: {
          ...base,
          clients: [rec, ...base.clients],
          activeClientId: rec.id,
          hasCompletedFirstAnalysis: true,
          activityLog: [{ id: `a-${Date.now()}`, time: 'Just now', text: `${rec.name} message analysed` }, ...base.activityLog].slice(0, 10),
        },
      };
    },
    [convertWorkspaceToClient]
  );

  const openSignIn = useCallback((gated: boolean, pending?: PendingAction) => {
    if (pending) setPendingAction(pending);
    setSignInModal({ open: true, gated });
  }, []);

  const closeSignIn = useCallback(() => {
    setSignInModal({ open: false, gated: false });
  }, []);

  const signInAsJohnDoe = useCallback(() => {
    const base = createJohnDoeWorkspace();
    const { next, createdId } = mergeVisitorInto(base, visitorWorkspace);
    setCurrentUser(JOHN_DOE_USER);
    setWorkspace(next);
    setVisitorWorkspace(null);
    setSignInModal({ open: false, gated: false });
    showToast('Signed in as John Doe');
    const act = pendingAction ? { ...pendingAction, clientId: createdId || pendingAction.clientId } : null;
    setPendingAction(null);
    return act;
  }, [mergeVisitorInto, pendingAction, showToast, visitorWorkspace]);

  const signInWithCredentials = useCallback(
    (email: string, password: string) => {
      if (email.trim().toLowerCase() === 'john.doe@briefready.app' && password === 'Brief@2026') {
        const act = signInAsJohnDoe();
        return { ok: true, pending: act };
      }
      return { ok: false, error: 'Incorrect email or password.' };
    },
    [signInAsJohnDoe]
  );

  const createAccount = useCallback(
    (name: string, email: string, _password: string) => {
      const clean = name.trim() || 'Freelancer';
      const parts = clean.split(/\s+/);
      const initials = (parts[0]?.[0] || 'U') + (parts[1]?.[0] || '');
      const user: AccountUser = {
        id: `user-${Date.now()}`,
        name: clean,
        role: 'Freelance web designer',
        email: email.trim(),
        initials: initials.toUpperCase(),
        isJohnDoe: false,
      };
      const base = createEmptyWorkspace();
      const { next, createdId } = mergeVisitorInto(base, visitorWorkspace);
      setCurrentUser(user);
      setWorkspace(next);
      setVisitorWorkspace(null);
      setSignInModal({ open: false, gated: false });
      showToast(`Welcome, ${clean}`);
      const act = pendingAction ? { ...pendingAction, clientId: createdId || pendingAction.clientId } : null;
      setPendingAction(null);
      return act;
    },
    [mergeVisitorInto, pendingAction, showToast, visitorWorkspace]
  );

  const signOut = useCallback(() => {
    setCurrentUser(null);
    setWorkspace(createEmptyWorkspace());
    setVisitorWorkspace(null);
    setPendingAction(null);
    showToast('Signed out');
  }, [showToast]);

  const resetWorkspace = useCallback(() => {
    if (!currentUser) return;
    if (currentUser.isJohnDoe) {
      setWorkspace(createJohnDoeWorkspace());
      showToast('Workspace reset');
    } else {
      setWorkspace(createEmptyWorkspace());
      showToast('Workspace cleared');
    }
  }, [currentUser, showToast]);

  const saveVisitorAnalysisToAccount = useCallback(
    (ws: Workspace): string => {
      const rec = convertWorkspaceToClient(ws);
      setWorkspace((prev) => ({
        ...prev,
        clients: [rec, ...prev.clients],
        activeClientId: rec.id,
        hasCompletedFirstAnalysis: true,
        activityLog: [{ id: `a-${Date.now()}`, time: 'Just now', text: `${rec.name} message analysed` }, ...prev.activityLog].slice(0, 10),
      }));
      return rec.id;
    },
    [convertWorkspaceToClient]
  );

  const upsertProjectWorkspace = useCallback((clientId: string, ws: Workspace) => {
    setWorkspace((prev) => ({
      ...prev,
      activeClientId: clientId,
      hasCompletedFirstAnalysis: true,
      clients: prev.clients.map((c) => {
        if (c.id !== clientId) return c;
        const confirmed = ws.readiness.counts.confirmed ?? 0;
        const openItems = ws.decisions.filter((d) => d.status !== 'confirmed').map((d) => d.label);
        return {
          ...c,
          readinessConfirmed: confirmed,
          statusText: ws.readiness.ready_to_quote ? 'Ready' : 'Needs info',
          statusKind: ws.readiness.ready_to_quote ? 'ready' : 'waiting',
          nextAction: ws.readiness.ready_to_quote ? 'Send quote' : 'Send questions',
          openItems,
          injectionFlag: ws.analysis.injection_suspected,
          workspace: ws,
          backendProjectId: ws.project.id,
        };
      }),
    }));
  }, []);

  const updateClientRecord = useCallback((clientId: string, updater: (c: ClientRecord) => ClientRecord) => {
    setWorkspace((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => (c.id === clientId ? updater(c) : c)),
    }));
  }, []);

  const setActiveClientId = useCallback((clientId: string | null) => {
    setWorkspace((prev) => ({ ...prev, activeClientId: clientId }));
  }, []);

  const updatePolicy = useCallback((policy: PolicySettings) => {
    setWorkspace((prev) => ({ ...prev, policy }));
  }, []);

  const updateConnections = useCallback(
    (updater: (prev: AccountWorkspaceState['connections']) => AccountWorkspaceState['connections']) => {
      setWorkspace((prev) => ({ ...prev, connections: updater(prev.connections) }));
    },
    []
  );

  const addSafetyEvent = useCallback((client: string, detail: string, outcome: 'Blocked' | 'Ignored', rule: string) => {
    setWorkspace((prev) => ({
      ...prev,
      safetyLog: [{ id: `s-${Date.now()}`, date: '11 Dec 2026', client, detail, outcome, rule }, ...prev.safetyLog],
    }));
  }, []);

  const addActivityEvent = useCallback((text: string) => {
    const now = new Date();
    const time = now.toTimeString().slice(0, 5);
    setWorkspace((prev) => ({
      ...prev,
      activityLog: [{ id: `a-${Date.now()}`, time, text }, ...prev.activityLog].slice(0, 10),
    }));
  }, []);

  return (
    <AppContext.Provider
      value={{
        currentUser,
        workspace,
        visitorWorkspace,
        setVisitorWorkspace,
        pendingAction,
        setPendingAction,
        signInModal,
        openSignIn,
        closeSignIn,
        signInAsJohnDoe,
        signInWithCredentials,
        createAccount,
        signOut,
        resetWorkspace,
        toast,
        showToast,
        saveVisitorAnalysisToAccount,
        upsertProjectWorkspace,
        updateClientRecord,
        setActiveClientId,
        updatePolicy,
        updateConnections,
        addSafetyEvent,
        addActivityEvent,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
