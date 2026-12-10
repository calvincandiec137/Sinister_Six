import React from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAction } from '../api/useAsync';
import type { Approval } from '../types/api';
import { useDemo } from '../store/demoStore';
import { copyText, formatTime, restorePlaceholders } from '../lib/text';
import { Badge } from './Badge';
import { Button } from './Button';
import { Card } from './Card';
import { ErrorBanner } from './ErrorBanner';
import { ChatIcon, CopyIcon, MailIcon } from './Icons';

export function firstName(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

const STATUS: Record<Approval['status'], { label: string; tone: 'violet' | 'confirmed' | 'missing' | 'neutral' }> = {
  pending: { label: 'Waiting for your approval', tone: 'violet' },
  approved: { label: 'Approved, not sent', tone: 'confirmed' },
  rejected: { label: 'Rejected', tone: 'missing' },
  sent_manually: { label: 'Sent by you', tone: 'neutral' },
};

/** One approval-queue item. Approval and sending are separate; BriefReady never sends. */
export const ApprovalCard: React.FC<{ a: Approval; onChange: () => void; showProject?: boolean }> = ({ a, onChange, showProject }) => {
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const navigate = useNavigate();
  const restored = restorePlaceholders(a.final_text, { '[NAME_1]': firstName(a.client_name) });
  const st = STATUS[a.status];

  const act = async (action: 'approve' | 'reject' | 'mark_sent', msg: string) => {
    const ok = await run(action, () => api.decideApproval(a.id, action));
    if (ok) {
      showToast(msg);
      onChange();
    }
  };

  return (
    <Card compact className="stack-3">
      <div className="row-between">
        <div className="row-tight">
          {showProject && <strong className="strong">{a.project_name ?? `Project ${a.project_id}`}</strong>}
          <Badge tone="neutral">
            {a.channel === 'gmail' ? <MailIcon size={12} /> : <ChatIcon size={12} />}
            {a.channel === 'gmail' ? 'Gmail' : 'WhatsApp'}
          </Badge>
          <Badge tone={st.tone}>{st.label}</Badge>
          {a.edited && <Badge tone="violet">Edited by you</Badge>}
        </div>
        <div className="row-tight">
          <span className="subtle">{formatTime(a.created_at)}</span>
          {showProject && <Button size="sm" onClick={() => navigate(`/projects/${a.project_id}?tab=drafts`)}>Open project</Button>}
        </div>
      </div>
      {a.channel === 'gmail' ? (
        <div className="email-preview">
          <div className="email-head">Subject: {a.subject ?? '(no subject set)'}</div>
          <div className="email-body">{restored}</div>
        </div>
      ) : (
        <div className="bubble out">{restored}</div>
      )}
      <ErrorBanner error={error} />
      {(a.status === 'pending' || a.status === 'approved') && (
        <div className="row-tight">
          {a.status === 'pending' && (
            <>
              <Button size="sm" variant="primary" disabled={!!busy} onClick={() => act('approve', 'Approved. Copy it and send it yourself.')}>
                {busy === 'approve' ? 'Approving…' : 'Approve'}
              </Button>
              <Button size="sm" disabled={!!busy} onClick={() => act('reject', 'Rejected')}>Reject</Button>
            </>
          )}
          {a.status === 'approved' && (
            <>
              <Button size="sm" variant="primary"
                onClick={async () => showToast((await copyText(restored)) ? 'Copied message' : 'Copy failed. Select the text and copy it manually.')}>
                <CopyIcon /> Copy message
              </Button>
              <Button size="sm" disabled={!!busy} onClick={() => act('mark_sent', 'Marked as sent')}>
                {busy === 'mark_sent' ? 'Saving…' : 'I sent it — mark as sent'}
              </Button>
            </>
          )}
        </div>
      )}
      {a.status === 'approved' && (
        <p className="subtle">BriefReady never sends messages. Paste it into {a.channel === 'gmail' ? 'Gmail' : 'WhatsApp'} yourself, then mark it as sent.</p>
      )}
    </Card>
  );
};
