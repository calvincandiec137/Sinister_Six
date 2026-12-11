import React, { useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { ChannelId } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input, Select, Textarea } from '../../components/Field';
import { Modal } from '../../components/Modal';
import { useProject } from './context';

/** Project settings (formerly a card on Overview). Same PATCH /projects/{id} payload. */
export const SettingsModal: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const { ws, update } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [channel, setChannel] = useState<ChannelId>(ws.project.channel);
  const [subject, setSubject] = useState(ws.project.thread_subject ?? '');
  const [signature, setSignature] = useState(ws.project.signature ?? '');

  return (
    <Modal open={open} title="Project settings" onClose={onClose}
      footer={<>
        <Button variant="primary" disabled={!!busy} onClick={() => run('settings', async () => {
          update(await api.patchProject(ws.project.id, { channel, thread_subject: subject, signature }));
          showToast('Settings saved');
          onClose();
        })}>{busy ? 'Saving…' : 'Save settings'}</Button>
        <Button onClick={onClose}>Cancel</Button>
      </>}>
      <div className="stack-3">
        <Select id="ov-channel" label="Channel" value={channel} onChange={(e) => setChannel(e.target.value as ChannelId)}>
          <option value="whatsapp">WhatsApp</option>
          <option value="gmail">Gmail</option>
        </Select>
        {channel === 'gmail' && (
          <>
            <Input id="ov-subject" label="Existing thread subject" value={subject} onChange={(e) => setSubject(e.target.value)} hint="Used exactly in Gmail drafts." />
            <Textarea id="ov-signature" label="Email signature" value={signature} rows={3} onChange={(e) => setSignature(e.target.value)} />
          </>
        )}
        <ErrorBanner error={error} />
      </div>
    </Modal>
  );
};
