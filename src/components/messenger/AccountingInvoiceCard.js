import React, { useEffect, useRef, useState } from 'react';
import DocumentActions from './DocumentActions';
import { invoiceSkin, metalCard, metalWell, primaryKey } from '../../lib/invoiceSkin.mjs';
import WeekComparison from './WeekComparison';
import { invoiceDocument } from '../../lib/accountingDocument.mjs';
import { clubDataHref, invoiceComparison } from '../../lib/invoiceDisplay.mjs';
import { cashierInvoiceDisplay, correctionInvoiceDisplay, creditChangeInvoiceDisplay, weeklyClubStatementRows, weeklyInvoiceCalculation,
    INVOICE_TONES, canMarkInvoicePaid, invoiceQuestionHref, formatInvoiceAmount, formatInvoiceChips, invoiceAwaitingLabel, invoiceConfirmLabel,
    invoiceCopySummary, invoiceDueLabel, invoiceHeadline, invoiceHeadlineAmount, invoicePromoOffsetSummary, invoiceViewerHeadline, invoiceReceiptLine, invoiceRowFromMeta, invoiceStatusDisplay, invoiceWeekLabel,
    isAwaitingConfirmation, isPayableInvoiceMeta } from '../../lib/accountingMessage.mjs';

const periodDay = value => { const time = Date.parse(value); return Number.isFinite(time) ? new Date(time).toLocaleDateString('en-US', { timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', year: 'numeric' }) : 'Unavailable'; };
const amount = value => value !== null && value !== undefined && Number.isFinite(Number(value))
    ? Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : 'Not Available';

// A status pill in the invoice's own words: chrome white Paid, ice blue Unpaid and
// Partially Paid, red Overdue and Disputed, grey Cancelled and Nothing Owed.
export function InvoiceStatusPill({ row, label = null }) {
    const status = invoiceStatusDisplay(row);
    const color = INVOICE_TONES[status.tone] || INVOICE_TONES.muted;
    return <span data-invoice-status={status.key} style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 999, fontSize: 12, fontWeight: 700,
        lineHeight: 1.6, whiteSpace: 'nowrap', color, background: `${color}1f`, border: `1px solid ${color}66` }}>{label || status.label}</span>;
}

// Two taps, same spot: Mark As Paid, then Confirm <amount> Received From <payer>.
// onConfirm owns the request; a rejected promise carries a plain-words message
// and `retry` when the same request can safely be sent again.
export function MarkPaidControl({ theme: C, label = 'Mark As Paid', confirmLabel, onConfirm, disabled = false, block = false }) {
    const [armed, setArmed] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const mounted = useRef(true);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    const primary = { ...primaryKey(C), padding: '10px 14px', fontSize: 14,
        cursor: disabled || busy ? 'default' : 'pointer', opacity: disabled || busy ? 0.6 : 1, width: block ? '100%' : undefined,
        maxWidth: '100%', whiteSpace: 'normal', textAlign: 'center', lineHeight: 1.3 };
    const confirm = async () => {
        setBusy(true); setError('');
        try { await onConfirm(); if (mounted.current) setArmed(false); }
        catch (failure) {
            if (!mounted.current) return;
            setError(failure?.message || 'This Invoice Could Not Be Marked Paid.');
            if (!failure?.retry) setArmed(false);
        } finally { if (mounted.current) setBusy(false); }
    };
    return <div style={{ display: 'flex', flexDirection: 'column', alignItems: block ? 'stretch' : 'flex-end', gap: 6, minWidth: 0 }}>
        {armed ? <>
            <button type="button" data-invoice-action="confirm" style={primary} disabled={disabled || busy} onClick={confirm}>{busy ? 'Marking Paid...' : confirmLabel}</button>
            <button type="button" style={{ background: 'transparent', border: 'none', color: C.textSec, fontSize: 12, padding: 2, cursor: 'pointer' }} disabled={busy} onClick={() => { setArmed(false); setError(''); }}>Cancel</button>
            <span style={{ fontSize: 11, color: C.textSec, textAlign: block ? 'center' : 'right' }}>Records The Payment Only. No Chips Move.</span>
        </> : <button type="button" data-invoice-action="mark-paid" style={primary} disabled={disabled} onClick={() => { setError(''); setArmed(true); }}>{label}</button>}
        {error && <p role="alert" style={{ margin: 0, fontSize: 12, lineHeight: 1.4, color: INVOICE_TONES.danger, textAlign: block ? 'left' : 'right' }}>{error}</p>}
    </div>;
}

// Ask opens the invoice's own conversation with that line already written in the
// message box. Nothing is sent until the reader sends it.
export function InvoiceCalculation({ lines, theme: C, open = false, invoiceId = null }) {
    return <details open={open} style={{ marginTop: 12 }}>
        <summary style={{ cursor: 'pointer', color: C.blue, fontSize: 13 }}>How This Was Calculated</summary>
        <dl style={{ margin: '6px 0 0' }}>{lines.map(line => <div key={line.label} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '7px 0', borderBottom: `1px solid ${C.border}`, fontSize: 13 }}>
            <dt style={{ color: C.textSec }}>{line.label}{invoiceQuestionHref(invoiceId) && <> <a data-ask-line={line.label} aria-label={`Ask About ${line.label}`}
                href={invoiceQuestionHref(invoiceId, null, `My Question Is About ${line.label} (${formatInvoiceAmount(line.amount)}): `)} style={{ color: C.blue, fontSize: 12, marginLeft: 4 }}>Ask</a></>}</dt><dd style={{ margin: 0, fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{formatInvoiceAmount(line.amount)}</dd>
        </div>)}</dl>
    </details>;
}

// The payable invoice (weekly union settlement or agent wallet top-up),
// written so the reader sees who owes whom, how much, for which week and by
// when before anything else. `row` is the live receivables row, or the
// message-only fallback while the live status loads or is unavailable.
export function PayableInvoiceView({ row, theme, variant = 'overview', fullWidth = false, notice = false, content = '', live = null, onMarkPaid = null, renderReceipts = null, renderReport = null }) {
    const [copied, setCopied] = useState(false);
    if (!row) return null;
    const C = invoiceSkin(theme);
    const viewerHeadline = invoiceViewerHeadline(row);
    const headline = invoiceHeadline(row);
    const week = invoiceWeekLabel(row.period_start, row.period_end);
    const due = invoiceDueLabel(row.due_at);
    const loading = live?.state === 'loading';
    const unavailable = live?.state === 'error';
    const known = row.paid !== null && row.paid !== undefined && row.remaining !== null && row.remaining !== undefined;
    const calculation = weeklyInvoiceCalculation(row);
    const promoOffsets = invoicePromoOffsetSummary(row);
    const copyText = invoiceCopySummary(row);
    const details = Array.isArray(row.details) ? row.details : [];
    const receipts = Array.isArray(row.receipts) ? row.receipts : [];
    const fact = { display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: 12, alignItems: 'center', padding: '7px 0', borderBottom: `1px solid ${C.border}`, fontSize: 13 };
    const quiet = { color: C.textSec };
    return <article aria-label="Accounting Invoice" data-document-design={variant} data-invoice-id={row.id || undefined}
        style={{ ...metalCard(C), borderTop: variant === 'ledger' ? `3px solid ${C.blue}` : undefined,
            borderRadius: variant === 'ledger' ? 8 : 16, padding: variant === 'compact' ? 14 : 18,
            width: fullWidth ? '100%' : 'min(420px, 75vw)', maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
        <div style={{ fontSize: 11, color: C.blue, fontWeight: 700, letterSpacing: 1 }}>{row.number ? `INVOICE · ${row.number}` : 'INVOICE'}</div>
        <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4 }}>{row.title}</div>
        {headline && <div style={{ fontSize: 14, marginTop: 12, fontWeight: 600 }}>{headline}</div>}
        <div style={{ fontSize: variant === 'compact' ? 24 : 28, fontWeight: 800, fontVariantNumeric: 'tabular-nums', marginTop: headline ? 2 : 12, lineHeight: 1.2 }}>
            {viewerHeadline || <>{formatInvoiceAmount(invoiceHeadlineAmount(row))} <span style={{ fontSize: 13, fontWeight: 600, ...quiet }}>Chips</span></>}
        </div>
        {(promoOffsets.promoCredit > 0 || promoOffsets.promoCarried > 0) && <div data-invoice-promo-offsets="true" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
            {promoOffsets.promoCredit > 0 && <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: `${C.blue}18`, color: C.blue, border: `1px solid ${C.blue}44` }}>
                Promo Credit: {formatInvoiceChips(promoOffsets.promoCredit)}
            </span>}
            {promoOffsets.promoCarried > 0 && <span style={{ fontSize: 12, fontWeight: 600, padding: '2px 8px', borderRadius: 999, background: `${C.blue}18`, color: C.blue, border: `1px solid ${C.blue}44` }}>
                Carried Over: {formatInvoiceChips(promoOffsets.promoCarried)}
            </span>}
        </div>}
        <dl style={{ margin: '12px 0 0' }}>
            <div style={fact}><dt style={quiet}>Week</dt><dd style={{ margin: 0, textAlign: 'right' }}>{week || 'Not Available'}</dd></div>
            <div style={fact}><dt style={quiet}>Due</dt><dd style={{ margin: 0, textAlign: 'right' }}>{due || 'No Due Date'}</dd></div>
            {invoiceStatusDisplay(row).label !== viewerHeadline && <div style={{ ...fact, borderBottom: 'none' }}><dt style={quiet}>Status</dt><dd style={{ margin: 0, textAlign: 'right' }}>
                <InvoiceStatusPill row={row} label={loading && !row.status ? 'Checking Status' : null} /></dd></div>}
        </dl>
        {notice && <p role="status" style={{ fontSize: 12, lineHeight: 1.5, margin: '8px 0 0' }}>Needs Reconciliation · These Posted Amounts Are Not A Certified Settlement.</p>}
        {!calculation && row.purpose && <p style={{ fontSize: 13, lineHeight: 1.5, margin: '10px 0 0', ...quiet }}>{row.purpose}</p>}
        {calculation || details.length > 0 ? <InvoiceCalculation lines={calculation || details} theme={C} open={variant === 'ledger'} invoiceId={row.id} />
            : content ? <details open={variant === 'ledger'} style={{ marginTop: 12 }}>
                <summary style={{ cursor: 'pointer', color: C.blue, fontSize: 13 }}>How This Was Calculated</summary>
                <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12, lineHeight: 1.6, marginTop: 8 }}>{content}</div>
            </details> : null}
        <WeekComparison lines={invoiceComparison(row)} theme={C} />
        {clubDataHref(row.club_id, row.period_start, row.period_end) && <a data-invoice-action="club-data" href={clubDataHref(row.club_id, row.period_start, row.period_end)}
            style={{ display: 'inline-block', marginTop: 10, color: C.blue, fontSize: 13 }}>See The Players And Games Behind These Numbers</a>}
        {known && !viewerHeadline && <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            {[['Paid', row.paid], ['Remaining', row.remaining]].map(([label, value]) => <div key={label} style={{ ...metalWell(C), flex: 1, minWidth: 0, borderRadius: 8, padding: '6px 10px' }}>
                <div style={{ fontSize: 11, ...quiet }}>{label}</div>
                <div style={{ fontSize: 14, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>{formatInvoiceAmount(value)}</div>
            </div>)}
        </div>}
        {typeof onMarkPaid === 'function' && canMarkInvoicePaid(row) && <div style={{ marginTop: 12 }}>
            <MarkPaidControl theme={C} block confirmLabel={invoiceConfirmLabel(row)} onConfirm={onMarkPaid} />
        </div>}
        {known && isAwaitingConfirmation(row) && <p style={{ fontSize: 13, margin: '12px 0 0', fontWeight: 600, color: INVOICE_TONES.warning }}>{invoiceAwaitingLabel(row)}</p>}
        {renderReport && renderReport(row)}
        {renderReceipts ? renderReceipts(row) : receipts.length > 0 && <ul style={{ listStyle: 'none', padding: 0, margin: '12px 0 0' }}>
            {receipts.map((receipt, index) => <li key={index} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 12, padding: '4px 0', ...quiet }}>
                <span>{invoiceReceiptLine(receipt)}</span><span style={{ whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{formatInvoiceChips(receipt.amount)}</span>
            </li>)}
        </ul>}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 8 }}>
            {invoiceQuestionHref(row.id) && <a href={invoiceQuestionHref(row.id)} style={{ color: C.blue }}>Ask About This Invoice</a>}
            {copyText && typeof navigator !== 'undefined' && navigator.clipboard?.writeText && <button type="button" data-invoice-action="copy-summary"
                onClick={() => { navigator.clipboard.writeText(copyText).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }, () => {}); }}
                style={{ background: 'transparent', border: 'none', padding: 0, color: C.textSec, fontSize: 12, cursor: 'pointer' }}>{copied ? 'Copied' : 'Copy Summary'}</button>}
            <DocumentActions theme={C} load={() => invoiceDocument(row)} />
        </div>
        {loading && <p role="status" style={{ fontSize: 12, margin: '10px 0 0', ...quiet }}>Checking Current Payment Status...</p>}
        {unavailable && <p role="status" style={{ fontSize: 12, margin: '10px 0 0' }}>Current Payment Status Unavailable.{' '}
            {typeof live.retry === 'function' && <button type="button" onClick={live.retry} style={{ color: C.blue, background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', fontSize: 12 }}>Retry</button>}</p>}
    </article>;
}

// renderRequestedPayout is supplied by the live messenger (it owns the network
// client); the card itself stays a pure renderer of verified receipt fields.
export default function AccountingInvoiceCard({ meta, content, theme, currentUserId = null, renderRequestedPayout = null, renderPaymentStatus = null, variant = 'overview', fullWidth = false }) {
    const C = invoiceSkin(theme);
    const correction = correctionInvoiceDisplay(meta);
    const credit = creditChangeInvoiceDisplay(meta);
    const weekly = !correction && meta.invoice_type === 'club_weekly_accounting';
    const cashier = cashierInvoiceDisplay(meta);
    // A held cashout is the player's Requested Payout. Its live state and the
    // agent's Accept / Cancel come from the server, never from this metadata.
    const requestedPayout = cashier?.verified && meta.cashier?.event_kind === 'hold' && meta.cashier?.cashout_id
        && typeof renderRequestedPayout === 'function'
        ? { cashoutId: meta.cashier.cashout_id, isPlayer: meta.cashier.player_id === currentUserId } : null;
    if (requestedPayout) cashier.label = requestedPayout.isPlayer ? 'Cashout Requested' : 'Requested Payout';
    // Payable invoices (weekly union settlement, agent wallet top-up) use the
    // plain-language layout. The live messenger supplies the current status
    // and Mark As Paid through renderPaymentStatus; without it the card shows
    // what the message itself carries.
    if (!credit && !correction && !cashier && isPayableInvoiceMeta(meta)) {
        const fallback = invoiceRowFromMeta(meta);
        const notice = meta.status === 'needs_reconciliation';
        if (typeof renderPaymentStatus === 'function') return renderPaymentStatus(meta.invoice_id, fallback, { variant, fullWidth, notice, content });
        return <PayableInvoiceView row={fallback} theme={C} variant={variant} fullWidth={fullWidth} notice={notice} content={content} />;
    }
    const lines = meta.lines || {};
    const rows = credit ? credit.rows : weekly ? [
        ...weeklyClubStatementRows(meta.weekly_club_details, lines.rake_earned),
        ['Rake Received From Union', lines.rake_received],
        ['Rakeback Sent To Super Agents', lines.paid_super_agents],
        ['Rakeback Sent To Agents', lines.paid_agents],
        ['Rakeback Sent To Sub-Agents', lines.paid_sub_agents],
        ['Rakeback Sent To Players', lines.paid_players],
        ['Rakeback Awaiting Role Reconciliation', lines.paid_unclassified],
        ['Direct Payments By Club', lines.total_paid_by_club],
        ['Retained Before Owner Wallet Funding', lines.retained_by_club],
        ['Further Sent By Agents', lines.downstream_redistributed],
    ] : [[correction ? 'Correction amount' : 'Amount', meta.amount]];
    return <article aria-label={credit ? 'Credit Change Record' : correction ? 'Correction Record' : cashier ? 'Cashier Receipt' : weekly ? 'Weekly Club Statement' : 'Accounting Invoice'}
        data-document-design={variant}
        style={{ ...metalCard(C), borderTop: variant === 'ledger' ? `3px solid ${C.blue}` : undefined,
            borderRadius: variant === 'ledger' ? 8 : 16, padding: variant === 'compact' ? 16 : 24,
            width: fullWidth ? '100%' : 'min(420px, 75vw)', maxWidth: '100%', boxSizing: 'border-box' }}>
        <div style={{ fontSize: 11, color: C.blue, fontWeight: 700, letterSpacing: 1, marginBottom: 8 }}>SMARTER.POKER</div>
        <div style={{ fontSize: 17, fontWeight: 700 }}>{credit ? credit.label : correction ? correction.label : cashier ? cashier.label : weekly ? 'Weekly Club Statement' : 'Invoice'}</div>
        {!credit && !correction && meta.invoice_number && <div style={{ marginTop: 6, fontSize: 12, color: C.textSec }}>{meta.invoice_number}</div>}
        {!credit && !cashier && !correction && (lines.period_start || meta.period_start) && <div style={{ fontSize: 12, marginTop: 6, color: C.textSec }}>
            {periodDay(lines.period_start || meta.period_start)} Through {periodDay(Number.isFinite(Date.parse(lines.period_end || meta.period_end)) ? new Date(Date.parse(lines.period_end || meta.period_end) - 1).toISOString() : '')} · Pacific
        </div>}
        {!credit && !correction && meta.status === 'needs_reconciliation' && <p role="status" style={{ fontSize: 12, lineHeight: 1.5 }}>Needs Reconciliation · These Posted Amounts Are Not A Certified Settlement.</p>}
        <dl style={{ margin: '20px 0' }}>
            {rows.map(([label, value]) => <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, padding: '7px 0', borderBottom: `1px solid ${C.border}`, fontSize: 13 }}>
                <dt>{label}</dt><dd style={{ margin: 0, fontSize: variant === 'overview' && rows.length === 1 ? 24 : 15, fontVariantNumeric: 'tabular-nums', fontWeight: 700 }}>{credit ? value : correction ? correction.amount : cashier ? cashier.amount : amount(value)}</dd>
            </div>)}
        </dl>
        <div style={{ fontSize: 12, color: C.textSec }}>{credit ? `Credit capacity · ${credit.status}` : <>Chips · {correction ? correction.status : cashier ? cashier.verified ? cashier.label : 'Details Unavailable' : String(meta.status || 'Status Unavailable').replace(/_/g, ' ')}</>}</div>
        {credit && <p role={credit.verified ? undefined : 'status'} style={{ fontSize: 12, lineHeight: 1.5 }}>{credit.detail}</p>}
        {correction && <p role={correction.verified ? undefined : 'status'} style={{ fontSize: 12, lineHeight: 1.5 }}>{correction.detail}</p>}
        {cashier && !requestedPayout && <p role={cashier.verified ? undefined : 'status'} style={{ fontSize: 12, lineHeight: 1.5 }}>{cashier.detail}</p>}
        {requestedPayout && renderRequestedPayout(requestedPayout.cashoutId)}
        {weekly && <p style={{ fontSize: 12, lineHeight: 1.5 }}>{meta.weekly_club_details?.settlement?.weekly_collection ? 'The weekly result includes club rakeback. Only the invoice balance reflects advances and recorded payments. Open the invoice for the current balance.' : 'Full Weekly Net Summarizes The Week; It Is Not An Additional Payment Request. Open The Invoice For The Current Balance. Unavailable Figures Are Not Zero.'}</p>}
        {weekly && <p style={{ fontSize: 12, lineHeight: 1.5 }}>{lines.note || 'Club Payments Are Counted Once. Further Payments By Agents Are Shown Separately.'}</p>}
        {!credit && !cashier && !correction && <details open={variant === 'ledger'} style={{ marginTop: 20 }}><summary style={{ cursor: 'pointer', color: C.blue, fontSize: 13 }}>{meta.preview ? 'View Statement Details' : 'View Invoice Details'}</summary>
            <div style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 12, lineHeight: 1.6, marginTop: 10 }}>{content}</div>
        </details>}
    </article>;
}
