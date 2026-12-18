import React, { useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import type { InvoiceDetails as InvoiceForm, InvoiceState } from '../../types/api';
import { useAction } from '../../api/useAsync';
import { useDemo } from '../../store/demoStore';
import { Banner } from '../../components/Banner';
import { Button } from '../../components/Button';
import { ErrorBanner } from '../../components/ErrorBanner';
import { Input, Textarea } from '../../components/Field';
import { LoadingBlock } from '../../components/Layout';
import { ConfirmModal } from '../../components/Modal';
import { useProject } from './context';

const blank = (pid: number): InvoiceForm => ({
  invoice_number: `INV-${new Date().getFullYear()}-${String(pid).padStart(3, '0')}`,
  invoice_date: new Date().toISOString().slice(0, 10), due_date: '', payment_terms: '', currency: 'INR',
  client_address: '', client_email: '', client_phone: '', client_gstin: '', title: '', description: '', deliverables: '', notes: '',
  account_holder: '', bank_name: '', account_number: '', ifsc_code: '', branch_name: '', upi_id: '', payment_instructions: '',
});

const fields: { key: keyof InvoiceForm; label: string; section: string; multiline?: boolean; type?: string }[] = [
  { key: 'invoice_number', label: 'Invoice number', section: 'Invoice information' },
  { key: 'invoice_date', label: 'Invoice date', section: 'Invoice information', type: 'date' },
  { key: 'due_date', label: 'Due date', section: 'Invoice information', type: 'date' },
  { key: 'payment_terms', label: 'Payment terms', section: 'Invoice information', multiline: true },
  { key: 'client_address', label: 'Billing address', section: 'Client billing information', multiline: true },
  { key: 'client_email', label: 'Email', section: 'Client billing information', type: 'email' },
  { key: 'client_phone', label: 'Phone number', section: 'Client billing information' },
  { key: 'client_gstin', label: 'GSTIN (optional)', section: 'Client billing information' },
  { key: 'title', label: 'Invoice title / subject', section: 'Invoice description' },
  { key: 'description', label: 'Description of services', section: 'Invoice description', multiline: true },
  { key: 'deliverables', label: 'Work or deliverables', section: 'Invoice description', multiline: true },
  { key: 'notes', label: 'Additional notes', section: 'Invoice description', multiline: true },
  { key: 'account_holder', label: 'Account holder name', section: 'Payment information' },
  { key: 'bank_name', label: 'Bank name', section: 'Payment information' },
  { key: 'account_number', label: 'Account number', section: 'Payment information' },
  { key: 'ifsc_code', label: 'IFSC code', section: 'Payment information' },
  { key: 'branch_name', label: 'Branch name', section: 'Payment information' },
  { key: 'upi_id', label: 'UPI ID (optional)', section: 'Payment information' },
  { key: 'payment_instructions', label: 'Payment instructions', section: 'Payment information', multiline: true },
];

function money(amount: string | null, currency: string): string {
  if (amount === null) return 'Unavailable';
  const value = Number(amount);
  if (!Number.isFinite(value)) return `${currency} ${amount}`;
  try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value); }
  catch { return `${currency} ${amount}`; }
}

export const InvoiceTab: React.FC = () => {
  const { ws } = useProject();
  const { showToast } = useDemo();
  const { busy, error, run } = useAction();
  const [state, setState] = useState<InvoiceState | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [form, setForm] = useState<InvoiceForm>(() => blank(ws.project.id));
  const [preview, setPreview] = useState(false);
  const [confirmAmount, setConfirmAmount] = useState(false);
  const [editing, setEditing] = useState(true);
  const pid = ws.project.id;

  const load = async () => {
    try {
      const next = await api.invoice(pid);
      setState(next);
      setLoadError(null);
      if (next.invoice) {
        const saved = next.invoice;
        setForm({ ...blank(pid), ...saved.details, invoice_number: saved.invoice_number, currency: saved.currency });
        setEditing(false);
      } else {
        setForm((current) => ({ ...current, invoice_number: current.invoice_number || blank(pid).invoice_number }));
        setEditing(true);
      }
    } catch (e) { setLoadError(e as Error); }
  };
  useEffect(() => { void load(); }, [pid]);

  const change = (key: keyof InvoiceForm, value: string) => setForm((current) => ({ ...current, [key]: value }));
  const save = () => run('save-invoice', async () => {
    const next = state?.invoice ? await api.patchInvoice(pid, form) : await api.createInvoice(pid, form);
    setState(next);
    setEditing(false);
    if (next.invoice) setForm({ ...blank(pid), ...next.invoice.details, invoice_number: next.invoice.invoice_number, currency: next.invoice.currency });
    showToast(state?.invoice ? 'Invoice saved' : 'Invoice created');
  });
  const download = () => run('invoice-pdf', async () => {
    const blob = await api.invoicePdf(pid);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (state?.invoice?.details.client_name ?? state?.client_name ?? 'client').replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
    a.href = url;
    a.download = `Invoice_${state?.invoice?.invoice_number ?? form.invoice_number}_${slug}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  });
  const refreshAmount = () => run('refresh-amount', async () => {
    const next = await api.refreshInvoiceAmount(pid);
    setState(next);
    showToast('Invoice amount updated from the current Proposal');
    setConfirmAmount(false);
  });

  const groups = useMemo(() => [...new Set(fields.map((item) => item.section))], []);
  if (!state) return <><ErrorBanner error={loadError ?? error} />{loadError ? <Button onClick={() => void load()}>Retry</Button> : <LoadingBlock label="Loading invoice builder" cards={2} />}</>;

  const saved = state.invoice;
  const amount = saved?.amount ?? state.current_proposal_amount;
  const previewClient = saved?.details.client_name ?? state.client_name;
  const previewProject = saved?.details.project_name ?? state.project_name;
  const readonly = !!busy || (!!saved && !editing);

  return (
    <div className="stack-4">
      <ErrorBanner error={error} />
      <div className="row-between">
        <div><h2 className="section-label">Invoice builder</h2><p className="subtle">Create a client-ready invoice from this project’s saved Proposal amount.</p></div>
        {saved && <span className="subtle">Invoice {saved.invoice_number} · Proposal revision {saved.proposal_revision}</span>}
      </div>

      {!saved && !state.proposal_available && <Banner tone="warning"><strong>Proposal amount required.</strong> {state.unavailable_reason} Open the Proposal section to generate an estimate before creating this invoice.</Banner>}
      {saved && state.amount_changed && <Banner tone="warning"><strong>The Proposal amount has changed.</strong> This saved invoice remains at {money(saved.amount, saved.currency)}. The current Proposal is {money(state.current_proposal_amount, saved.currency)}. Update the invoice amount only if you want to replace its saved amount and revision.</Banner>}

      <div className="row">
        {!saved ? <Button variant="primary" disabled={readonly || !state.can_create || !form.invoice_number.trim()} onClick={save}>Create Invoice</Button> : editing ? <Button variant="primary" disabled={!!busy} onClick={save}>Save changes</Button> : <Button variant="primary" onClick={() => setEditing(true)}>Edit Invoice</Button>}
        <Button disabled={readonly || !amount} onClick={() => setPreview((value) => !value)}>{preview ? 'Hide Preview' : 'Preview Invoice'}</Button>
        {saved && <Button disabled={readonly} onClick={download}>Download Invoice PDF</Button>}
        {saved && state.amount_changed && <Button variant="secondary" disabled={readonly} onClick={() => setConfirmAmount(true)}>Use current Proposal amount</Button>}
      </div>

      {!saved && state.proposal_available && <section className="br-card stack-2" aria-label="Proposal amount">
        <h3 className="section-label">Final invoice amount</h3>
        <div className="m-val" style={{ fontSize: 24 }}>{money(state.current_proposal_amount, form.currency)}</div>
        <p className="subtle">Read from the saved Proposal on the server. This amount is saved as an invoice snapshot when you create the invoice.</p>
      </section>}

      <section className="br-card stack-3" aria-label="Invoice details">
        <section className="stack-3"><div><h3 className="section-label">Client</h3><p className="strong">{state.client_name}</p><p className="subtle">Name is linked to this project and is not editable here.</p></div></section>
        <div className="grid-2">
          {groups.map((group) => {
            const fullWidth = group === 'Invoice description' || group === 'Payment information';
            return (
              <section key={group} className="stack-3" style={{ gridColumn: fullWidth ? '1 / -1' : undefined }}>
                <h3 className="section-label">{group}</h3>
                {group === 'Invoice information' && <Input id="invoice-currency" label="Currency" value="INR · Indian Rupee (from Proposal)" readOnly />}
                <div className={group === 'Payment information' ? 'grid-2' : 'stack-3'}>
                  {fields.filter((item) => item.section === group).map((item) => item.multiline
                    ? <div key={item.key} style={group === 'Payment information' ? { gridColumn: '1 / -1' } : undefined}><Textarea id={`invoice-${item.key}`} label={item.label} value={form[item.key]} disabled={readonly} onChange={(e) => change(item.key, e.target.value)} /></div>
                    : <Input key={item.key} id={`invoice-${item.key}`} label={item.label} type={item.type ?? 'text'} value={form[item.key]} disabled={readonly} onChange={(e) => change(item.key, e.target.value)} />)}
                </div>
              </section>
            );
          })}
        </div>
      </section>

      {preview && <section className="br-card stack-3" aria-label="Invoice preview">
        <div className="row-between"><h3 className="section-label">Invoice preview</h3><span className="subtle">{form.invoice_number}</span></div>
        <div className="grid-2">
          <div className="stack-1"><strong>{state.freelancer.business_name}</strong><span>{state.freelancer.name}</span><span className="subtle">{state.freelancer.email} · {state.freelancer.phone}</span><span className="subtle">{state.freelancer.address}</span><span className="subtle">GSTIN: {state.freelancer.gstin}</span></div>
          <div className="stack-1"><strong>Bill to: {previewClient}</strong><span>{form.client_address || 'Billing address not provided'}</span><span>{form.client_email}</span><span>{form.client_phone}</span>{form.client_gstin && <span>GSTIN: {form.client_gstin}</span>}</div>
        </div>
        <div className="grid-3"><div><span className="subtle">Invoice date</span><div>{form.invoice_date || '—'}</div></div><div><span className="subtle">Due date</span><div>{form.due_date || '—'}</div></div><div><span className="subtle">Project</span><div>{previewProject}</div></div></div>
        {form.title && <h3>{form.title}</h3>}{form.description && <div className="stack-1"><strong>Services</strong><p>{form.description}</p></div>}{form.deliverables && <div className="stack-1"><strong>Work and deliverables</strong><p>{form.deliverables}</p></div>}
        {form.payment_terms && <div><strong>Payment terms: </strong>{form.payment_terms}</div>}
        <div className="inspector-metric"><span className="m-label">Final invoice amount · Proposal snapshot</span><span className="m-val" style={{ fontSize: 22 }}>{money(amount, saved?.currency ?? form.currency)}</span></div>
        {(form.account_holder || form.bank_name || form.account_number || form.ifsc_code || form.branch_name || form.upi_id || form.payment_instructions) && <div className="stack-1"><strong>Payment information</strong>{[form.account_holder && `Account holder: ${form.account_holder}`, form.bank_name && `Bank: ${form.bank_name}`, form.account_number && `Account: ${form.account_number}`, form.ifsc_code && `IFSC: ${form.ifsc_code}`, form.branch_name && `Branch: ${form.branch_name}`, form.upi_id && `UPI: ${form.upi_id}`, form.payment_instructions].filter(Boolean).map((item, index) => <span key={index}>{item}</span>)}</div>}
        {form.notes && <div><strong>Additional notes</strong><p>{form.notes}</p></div>}
        {!saved && <p className="subtle">Preview uses current form entries. Create the invoice before downloading its saved PDF.</p>}
      </section>}

      <ConfirmModal open={confirmAmount} title="Update the invoice amount?"
        message={`This replaces the saved amount ${saved ? money(saved.amount, saved.currency) : ''} with the current Proposal amount ${money(state.current_proposal_amount, saved?.currency ?? form.currency)} and links the current Proposal revision. Other invoice details stay as entered.`}
        confirmLabel="Update amount" danger={false} onConfirm={refreshAmount} onCancel={() => setConfirmAmount(false)} />
    </div>
  );
};
