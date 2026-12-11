import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Registry } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input } from '../../components/Field';
import { ConfirmModal } from '../../components/Modal';
import { useProject } from './context';

let registryCache: Registry | null = null;

export const ExclusionsEditor: React.FC = () => {
  const { ws, update } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<number | null>(null);
  const [editText, setEditText] = useState('');
  const [deleting, setDeleting] = useState<number | null>(null);
  const [registry, setRegistry] = useState<Registry | null>(registryCache);

  useEffect(() => {
    if (!registryCache) api.registry().then((r) => { registryCache = r; setRegistry(r); }).catch(() => undefined);
  }, []);

  const existing = new Set(ws.exclusions.map((e) => e.text.toLowerCase()));
  const suggestions = (registry?.suggested_exclusions ?? []).filter((s) => !existing.has(s.toLowerCase()));
  const pid = ws.project.id;

  return (
    <div className="stack-3">
      {ws.exclusions.length === 0 && <p className="muted">Nothing is listed as Not Included yet.</p>}
      {ws.exclusions.map((e) => (
        <div key={e.id} className="row-between">
          {editing === e.id ? (
            <div className="row" style={{ flex: 1 }}>
              <Input id={`excl-${e.id}`} label="Edit exclusion" value={editText} onChange={(ev) => setEditText(ev.target.value)} />
              <Button size="sm" variant="primary" disabled={!!busy || !editText.trim()}
                onClick={() => run('edit', async () => { update(await api.editExclusion(pid, e.id, editText)); setEditing(null); showToast('Exclusion updated'); })}>Save</Button>
              <Button size="sm" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          ) : (
            <>
              <span>✕ {e.text} {e.source === 'suggested_default' && <Badge tone="neutral">suggested default</Badge>}</span>
              <div className="row">
                <Button size="sm" onClick={() => { setEditing(e.id); setEditText(e.text); }}>Edit</Button>
                <Button size="sm" variant="danger" onClick={() => setDeleting(e.id)}>Delete</Button>
              </div>
            </>
          )}
        </div>
      ))}
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <Input id="excl-new" label="Add to Not Included" value={text} onChange={(e) => setText(e.target.value)} placeholder="e.g. Content writing" />
        <Button disabled={!!busy || !text.trim()} onClick={() => run('add', async () => { update(await api.addExclusion(pid, text)); setText(''); showToast('Added to Not Included'); })}>Add</Button>
      </div>
      {suggestions.length > 0 && (
        <div className="stack-1">
          <span className="muted" style={{ fontSize: 13 }}>
            Suggested defaults ({registry?.suggested_exclusions_status === 'pending_approval' ? 'starter list, pending approval' : 'approved'}) — only added if you choose:
          </span>
          <div className="row">
            {suggestions.map((s) => (
              <Button key={s} size="sm" disabled={!!busy}
                onClick={() => run('suggest', async () => { update(await api.addExclusion(pid, s, 'suggested_default')); showToast(`Added "${s}"`); })}>+ {s}</Button>
            ))}
          </div>
        </div>
      )}
      <ErrorBanner error={error} />
      <ConfirmModal open={deleting !== null} title="Delete exclusion?" confirmLabel="Delete"
        message="It will no longer appear in the brief. Earlier brief versions keep it."
        onCancel={() => setDeleting(null)}
        onConfirm={() => { const id = deleting!; setDeleting(null); run('del', async () => { update(await api.deleteExclusion(pid, id)); showToast('Exclusion deleted'); }); }} />
    </div>
  );
};
