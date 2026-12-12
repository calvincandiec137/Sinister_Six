import React, { useState } from 'react';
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

/** Project settings + permanent delete. */
export const SettingsModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { ws, update } = useProject();
  const { dispatch, showToast } = useDemo();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  const [channel, setChannel] = useState<ChannelId>(ws.project.channel);
  const [subject, setSubject] = useState(ws.project.thread_subject ?? '');
  const [clientEmail, setClientEmail] = useState(ws.client.contact_email ?? '');
  const [signature, setSignature] = useState(ws.project.signature ?? '');
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <Modal open={open} title="Project settings" onClose={onClose}
      footer={<>
        <Button variant="primary" disabled={!!busy} onClick={() => run('settings', async () => {
          update(await api.patchProject(ws.project.id, { channel, thread_subject: subject, signature, contact_email: clientEmail }));
          showToast('Settings saved');
          onClose();
        })}>{busy === 'settings' ? 'Saving…' : 'Save settings'}</Button>
        <Button onClick={onClose}>Cancel</Button>
      </>}>
      <div className="stack-4">
        <div className="stack-3">
          <Select id="ov-channel" label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as ChannelId)}>
            <option value="whatsapp">WhatsApp</option>
            <option value="gmail">Gmail</option>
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
