import React from 'react';
import type { Approval } from '../types/api';
import { LockIcon } from './Icons';

/* ------------------------------------------------------------------ approval status track */
export type ApprovalStage = 'none' | 'draft' | 'pending' | 'approved' | 'sent_manually' | 'sent';

const STAGES: { id: Exclude<ApprovalStage, 'none'>; label: string }[] = [
  { id: 'draft', label: 'Draft' },
  { id: 'pending', label: 'Waiting for your approval' },
  { id: 'approved', label: 'Approved, not sent' },
  { id: 'sent_manually', label: 'Sent by you' },
  { id: 'sent', label: 'Sent by Gmail' },
];

/** Stage shown in the track. A local draft newer than the last submission counts as "draft". */
export function approvalStage(latest: Approval | undefined, hasLocalDraft: boolean, localDraftNewer: boolean): ApprovalStage {
  if (hasLocalDraft && (localDraftNewer || !latest)) return 'draft';
  if (!latest) return hasLocalDraft ? 'draft' : 'none';
  if (latest.status === 'rejected') return hasLocalDraft ? 'draft' : 'none';
  return latest.status;
}

export const StatusTrack: React.FC<{ stage: ApprovalStage; note?: React.ReactNode }> = ({ stage, note }) => {
  const idx = STAGES.findIndex((s) => s.id === stage);
  return (
    <div className="stack-2">
      <ol className="status-track" aria-label="Message status">
        {STAGES.map((s, i) => (
          <li key={s.id} className={i < idx ? 'done' : i === idx ? 'current' : ''} aria-current={i === idx ? 'step' : undefined}>
            {s.label}
          </li>
        ))}
      </ol>
      {note && <span className="subtle">{note}</span>}
    </div>
  );
};

/* ------------------------------------------------------------------ the four agents */
const AGENTS = [
  { name: 'Extractor', does: 'Finds what the client actually said for each of the 12 decisions.', never: 'Never fills gaps with assumptions.' },
  { name: 'Drafter', does: 'Writes the greeting, intro and closing around your questions.', never: 'Never rewrites a question or promises a price or date.' },
  { name: 'Reply Matcher', does: 'Matches the client’s answers to open decisions.', never: 'Never confirms a tentative answer.' },
  { name: 'Scope Guard', does: 'Compares later requests with the confirmed brief.', never: 'Never changes the brief or estimates cost.' },
];
const GATES = ['You review', 'You approve and send', 'You apply'];

export const AgentTrack: React.FC = () => (
  <ol className="agent-track" aria-label="Four agents with human checkpoints" style={{ listStyle: 'none', padding: 0 }}>
    {AGENTS.map((a, i) => (
      <React.Fragment key={a.name}>
        <li className="agent-node">
          <span className="agent-name">{a.name}</span>
          <span className="agent-does">{a.does}</span>
          <span className="agent-never">{a.never}</span>
        </li>
        {i < GATES.length && (
          <li className="agent-gate" aria-label={`Human checkpoint: ${GATES[i]}`}>
            <span className="gate-mark"><LockIcon size={11} /></span>
            <span>{GATES[i]}</span>
          </li>
        )}
      </React.Fragment>
    ))}
  </ol>
);

/* ------------------------------------------------------------------ client-facing frame */
export const DeviceFrame: React.FC<{ channel: 'whatsapp' | 'gmail'; subject?: string | null; to?: string; children: React.ReactNode }> = ({ channel, subject, to, children }) =>
  channel === 'gmail' ? (
    <div className="device mail" aria-label="Email preview">
      <div className="device-bar"><span>To: {to ?? 'client'}</span><span>Gmail</span></div>
      <div className="device-bar" style={{ borderTop: 0 }}><span className="truncate">Subject: {subject || '(set the thread subject in project settings)'}</span></div>
      <div className="device-body"><div className="email-preview" style={{ border: 0, background: 'transparent' }}><div className="email-body" style={{ padding: 0 }}>{children}</div></div></div>
    </div>
  ) : (
    <div className="device" aria-label="WhatsApp preview">
      <div className="device-bar"><span>{to ?? 'Client'}</span><span>WhatsApp</span></div>
      <div className="device-body"><div className="bubble out">{children}</div></div>
    </div>
  );
