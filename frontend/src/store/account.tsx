import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { api, ApiError, errorMessage, getToken, setToken } from '../api/client';
import { GUEST_BAKERY_RAW, GYM_RAW, SALON_RAW, SALON_REPLY_RAW } from '../mock/fixtures';
import { useDemo } from './demoStore';
import { Button } from '../components/Button';
import { Input } from '../components/Field';
import { Modal } from '../components/Modal';
import { ArrowRightIcon, LockIcon, UserIcon } from '../components/Icons';

/* Who is using the app.
   anon  = not signed in: can analyse, review, generate questions and follow up on their own brief.
   guest = guest ID: everything unlocked, with sample projects created on the server.
   user  = signed in with a server access token (BRIEFREADY_AUTH_MODE=token). */
export type AccountKind = 'anon' | 'guest' | 'user';

const ACCOUNT_KEY = 'briefready:v1:account';
const GUEST_KEY = 'briefready:v1:guest-projects';

function readKind(): AccountKind {
  try {
    const v = window.localStorage.getItem(ACCOUNT_KEY);
    if (v === 'guest') return 'guest';
    if (v === 'user' && getToken()) return 'user';
  } catch {
    // storage blocked: start signed out
  }
  return 'anon';
}

function writeKind(kind: AccountKind) {
  try {
    if (kind === 'anon') window.localStorage.removeItem(ACCOUNT_KEY);
    else window.localStorage.setItem(ACCOUNT_KEY, kind);
  } catch {
    // ignore
  }
}

function readGuestIds(): number[] {
  try {
    const raw = window.localStorage.getItem(GUEST_KEY);
    const ids = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(ids) ? ids.filter((n): n is number => typeof n === 'number') : [];
  } catch {
    return [];
  }
}

interface AccountContextValue {
  kind: AccountKind;
  locked: boolean;
  /** Open the sign-in prompt; `reason` names what the user tried to open. */
  promptSignIn: (reason?: string) => void;
  signOut: () => void;
}

const AccountContext = createContext<AccountContextValue | null>(null);

export const AccountProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { dispatch, showToast } = useDemo();
  const [kind, setKind] = useState<AccountKind>(readKind);
  const [prompt, setPrompt] = useState<{ reason?: string } | null>(null);
  const [mode, setMode] = useState<'choose' | 'token'>('choose');
  const [token, setTokenInput] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = useCallback((next: AccountKind) => {
    writeKind(next);
    setKind(next);
    setPrompt(null);
    setMode('choose');
    setTokenInput('');
    setError(null);
  }, []);

  /** Guest ID: create (once) three sample projects for real on the server, in rules-only mode. */
  const continueAsGuest = useCallback(async () => {
    setBusy('guest');
    setError(null);
    try {
      let ids = readGuestIds();
      if (ids.length) {
        const ok = await Promise.all(ids.map((id) => api.project(id).then(() => true).catch(() => false)));
        if (!ok.every(Boolean)) ids = [];
      }
      if (!ids.length) {
        const salon = await api.analyse({ text: SALON_RAW, client_name: 'Priya', business: 'salon', channel: 'whatsapp', mode: 'rules_only' });
        await api.clarify(salon.project.id, SALON_REPLY_RAW, 'rules_only');
        const gym = await api.analyse({ text: GYM_RAW, client_name: 'Rohan', business: 'gym', channel: 'gmail', thread_subject: 'Gym landing page', mode: 'rules_only' });
        const bakery = await api.analyse({ text: GUEST_BAKERY_RAW, client_name: 'Neha', business: 'bakery', channel: 'whatsapp', mode: 'rules_only' });
        ids = [salon.project.id, gym.project.id, bakery.project.id];
        try { window.localStorage.setItem(GUEST_KEY, JSON.stringify(ids)); } catch { /* ignore */ }
        dispatch({ type: 'LINK_PROJECT', clientId: 'cl_priya', projectId: ids[0] });
        dispatch({ type: 'LINK_PROJECT', clientId: 'cl_rohan', projectId: ids[1] });
        dispatch({ type: 'LINK_PROJECT', clientId: 'cl_neha', projectId: ids[2] });
      }
      finish('guest');
      showToast('Guest ID active: sample clients and projects are ready');
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }, [dispatch, finish, showToast]);

  const signInWithToken = useCallback(async () => {
    const t = token.trim();
    if (!t) return;
    setBusy('token');
    setError(null);
    setToken(t);
    try {
      await api.dashboard();
      finish('user');
      showToast('Signed in');
    } catch (e) {
      setToken(null);
      setError(e instanceof ApiError && e.status === 401 ? 'That access token was not accepted.' : errorMessage(e));
    } finally {
      setBusy(null);
    }
  }, [token, finish, showToast]);

  const signOut = useCallback(() => {
    setToken(null);
    finish('anon');
    showToast('Signed out. Your own briefs stay available.');
  }, [finish, showToast]);

  const promptSignIn = useCallback((reason?: string) => {
    setError(null);
    setMode('choose');
    setPrompt({ reason });
  }, []);

  const value = useMemo(() => ({ kind, locked: kind === 'anon', promptSignIn, signOut }), [kind, promptSignIn, signOut]);

  return (
    <AccountContext.Provider value={value}>
      {children}
      <Modal open={!!prompt} title={prompt?.reason ? `Sign in to open ${prompt.reason}` : 'Sign in'} onClose={() => !busy && setPrompt(null)}>
        <div className="stack-4 signin">
          <p className="muted">
            Without signing in you can analyse a message, review the brief, generate questions and follow up on replies.
            Client management, the dashboard, scope checks, the brief document and settings need an account.
          </p>
          {mode === 'choose' ? (
            <div className="signin-options">
              <button type="button" className="signin-option is-primary" disabled={!!busy} onClick={continueAsGuest}>
                <span className="signin-icon"><UserIcon /></span>
                <span className="stack-1">
                  <strong>{busy === 'guest' ? 'Preparing guest data…' : 'Continue with a guest ID'}</strong>
                  <span className="subtle">Unlocks everything, with three sample clients analysed on the server.</span>
                </span>
                <ArrowRightIcon />
              </button>
              <button type="button" className="signin-option" disabled={!!busy} onClick={() => setMode('token')}>
                <span className="signin-icon"><LockIcon /></span>
                <span className="stack-1">
                  <strong>Log in</strong>
                  <span className="subtle">With a BriefReady access token from your server admin.</span>
                </span>
                <ArrowRightIcon />
              </button>
            </div>
          ) : (
            <form className="stack-3" onSubmit={(e) => { e.preventDefault(); signInWithToken(); }}>
              <Input id="signin-token" label="Access token" type="password" autoComplete="off" value={token}
                onChange={(e) => setTokenInput(e.target.value)}
                hint="Created with: python -m app.cli create-user “Your name” (server token mode)." />
              <div className="row">
                <Button type="submit" variant="primary" disabled={!!busy || !token.trim()}>{busy === 'token' ? 'Checking…' : 'Log in'}</Button>
                <Button variant="ghost" onClick={() => setMode('choose')}>Back</Button>
              </div>
            </form>
          )}
          {error && <p role="alert" style={{ color: 'var(--missing)' }}>{error}</p>}
        </div>
      </Modal>
    </AccountContext.Provider>
  );
};

export function useAccount(): AccountContextValue {
  const ctx = useContext(AccountContext);
  if (!ctx) throw new Error('useAccount must be used inside AccountProvider');
  return ctx;
}
