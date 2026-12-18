import React, { useCallback, useEffect, useState } from 'react';
import { api, errorMessage } from '../api/client';
import type { GmailConnectionStatus, GmailMessage, InboxNotifications } from '../types/api';
import { Badge } from './Badge';
import { Banner } from './Banner';
import { Button } from './Button';
import { Card } from './Card';
import { Textarea } from './Field';
import type { GmailSendResult } from '../types/api';
import { Modal } from './Modal';
import { copyText } from '../lib/text';

const JUDGE_DEMO_EMAIL = 'demohacks18@gmail.com';
const JUDGE_DEMO_PASSWORD = 'santacruz1234';

export const GmailDemoAccountButton: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyCredentials = async () => {
    const ok = await copyText(`Email: ${JUDGE_DEMO_EMAIL}\nPassword: ${JUDGE_DEMO_PASSWORD}`);
    setCopied(ok);
  };

  return <>
    <Button size="sm" onClick={() => { setOpen(true); setCopied(false); }}>Judge demo account</Button>
    <Modal open={open} title="Gmail demo account" onClose={() => setOpen(false)} footer={
      <>
        <Button variant="primary" onClick={() => void copyCredentials()}>{copied ? 'Copied' : 'Copy credentials'}</Button>
        <Button onClick={() => setOpen(false)}>Close</Button>
      </>
    }>
      <div className="stack-3">
        <p className="subtle">Use this Google account when the Gmail sign-in page opens for the judge demo.</p>
        <div className="inspector-card stack-2">
          <div><span className="section-label">Email</span><p className="strong mono">{JUDGE_DEMO_EMAIL}</p></div>
          <div><span className="section-label">Password</span><p className="strong mono">{JUDGE_DEMO_PASSWORD}</p></div>
        </div>
        <Banner tone="warning">Anyone who can access this app can view these credentials. Keep this account limited to demo data and rotate its password after judging.</Banner>
      </div>
    </Modal>
  </>;
};

export const GmailReplyAction: React.FC<{ message: GmailMessage; onSent: () => void }> = ({ message, onSent }) => {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useState('');
  const [result, setResult] = useState<GmailSendResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const doSend = async () => {
    if (!body.trim()) return;
    setBusy(true); setError(null);
    try {
      const key = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const sent = await api.gmailReply(message.id, body, key);
      setResult(sent);
      if (sent.status === 'sent') onSent();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };
  const decide = async (choice: 'ALLOW_ONCE' | 'DENY_ONCE') => {
    if (!result) return;
    setBusy(true); setError(null);
    try {
      const next = await api.gmailResolveSend(result.id, choice);
      setResult(next);
      if (next.status === 'sent') onSent();
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(false); }
  };
  return (
    <div className="stack-2">
      {message.direction === 'inbound' && !open && <Button size="sm" onClick={() => setOpen(true)}>Reply to {message.sender}</Button>}
      {open && message.direction === 'inbound' && result?.status !== 'sent' && result?.status !== 'unknown' && result?.error_code !== 'GOOGLE_ACTION_DENIED' && (
        <div className="stack-2">
          <div><span className="section-label">To</span><p className="strong">{message.sender}</p></div>
          <div><span className="section-label">Subject</span><p className="strong">{message.subject.toLowerCase().startsWith('re:') ? message.subject : `Re: ${message.subject}`}</p></div>
          <Textarea id={`gmail-reply-${message.id}`} label="Reply preview" value={body} onChange={(e) => setBody(e.target.value)} rows={5} maxLength={8000} placeholder="Write the reply that will be sent to this email address…" />
          <pre className="subtle" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', font: 'inherit', margin: 0 }}>{body || 'Your reply will appear here as you type.'}</pre>
          {error && <Banner tone="danger">{error}</Banner>}
          <div className="row">
            <Button variant="primary" disabled={busy || !body.trim()} onClick={doSend}>
              {busy ? 'Sending…' : `Send email to ${message.sender}`}
            </Button>
            <Button disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </div>
      )}
      {result?.requires_google_approval && result.google_approval && (
        <Card className="stack-2">
          <strong>Google asks you to confirm this Gmail action</strong>
          <p>{result.google_approval.question}</p>
          <p className="subtle" style={{ whiteSpace: 'pre-wrap' }}>{result.google_approval.message}</p>
          <div className="row">
            {result.google_approval.options.map((option) => (
              <Button key={option.value} variant={option.value === 'ALLOW_ONCE' ? 'primary' : 'secondary'} disabled={busy} onClick={() => decide(option.value)}>
                {busy ? 'Working…' : option.label}
              </Button>
            ))}
          </div>
        </Card>
      )}
      {result?.status === 'sent' && <Banner tone="info">Email sent to {result.recipient}.</Banner>}
      {result?.status === 'unknown' && <Banner tone="warning">Google's response was unclear. Check the Gmail thread before trying again, to avoid a duplicate.</Banner>}
      {result?.status === 'failed' && (result.error_code === 'GOOGLE_ACTION_DENIED'
        ? <Banner tone="danger">Google's Gmail approval was denied. BriefReady stopped this send and will not retry it.</Banner>
        : <Banner tone="danger">The email was not sent. Review access or edit the reply and try again.</Banner>)}
    </div>
  );
};

export const GmailIntegrationPanel: React.FC<{ showMessages?: boolean }> = ({ showMessages = false }) => {
  const [status, setStatus] = useState<GmailConnectionStatus | null>(null);
  const [messages, setMessages] = useState<GmailMessage[]>([]);
  const [notifications, setNotifications] = useState<InboxNotifications | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<'connect' | 'sync' | 'disconnect' | null>(null);

  const refresh = useCallback(async () => {
    const next = await api.gmailStatus();
    setStatus(next);
    if (next.connected && showMessages) {
      const [mail, alerts] = await Promise.all([api.gmailMessages(), api.gmailNotifications(false)]);
      setMessages(mail); setNotifications(alerts);
    }
  }, [showMessages]);

  useEffect(() => {
    let live = true;
    api.gmailStatus().then(async (next) => {
      if (!live) return;
      setStatus(next);
      if (next.connected && showMessages) {
        const [mail, alerts] = await Promise.all([api.gmailMessages(), api.gmailNotifications(false)]);
        if (!live) return;
        setMessages(mail); setNotifications(alerts);
      }
    }).catch((err) => { if (live) setError(errorMessage(err)); });
    const callback = new URLSearchParams(window.location.search).get('gmail');
    if (callback === 'connected') {
      setNotice('Gmail connected. Sync to load recent inbox messages.');
      window.history.replaceState({}, '', `${window.location.pathname}${window.location.hash}`);
    }
    else if (callback && callback !== 'connected') setError(callback === 'denied' ? 'Google authorization was cancelled.' : 'Gmail connection did not complete. Check OAuth setup and try again.');
    return () => { live = false; };
  }, [showMessages]);

  useEffect(() => {
    if (!showMessages || !status?.connected) return;
    const timer = window.setInterval(() => {
      Promise.all([api.gmailMessages(), api.gmailNotifications(false)])
        .then(([mail, alerts]) => { setMessages(mail); setNotifications(alerts); })
        .catch(() => { /* Keep the last inbox snapshot visible during brief network issues. */ });
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [showMessages, status?.connected]);

  const connect = async () => {
    setBusy('connect'); setError(null);
    try {
      const result = await api.gmailConnect();
      window.location.assign(result.authorization_url);
    } catch (err) { setError(errorMessage(err)); setBusy(null); }
  };

  const sync = async () => {
    setBusy('sync'); setError(null); setNotice(null);
    try {
      const result = await api.gmailSync();
      await refresh();
      setNotice(result.filter_keywords?.length
        ? `Filtered sync complete: ${result.messages_added} matching message${result.messages_added === 1 ? '' : 's'} added. Terms: ${result.filter_keywords.join(', ')}.`
        : 'The backend is still running old sync code. Restart it before syncing again to apply keyword filtering.');
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(null); }
  };

  const disconnect = async () => {
    setBusy('disconnect'); setError(null);
    try {
      setStatus(await api.gmailDisconnect());
      setMessages([]);
      setNotice('Gmail disconnected. Saved inbox messages remain in BriefReady.');
    } catch (err) { setError(errorMessage(err)); }
    finally { setBusy(null); }
  };

  return (
    <Card className="stack-3">
      <div className="row-between">
        <div className="row">
          <h3>Gmail</h3>
          <Badge tone="neutral">Google MCP</Badge>
        </div>
        <Badge tone={status?.connected ? 'confirmed' : status?.status === 'needs_reauth' ? 'unclear' : 'missing'}>
          {status?.status === 'needs_reauth' ? 'Reconnect required' : status?.connected ? 'Connected' : 'Disconnected'}
        </Badge>
      </div>
      {error && <Banner tone="danger">{error}</Banner>}
      {notice && <Banner tone="info">{notice}</Banner>}
      <p className="subtle">
        {status?.account_email ?? 'Connect a Google account to read recent inbox messages inside BriefReady.'}
      </p>
      {!status?.configured && (
        <Banner tone="warning">Add the Google OAuth client and token encryption key to <code>backend/.env</code>. See <code>backend/.env.example</code>.</Banner>
      )}
      <div className="row">
        {status?.connected ? (
          <>
            <Button variant="primary" disabled={busy !== null} onClick={sync}>
              {busy === 'sync' ? 'Syncing…' : 'Sync Gmail'}
            </Button>
            <Button disabled={busy !== null} onClick={disconnect}>
              {busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}
            </Button>
          </>
        ) : (
          <Button variant="primary" disabled={!status?.configured || busy !== null} onClick={connect}>
            {busy === 'connect' ? 'Opening Google…' : 'Connect Gmail'}
          </Button>
        )}
        <GmailDemoAccountButton />
        {status?.last_sync_at && <span className="subtle">Last sync {new Date(status.last_sync_at).toLocaleString()}</span>}
      </div>
      {showMessages && status?.connected && !status.push_notifications_enabled && (
        <Banner tone="warning">Gmail push is not configured yet. New mail appears after you sync; add Google Cloud Pub/Sub settings for automatic updates.</Banner>
      )}
      {showMessages && status?.connected && (
        <section className="stack-2" aria-label="Synced Gmail messages">
          {!!notifications?.unread_count && <Banner tone="info">{notifications.unread_count} unread email notification{notifications.unread_count === 1 ? '' : 's'} in BriefReady.</Banner>}
          {notifications?.items.filter((item) => !item.read).slice(0, 5).map((item) => (
            <div key={item.id} className="br-card br-card-sm stack-1">
              <strong>{item.title}</strong><span className="subtle">{item.preview}</span>
              <Button size="sm" onClick={async () => {
                await api.markGmailNotificationRead(item.id);
                setNotifications(await api.gmailNotifications(false));
              }}>Mark read</Button>
            </div>
          ))}
          <div className="row-between"><h4>Recent messages</h4><span className="subtle">Only sent and received messages matching your project settings</span></div>
          {messages.length === 0 ? <p className="subtle">No synced Gmail messages yet. Choose Sync Gmail.</p> : messages.map((message) => (
            <details key={message.id} className="br-card br-card-sm">
              <summary style={{ cursor: 'pointer' }}>
                <span className="row-between">
                  <span className="stack-1"><strong>{message.subject || '(no subject)'}</strong><span className="subtle">{message.sender} · {message.received_at ? new Date(message.received_at).toLocaleString() : ''}</span></span>
                  {message.is_unread && <Badge tone="violet">Unread</Badge>}
                </span>
                <span className="subtle">{message.snippet}</span>
              </summary>
              <div className="stack-3" style={{ marginTop: 12 }}>
                <div className="divider" />
                <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', font: 'inherit', margin: 0 }}>{message.body_text || message.snippet}</pre>
                <GmailReplyAction message={message} onSent={() => { void refresh(); }} />
                {message.gmail_url && <p><a href={message.gmail_url} target="_blank" rel="noreferrer">Open in Gmail</a></p>}
              </div>
            </details>
          ))}
        </section>
      )}
    </Card>
  );
};
