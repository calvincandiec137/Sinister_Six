import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAccount } from '../store/account';
import { Button } from './Button';
import { LockIcon } from './Icons';

/** Shown in place of a section that needs an account (guest ID or sign-in). */
export const LockedPanel: React.FC<{ what: string; body?: string }> = ({ what, body }) => {
  const { promptSignIn } = useAccount();
  const navigate = useNavigate();
  return (
    <section className="locked-panel" aria-labelledby="locked-h">
      <span className="locked-icon" aria-hidden="true"><LockIcon size={20} /></span>
      <h2 id="locked-h">{what} needs an account</h2>
      <p className="muted">
        {body ?? 'Use a guest ID to explore it with sample clients, or log in. Reviewing the brief, generating questions and following up on replies work without an account.'}
      </p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <Button variant="primary" onClick={() => promptSignIn(what)}>Use guest ID or log in</Button>
        <Button onClick={() => navigate('/new')}>New brief</Button>
      </div>
    </section>
  );
};

/** Route guard: renders the page for guests and signed-in users, a locked panel otherwise. */
export const RequireAccount: React.FC<{ what: string; children: React.ReactNode }> = ({ what, children }) => {
  const { locked } = useAccount();
  return locked ? <LockedPanel what={what} /> : <>{children}</>;
};
