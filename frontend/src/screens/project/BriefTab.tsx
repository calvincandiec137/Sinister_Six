import React, { useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAction } from '../../api/useAsync';
import type { Brief, BriefRow, QuoteProposal } from '../../types/api';
import { useDemo } from '../../store/demoStore';
import { copyText } from '../../lib/text';
import { Badge } from '../../components/Badge';
import { Banner } from '../../components/Banner';
import { SlotGlyph, statusText } from '../../components/BriefMap';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input, Textarea } from '../../components/Field';
import { Modal } from '../../components/Modal';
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
  const { ws, goTab, reload } = useProject();
  const { showToast } = useDemo();
  const [brief, setBrief] = useState<Brief | null>(null);
  const [err, setErr] = useState<Error | null>(null);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [quoteAmount, setQuoteAmount] = useState('');
  const [validityDays, setValidityDays] = useState('14');
  const [paymentTerms, setPaymentTerms] = useState('50% upfront to start, 50% upon completion');
  const [quoteNotes, setQuoteNotes] = useState('');
  const [quote, setQuote] = useState<QuoteProposal | null>(null);
  const { busy: quoteBusy, error: quoteErr, setError: setQuoteErr, run: runQuote } = useAction();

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

  const openQuoteModal = () => {
    const budgetRow = brief.constraints.find((c) => c.decision_id === 'budget');
    if (!quoteAmount && budgetRow && budgetRow.status === 'confirmed') {
      setQuoteAmount(budgetRow.value);
    }
    setQuote(null);
    setQuoteErr(null);
    setQuoteOpen(true);
  };

  const handleGenerateQuote = () =>
    runQuote('quote', async () => {
      const q = await api.generateQuote(ws.project.id, {
        quoted_amount: quoteAmount.trim() || undefined,
        validity_days: Math.max(1, Math.min(180, Number(validityDays) || 14)),
        payment_terms: paymentTerms.trim() || undefined,
        notes: quoteNotes.trim() || undefined,
      });
      setQuote(q);
      showToast(`Proposal generated from Brief v${q.brief_version}`);
      await reload();
    });

  const downloadQuoteHtml = () => {
    if (!quote) return;
    const blob = new Blob([quote.html], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `proposal-${ws.project.name.replace(/\W+/g, '-').toLowerCase()}-v${quote.brief_version}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printQuotePdf = () => {
    if (!quote) return;
    const win = window.open('', '_blank');
    if (!win) {
      showToast('Pop-up blocked. Use Download .html instead.');
      return;
    }
    win.document.open();
    win.document.write(quote.html);
    win.document.close();
    win.focus();
    window.setTimeout(() => win.print(), 250);
  };

  const section = (title: string, rows: BriefRow[]) => (
    <section className="stack-1" aria-label={title}>
      <h2 className="section-label" style={{ paddingTop: 'var(--sp-4)' }}>{title}</h2>
      {rows.length === 0 ? <p className="subtle">Nothing here yet.</p> : rows.map((r) => <Row key={r.decision_id} r={r} />)}
    </section>
  );

  return (
    <div className="brief-layout">
      <div className="br-card stack-4">
        <div className="row-between" style={{ paddingBottom: 12, borderBottom: '1px solid var(--line)' }}>
          <span className="subtle">Brief v{brief.version} · {brief.summary}</span>
          <div className="row-tight">
            <Button size="sm" variant="primary" onClick={openQuoteModal}>Generate quote</Button>
            <Button size="sm" onClick={async () => showToast((await copyText(brief.markdown)) ? 'Copied brief (Markdown)' : 'Copy failed. Use Download instead.')}>Copy Markdown</Button>
            <Button size="sm" onClick={download}>Download .md</Button>
            <Button size="sm" variant="ghost" onClick={() => goTab('history')}>Change history</Button>
          </div>
        </div>
        <p className="subtle">
          Only confirmed information appears as a value; everything else says “To be confirmed”. Every change is saved as a new brief
          version on the server.
        </p>

        {section('Deliverables', brief.deliverables)}
        {section('Constraints', brief.constraints)}
        {section('Responsibilities', brief.responsibilities)}

        <section className="stack-2" aria-label="Definition of done">
          <h2 className="section-label" style={{ paddingTop: 'var(--sp-3)' }}>Definition of done</h2>
          <p className={brief.definition_of_done === 'To be confirmed' ? 'subtle' : ''}>{brief.definition_of_done}</p>
        </section>

        <section className="stack-2" aria-label="Not included">
          <h2 className="section-label" style={{ paddingTop: 'var(--sp-3)' }}>Not included</h2>
          <ExclusionsEditor />
        </section>
      </div>

      <aside className="stack-4" aria-label="Brief summary">
        <div className="inspector-card">
          <div className="row-between">
            <span className="section-label">Quote & Proposal</span>
            <Badge tone={ws.readiness.ready_to_quote ? 'confirmed' : 'unclear'}>
              {ws.readiness.ready_to_quote ? 'Ready to quote' : 'Open items'}
            </Badge>
          </div>
          <p className="subtle">
            Export a client-ready scope & quote summary locked to <strong>Brief v{brief.version}</strong>, including confirmed items and Not Included boundaries.
          </p>
          <div>
            <Button size="sm" variant="primary" onClick={openQuoteModal}>Generate quote / PDF</Button>
          </div>
        </div>

        <div className="inspector-card">
          <span className="section-label">Still to confirm ({brief.missing.length})</span>
          {brief.missing.length === 0 ? <p className="subtle">Nothing left open.</p> : (
            <div className="row-tight">
              {brief.missing.map((m) => (
                <Badge key={m.decision_id} tone={m.status === 'unclear' ? 'unclear' : 'missing'}>{m.label} · {m.priority}</Badge>
              ))}
            </div>
          )}
        </div>

        <div className="inspector-card">
          <span className="section-label">Deliverables checklist ({brief.confirmed.length})</span>
          {brief.confirmed.length === 0 ? <p className="subtle">None confirmed yet.</p> : (
            <ul className="check-list">
              {brief.confirmed.map((r) => (
                <li key={r.decision_id}><SlotGlyph status="confirmed" size="xs" /><span><strong className="strong">{r.label}:</strong> {r.value}</span></li>
              ))}
            </ul>
          )}
        </div>
      </aside>

      <Modal
        open={quoteOpen}
        title={`Quote & Proposal · Brief v${brief.version}`}
        onClose={() => setQuoteOpen(false)}
        footer={quote ? (
          <>
            <Button variant="primary" onClick={printQuotePdf}>Print / Save PDF</Button>
            <Button onClick={downloadQuoteHtml}>Download .html</Button>
            <Button onClick={async () => showToast((await copyText(quote.markdown)) ? 'Copied proposal (Markdown)' : 'Copy failed')}>Copy Markdown</Button>
            <Button variant="ghost" onClick={() => setQuote(null)}>Edit inputs</Button>
          </>
        ) : (
          <>
            <Button variant="primary" disabled={!!quoteBusy} onClick={handleGenerateQuote}>
              {quoteBusy === 'quote' ? 'Generating…' : 'Generate proposal'}
            </Button>
            <Button onClick={() => setQuoteOpen(false)}>Cancel</Button>
          </>
        )}
      >
        {!quote ? (
          <div className="stack-3">
            {!ws.readiness.ready_to_quote && (
              <Banner tone="warning">
                <span><strong>Not ready to quote yet.</strong> You can still preview a draft proposal; unconfirmed items will be marked To be confirmed.</span>
              </Banner>
            )}
            <div className="grid-2">
              <Input id="q-amount" label="Quoted investment" value={quoteAmount} onChange={(e) => setQuoteAmount(e.target.value)} placeholder="e.g. INR 35,000" />
              <Input id="q-valid" label="Valid for (days)" type="number" min={1} max={180} value={validityDays} onChange={(e) => setValidityDays(e.target.value)} />
            </div>
            <Input id="q-terms" label="Payment terms" value={paymentTerms} onChange={(e) => setPaymentTerms(e.target.value)} />
            <Textarea id="q-notes" label="Additional notes (optional)" rows={3} value={quoteNotes} onChange={(e) => setQuoteNotes(e.target.value)} placeholder="Warranty, handover, or milestone notes…" />
            <ErrorBanner error={quoteErr} />
          </div>
        ) : (
          <div className="stack-3">
            <div className="row-between">
              <span className="subtle">Generated {quote.generated_at} · Valid until {quote.valid_until}</span>
              <Badge tone="violet">Brief v{quote.brief_version}</Badge>
            </div>
            <div className="inspector-metrics">
              <div className="inspector-metric">
                <span className="m-label">Quoted investment</span>
                <span className="m-val">{quote.quoted_amount}</span>
              </div>
              <div className="inspector-metric">
                <span className="m-label">Target timeline</span>
                <span className="m-val">{quote.timeline_target}</span>
              </div>
            </div>
            <div className="quote-box" style={{ maxHeight: 320, overflowY: 'auto' }}>{quote.markdown}</div>
          </div>
        )}
      </Modal>
    </div>
  );
};
