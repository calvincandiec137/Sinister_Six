import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { ChannelId } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input, Select, Textarea } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { useProject } from './context';

function withBriefReadyPrefix(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return 'BriefReady';
  return /^briefready\b/i.test(trimmed) ? trimmed : `BriefReady: ${trimmed}`;
}

/** Project settings + permanent delete. */
export const SettingsModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { ws, update } = useProject();
  const { dispatch, showToast } = useDemo();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  const [channel, setChannel] = useState<ChannelId>('gmail');
  const [subject, setSubject] = useState(withBriefReadyPrefix(ws.project.thread_subject || ws.project.name));
  const [clientEmail, setClientEmail] = useState(ws.client.contact_email || '02noemailid@gmail.com');
  const [signature, setSignature] = useState(ws.project.signature ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [autoSaveNote, setAutoSaveNote] = useState('');
  const timerRef = useRef<number | null>(null);

  const normalizedSubject = withBriefReadyPrefix(subject);
  const hasPendingChanges =
    channel !== ws.project.channel ||
    normalizedSubject !== (ws.project.thread_subject ?? '') ||
    clientEmail !== (ws.client.contact_email ?? '') ||
    signature !== (ws.project.signature ?? '');

  useEffect(() => {
    if (!open || !hasPendingChanges || busy) return;
    setAutoSaveNote('Saving changes in 2s…');
    timerRef.current = window.setTimeout(() => {
      void run('settings', async () => {
        update(await api.patchProject(ws.project.id, {
          channel,
          thread_subject: normalizedSubject,
          signature,
          contact_email: clientEmail,
        }));
        setAutoSaveNote('Saved');
        showToast('Settings saved');
      });
    }, 2000);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [open, hasPendingChanges, busy, channel, normalizedSubject, clientEmail, signature, ws.project.id, update, run, showToast]);

  const saveNow = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    return run('settings', async () => {
      update(await api.patchProject(ws.project.id, {
        channel,
        thread_subject: normalizedSubject,
        signature,
        contact_email: clientEmail,
      }));
      showToast('Settings saved');
      onClose();
    });
  };

  return (
    <Modal open={open} title="Project settings" onClose={onClose}
      footer={<>
        {autoSaveNote && <span className="subtle" style={{ marginRight: 'auto' }}>{busy === 'settings' ? 'Saving…' : autoSaveNote}</span>}
        <Button variant="primary" disabled={!!busy} onClick={saveNow}>
          {busy === 'settings' ? 'Saving…' : 'Save settings'}
        </Button>
        <Button onClick={onClose}>Cancel</Button>
      </>}>
      <div className="stack-4">
        <div className="stack-3">
          <Select id="ov-channel" label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as ChannelId)}>
            <option value="gmail">Gmail</option>
            <option value="whatsapp">WhatsApp</option>
          </Select>
          {channel === 'gmail' && (
            <>
              <Input id="ov-client-email" label="Client email address" value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} placeholder="client@example.com" />
              <Input id="ov-subject" label="Existing thread subject" value={subject} onChange={(e) => setSubject(e.target.value)} hint="Used exactly in Gmail drafts." />
              <Textarea id="ov-signature" label="Email signature" value={signature} rows={3} onChange={(e) => setSignature(e.target.value)} />
            </>
          )}
        </div>

        <div className="divider" />

        <div className="stack-2">
          <span className="section-label">Danger zone</span>
          {!confirmDelete ? (
            <div className="row-between">
              <span className="subtle">Permanently delete this project and all its saved data.</span>
              <Button size="sm" variant="danger" disabled={!!busy} onClick={() => setConfirmDelete(true)}>Delete project</Button>
            </div>
          ) : (
            <div className="br-banner br-banner-danger">
              <span>Delete <strong>{ws.project.name}</strong> permanently? This cannot be undone.</span>
              <div className="row-tight">
                <Button size="sm" variant="danger" disabled={!!busy} onClick={() => run('delete', async () => {
                  await api.deleteProject(ws.project.id);
                  dispatch({ type: 'FORGET_PROJECT', projectId: ws.project.id });
                  showToast(`Deleted "${ws.project.name}"`);
                  onClose();
                  navigate('/dashboard');
                })}>{busy === 'delete' ? 'Deleting…' : 'Confirm delete'}</Button>
                <Button size="sm" variant="ghost" disabled={!!busy} onClick={() => setConfirmDelete(false)}>Keep</Button>
              </div>
            </div>
          )}
        </div>

        <ErrorBanner error={error} />
      </div>
    </Modal>
  );
};
