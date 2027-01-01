import InvoiceReceiptDetails from '../InvoiceReceiptDetails';
import PaymentReport from '../PaymentReport';
import { useEffect, useRef, useState } from 'react';
import { canMarkInvoicePaid, clubSideRow, invoiceQuestionHref, formatInvoiceAmount, invoiceAwaitingLabel, invoiceConfirmLabel, invoiceDueLabel, invoiceHeadline, invoiceHeadlineAmount,
    invoiceViewerHeadline, invoiceRowFromMeta, invoiceStatusDisplay, invoiceWeekLabel, isAwaitingConfirmation, isPayableInvoiceMeta,
    submitMarkPaid } from '../../../lib/invoiceDisplay.mjs';

// A payable invoice (weekly union settlement or agent wallet top-up) in the
// floating dock: who owes whom, how much, which week, when it is due, its live
// status and a two-tap Mark As Paid. Self-contained so the Club Arena dock can
// carry the same file: the caller passes `request(body)`, which resolves
// { ok, status, data } from POST /api/messenger/receivables or rejects when no
// answer arrived. Marking paid records the payment only; no chips move.
export function isDockPayableInvoice(message) {
    const meta = message?.media_metadata || message?.metadata;
    return message?.message_type === 'invoice' && meta?.kind === 'accounting_invoice' && meta?.accounting_verified === true && isPayableInvoiceMeta(meta);
}

export default function DockInvoiceCard({ meta, request, onOpen, conversationId }) {
    const fallback = invoiceRowFromMeta(meta);
    const [live, setLive] = useState(null);
    const [state, setState] = useState('loading');
    const [reload, setReload] = useState(0);
    const [armed, setArmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const pending = useRef(new Map());
    const quiet = useRef(false);
    const mounted = useRef(true);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => {
        if (!meta?.invoice_id) { setState('error'); return undefined; }
        let active = true;
        if (!quiet.current) setState('loading');
        quiet.current = false;
        Promise.resolve().then(() => request({ action: 'status', invoiceId: meta.invoice_id }))
            .then(({ ok, data }) => {
                if (!ok || !data?.success) throw new Error('Unavailable');
                if (!active) return;
                if (!data.payable) { setLive(null); setState('ready'); return; }
                setLive(data.invoice && typeof data.invoice === 'object' ? data.invoice
                    : { ...fallback, paid: data.paid ?? null, remaining: data.remaining ?? null, status: data.status ?? null });
                setState('ready');
            })
            .catch(() => { if (active) setState('error'); });
        return () => { active = false; };
    }, [meta?.invoice_id, reload]);
    const row = clubSideRow(live || fallback);
    if (!row) return null;
    const status = state === 'loading' && !row.status ? { key: 'loading', label: 'Checking Status', tone: 'muted' } : invoiceStatusDisplay(row);
    const viewerHeadline = invoiceViewerHeadline(row);
    const headline = invoiceHeadline(row);
    const week = invoiceWeekLabel(row.period_start, row.period_end);
    const due = invoiceDueLabel(row.due_at);
    const markable = state === 'ready' && live && canMarkInvoicePaid(row);
    const confirm = async () => {
        setBusy(true); setError('');
        try {
            await submitMarkPaid([row], { send: request, pending: pending.current });
            if (!mounted.current) return;
            setArmed(false);
            setLive(current => {
                const base = current || row;
                return { ...base, status: 'paid', paid: Math.round(((Number(base.paid) || 0) + (Number(base.remaining) || 0)) * 100) / 100, remaining: 0, can_mark_paid: false, payment_report: null };
            });
            quiet.current = true; setReload(n => n + 1);
        } catch (failure) {
            if (!mounted.current) return;
            setError(failure?.message || 'This Invoice Could Not Be Marked Paid.');
            if (!failure?.retry) setArmed(false);
            if (failure?.kind === 'conflict') { quiet.current = true; setReload(n => n + 1); }
        } finally { if (mounted.current) setBusy(false); }
    };
    return <div className="dock-invoice" data-invoice-id={row.id || undefined}>
        <div className="dock-invoice-kicker">{row.number ? `INVOICE · ${row.number}` : 'INVOICE'}</div>
        <div className="dock-invoice-title">{row.title}</div>
        {headline && <div className="dock-invoice-headline">{headline}</div>}
        <div className="dock-invoice-amount">{viewerHeadline || <>{formatInvoiceAmount(invoiceHeadlineAmount(row))} <small>Chips</small></>}</div>
        <dl className="dock-invoice-facts">
            <div><dt>Week</dt><dd>{week || 'Not Available'}</dd></div>
            <div><dt>Due</dt><dd>{due || 'No Due Date'}</dd></div>
            {status.label !== viewerHeadline && <div><dt>Status</dt><dd><span className={`dock-invoice-pill dock-invoice-pill-${status.tone}`} data-invoice-status={status.key}>{status.label}</span></dd></div>}
        </dl>
        {row.remaining !== null && row.remaining !== undefined && Number(row.paid) > 0 && Number(row.remaining) > 0 && <div className="dock-invoice-note">Paid {formatInvoiceAmount(row.paid)} · Remaining {formatInvoiceAmount(row.remaining)}</div>}
        <PaymentReport key={`report-${row.id}`} row={row} request={request} onChanged={state === 'ready' && live ? () => { quiet.current = true; setReload(n => n + 1); } : null} />
        <InvoiceReceiptDetails key={row.id} row={row} request={request} onChanged={state === 'ready' && live ? () => setReload(n => n + 1) : null} />
        {markable && (armed ? <div className="dock-invoice-actions">
            <button type="button" className="dock-invoice-primary" data-invoice-action="confirm" disabled={busy} onClick={() => void confirm()}>{busy ? 'Marking Paid...' : invoiceConfirmLabel(row)}</button>
            <button type="button" className="dock-invoice-secondary" disabled={busy} onClick={() => { setArmed(false); setError(''); }}>Cancel</button>
            <div className="dock-invoice-note">Records The Payment Only. No Chips Move.</div>
        </div> : <div className="dock-invoice-actions">
            <button type="button" className="dock-invoice-primary" data-invoice-action="mark-paid" onClick={() => { setError(''); setArmed(true); }}>Mark As Paid</button>
        </div>)}
        {state === 'ready' && live && isAwaitingConfirmation(row) && <div className="dock-invoice-awaiting">{invoiceAwaitingLabel(row)}</div>}
        {error && <div className="dock-invoice-error" role="alert">{error}</div>}
        {state === 'error' && <div className="dock-invoice-note" role="status">Current Payment Status Unavailable. <button type="button" className="dock-invoice-link" onClick={() => setReload(n => n + 1)}>Retry</button></div>}
        {invoiceQuestionHref(row.id, conversationId) && <a className="dock-invoice-open" target="_top" href={'https://smarter.poker' + invoiceQuestionHref(row.id, conversationId)}>Ask About This Invoice</a>}
        <button type="button" className="dock-invoice-open" onClick={onOpen}>Open In Messenger</button>
    </div>;
}
