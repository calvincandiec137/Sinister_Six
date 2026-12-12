import React from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAction } from '../api/useAsync';
import type { Approval, GmailSendResult } from '../types/api';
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
  sent: { label: 'Sent by Gmail', tone: 'neutral' },
};

/** One approval-queue item. Every send remains an explicit user action. */
export const ApprovalCard: React.FC<{ a: Approval; onChange: () => void; showProject?: boolean }> = ({ a, onChange, showProject }) => {
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const navigate = useNavigate();
  const [sendResult, setSendResult] = React.useState<GmailSendResult | null>(null);
  const restored = restorePlaceholders(a.final_text, { '[NAME_1]': firstName(a.client_name) });
  const st = STATUS[a.status];

  const sendGmail = async () => {
    const result = await run('send', () => api.sendApprovedGmail(a.id));
    if (!result) return;
    setSendResult(result);
    if (result.status === 'sent') {
      showToast(`Email sent to ${result.recipient}`);
      onChange();
    }
  };

  const resolveGoogle = async (choice: 'ALLOW_ONCE' | 'DENY_ONCE') => {
    if (!sendResult) return;
    const result = await run('google-approval', () => api.gmailResolveSend(sendResult.id, choice));
    if (!result) return;
    setSendResult(result);
    if (result.status === 'sent') {
      showToast(`Email sent to ${result.recipient}`);
      onChange();
    }
  };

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
          <div className="email-head">To: {a.recipient || 'Add the client email in project settings'}</div>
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
              <Button size="sm" variant="primary" disabled={!!busy} onClick={() => act('approve', a.channel === 'gmail' ? 'Approved. Review the recipient, then send from BriefReady.' : 'Approved. Copy it and send it yourself.')}>
                {busy === 'approve' ? 'Approving…' : 'Approve'}
              </Button>
              <Button size="sm" disabled={!!busy} onClick={() => act('reject', 'Rejected')}>Reject</Button>
            </>
          )}
          {a.status === 'approved' && (
            <>
              {a.channel === 'gmail' && (
                <Button size="sm" variant="primary" disabled={!!busy} onClick={() => void sendGmail()}>
                  {busy === 'send' ? 'Sending…' : sendResult?.status === 'awaiting_google_approval' ? 'Waiting for Google' : 'Send via Gmail'}
                </Button>
              )}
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
        <p className="subtle">{a.channel === 'gmail' ? 'Review the recipient and message above, then send from BriefReady. Google may ask for a separate one time approval.' : 'Paste the approved message into WhatsApp yourself, then mark it as sent.'}</p>
      )}
      {sendResult?.status === 'awaiting_google_approval' && sendResult.google_approval && (
        <div className="stack-2" role="group" aria-label="Google Gmail send approval">
          <strong>{sendResult.google_approval.question}</strong>
          <p className="subtle">{sendResult.google_approval.message}</p>
          {sendResult.google_approval.options.map((option) => (
            <Button key={option.value} size="sm" variant={option.value === 'ALLOW_ONCE' ? 'primary' : 'secondary'}
              disabled={!!busy} onClick={() => void resolveGoogle(option.value)}>{option.label}</Button>
          ))}
        </div>
      )}
      {sendResult && ['failed', 'unknown'].includes(sendResult.status) && (
        <p role="alert" className="subtle">Gmail send status: {sendResult.status}{sendResult.error_code ? ` (${sendResult.error_code})` : ''}. Confirm the message was not sent before trying again.</p>
      )}
    </Card>
  );
};
