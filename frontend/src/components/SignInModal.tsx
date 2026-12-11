import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../store/appStore';
import { Modal } from './ui';

export const SignInModal: React.FC = () => {
  const {
    signInModal,
    closeSignIn,
    signInAsJohnDoe,
    signInWithCredentials,
    createAccount,
    workspace,
  } = useApp();
  const navigate = useNavigate();

  const [mode, setMode] = useState<'signin' | 'create'>('signin');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string; password?: string; form?: string }>({});

  const runPending = (pending: ReturnType<typeof signInAsJohnDoe>) => {
    if (!pending) return;
    if (pending.type === 'navigate' && pending.route) {
      navigate(pending.route);
    } else if (pending.type === 'open_send') {
      const targetId = pending.clientId || workspace.activeClientId;
      if (targetId) navigate(`/project/${targetId}/ask?send=1`);
    } else if (pending.type === 'save_client' && pending.clientId) {
      navigate(`/project/${pending.clientId}/review`);
    }
  };

  const handleJohnDoe = () => {
    const pending = signInAsJohnDoe();
    runPending(pending);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const nextErr: typeof errors = {};
    if (mode === 'create' && !name.trim()) {
      nextErr.name = 'Enter your name.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      nextErr.email = 'Enter a valid email address.';
    }
    if (password.length < 8) {
      nextErr.password = 'Password must be 8 or more characters.';
    }
    if (Object.keys(nextErr).length > 0) {
      setErrors(nextErr);
      return;
    }
    setErrors({});
    if (mode === 'create') {
      const pending = createAccount(name, email, password);
      runPending(pending);
    } else {
      const res = signInWithCredentials(email, password);
      if (!res.ok) {
        setErrors({ form: res.error });
        return;
      }
      runPending(res.pending ?? null);
    }
  };

  return (
    <Modal
      open={signInModal.open}
      title={signInModal.gated ? 'Sign in to continue' : 'Sign in'}
      onClose={closeSignIn}
    >
      <p className="t-secondary" style={{ marginBottom: 16 }}>
        Sign in to send messages and manage your clients. Your analysis is kept.
      </p>

      {mode === 'signin' && (
        <>
          <button
            type="button"
            onClick={handleJohnDoe}
            style={{
              width: '100%',
              height: 72,
              padding: '0 16px',
              background: 'var(--subtle)',
              border: '1px solid var(--navy-dark)',
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              cursor: 'pointer',
              textAlign: 'left',
            }}
          >
            <span
              style={{
                width: 44,
                height: 44,
                background: 'var(--navy-dark)',
                color: 'var(--accent)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: 16,
                flexShrink: 0,
              }}
            >
              JD
            </span>
            <span style={{ flex: 1 }}>
              <span style={{ display: 'block', fontWeight: 700, fontSize: 17 }}>John Doe</span>
              <span className="t-meta" style={{ display: 'block' }}>Freelance web designer</span>
            </span>
            <span style={{ fontWeight: 700, fontSize: 18 }}>→</span>
          </button>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              margin: '18px 0',
              color: 'var(--text-3)',
              fontSize: 14,
            }}
          >
            <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
            <span>or</span>
            <span style={{ flex: 1, height: 1, background: 'var(--border)' }} />
          </div>
        </>
      )}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }} noValidate>
        {mode === 'create' && (
          <div className="field">
            <label className="field__label" htmlFor="auth-name">Name</label>
            <input
              id="auth-name"
              className="input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {errors.name && <span className="field__error">{errors.name}</span>}
          </div>
        )}
        <div className="field">
          <label className="field__label" htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          {errors.email && <span className="field__error">{errors.email}</span>}
        </div>
        <div className="field">
          <label className="field__label" htmlFor="auth-pass">Password</label>
          <input
            id="auth-pass"
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {errors.password && <span className="field__error">{errors.password}</span>}
        </div>
        {errors.form && <div className="field__error">{errors.form}</div>}
        <button type="submit" className="btn btn--main" style={{ width: '100%', marginTop: 4 }}>
          {mode === 'create' ? 'Create account' : 'Sign in'}
        </button>
      </form>

      <div style={{ marginTop: 16, fontSize: 15, textAlign: 'center' }}>
        {mode === 'signin' ? (
          <span>
            New here?{' '}
            <button
              type="button"
              onClick={() => {
                setMode('create');
                setErrors({});
              }}
              style={{ background: 'none', border: 'none', color: 'var(--accent-strong)', fontWeight: 700, cursor: 'pointer', padding: 4 }}
            >
              Create an account
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => {
              setMode('signin');
              setErrors({});
            }}
            style={{ background: 'none', border: 'none', color: 'var(--accent-strong)', fontWeight: 700, cursor: 'pointer', padding: 4 }}
          >
            Back to sign in
          </button>
        )}
      </div>
    </Modal>
  );
};
