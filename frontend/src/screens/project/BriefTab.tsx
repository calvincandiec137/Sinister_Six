import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Brief, BriefRow } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { copyText } from '../../lib/text';
import { Badge } from '../../components/Badge';
import { SlotGlyph, statusText } from '../../components/BriefMap';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input } from '../../components/Field';
import { ExclusionsEditor } from './ExclusionsEditor';
import { LoadingBlock } from '../../components/Layout';
import { useProject } from './context';

/** One brief line. Editing confirms a value with the same PATCH /decisions call as before. */
const Row: React.FC<{ r: BriefRow }> = ({ r }) => {
  const { ws, update } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const tbc = r.status !== 'confirmed';
  return (
    <div className="stack-1" style={{ padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
      <div className="row-between" style={{ alignItems: 'flex-start' }}>
        <div className="row-tight" style={{ alignItems: 'flex-start', minWidth: 0, flex: '1 1 300px' }}>
          <span style={{ marginTop: 4 }}><SlotGlyph status={r.status} title={statusText(r.status)} /></span>
          <div className="stack-1" style={{ minWidth: 0 }}>
            <span className="strong" style={{ fontSize: 14 }}>{r.label}</span>
            {!editing && <span className={tbc ? 'subtle' : ''} style={tbc ? undefined : { fontSize: 14.5 }}>{r.value}</span>}
          </div>
        </div>
        <div className="row-tight">
          {r.edited && <Badge tone="violet">Edited by you</Badge>}
          {!editing && <Button size="sm" variant="ghost" onClick={() => { setEditing(true); setValue(tbc ? '' : r.value); }}>Edit</Button>}
        </div>
      </div>
      {editing && (
        <div className="row" style={{ alignItems: 'flex-end', paddingLeft: 22 }}>
          <div style={{ flex: '1 1 260px' }}>
            <Input id={`brief-${r.decision_id}`} label={`Confirmed value for ${r.label}`} value={value} onChange={(e) => setValue(e.target.value)} />
          </div>
          <Button size="sm" variant="primary" disabled={!!busy || !value.trim()}
            onClick={() => run('save', async () => {
              update(await api.updateDecisions(ws.project.id, [{ decision_id: r.decision_id, value: value.trim() }]));
              setEditing(false);
              showToast(`Saved ${r.label}`);
            })}>Save</Button>
          <Button size="sm" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      )}
      <ErrorBanner error={error} />
    </div>
  );
};

/** The brief as a document: confirmed information only; everything else says "To be confirmed". */
export const BriefTab: React.FC = () => {
  const { ws, goTab } = useProject();
  const { showToast } = useDemo();
  const [brief, setBrief] = useState<Brief | null>(null);
  const [err, setErr] = useState<Error | null>(null);

  useEffect(() => {
    api.brief(ws.project.id).then((b) => { setBrief(b); setErr(null); }).catch((e) => setErr(e));
  }, [ws]);

  if (err) return <ErrorBanner error={err} />;
  if (!brief) return <LoadingBlock label="Loading brief" cards={3} />;

  const download = () => {
    const blob = new Blob([brief.markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `brief-${ws.project.name.replace(/\W+/g, '-').toLowerCase()}-v${brief.version}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const section = (title: string, rows: BriefRow[]) => (
    <section className="stack-1" aria-label={title}>
      <h2 className="section-label" style={{ paddingTop: 'var(--sp-4)' }}>{title}</h2>
      {rows.length === 0 ? <p className="subtle">Nothing here yet.</p> : rows.map((r) => <Row key={r.decision_id} r={r} />)}
    </section>
  );

  return (
    <div className="reading stack-4">
      <div className="row-between" style={{ position: 'sticky', top: 0, zIndex: 5, padding: '10px 0', background: 'var(--bg)', borderBottom: '1px solid var(--line)' }}>
        <span className="subtle">Brief v{brief.version} · {brief.summary}</span>
        <div className="row-tight">
          <Button size="sm" onClick={async () => showToast((await copyText(brief.markdown)) ? 'Copied brief (Markdown)' : 'Copy failed. Use Download instead.')}>Copy Markdown</Button>
          <Button size="sm" onClick={download}>Download .md</Button>
          <Button size="sm" variant="ghost" onClick={() => goTab('history')}>Change history</Button>
        </div>
      </div>
      <p className="subtle">
        Only confirmed information appears as a value; everything else says “To be confirmed”. Every change is saved as a new brief
        version on the server. This build has no screen for browsing those versions; the History tab lists every recorded change.
      </p>

      {section('Deliverables', brief.deliverables)}
      {section('Constraints', brief.constraints)}
      {section('Responsibilities', brief.responsibilities)}

      <section className="stack-2" aria-label="Definition of done">
        <h2 className="section-label" style={{ paddingTop: 'var(--sp-4)' }}>Definition of done</h2>
        <p className={brief.definition_of_done === 'To be confirmed' ? 'subtle' : ''}>{brief.definition_of_done}</p>
      </section>

      <section className="stack-2" aria-label="Not included">
        <h2 className="section-label" style={{ paddingTop: 'var(--sp-4)' }}>Not included</h2>
        <ExclusionsEditor />
      </section>

      <section className="stack-2" aria-label="Still to confirm">
        <h2 className="section-label" style={{ paddingTop: 'var(--sp-4)' }}>Still to confirm ({brief.missing.length})</h2>
        {brief.missing.length === 0 ? <p className="subtle">Nothing.</p> : (
          <div className="row-tight">
            {brief.missing.map((m) => (
              <Badge key={m.decision_id} tone={m.status === 'unclear' ? 'unclear' : 'missing'}>{m.label} · {m.priority}</Badge>
            ))}
          </div>
        )}
      </section>

      <section className="stack-2" aria-label="Deliverables checklist">
        <h2 className="section-label" style={{ paddingTop: 'var(--sp-4)' }}>Deliverables checklist</h2>
        {brief.confirmed.length === 0 ? <p className="subtle">None confirmed yet.</p> : (
          <ul className="check-list">
            {brief.confirmed.map((r) => (
              <li key={r.decision_id}><SlotGlyph status="confirmed" size="xs" /><span><strong className="strong">{r.label}:</strong> {r.value}</span></li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
