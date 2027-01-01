import React, { useEffect, useRef, useState } from 'react';
import { InvoiceCalculation, InvoiceStatusPill, MarkPaidControl } from './AccountingInvoiceCard';
import { INVOICE_TONES, balanceUpdatedLabel, canMarkInvoicePaid, clubDataHref, invoiceComparison, invoiceQuestionHref, formatInvoiceAmount, formatInvoiceChips, invoiceAwaitingLabel, invoiceConfirmLabel,
    invoiceHeadline, invoiceStatusDisplay, invoiceViewerHeadline, invoiceSubline, weeklyInvoiceCalculation, isAwaitingConfirmation, rowsForClub, rowsForWorkspace, submitMarkPaid, sumRemaining } from '../../lib/invoiceDisplay.mjs';
import InvoiceReceiptDetails from './InvoiceReceiptDetails';
import PaymentReport from './PaymentReport';
import WeekComparison from './WeekComparison';
import DocumentActions from './DocumentActions';
import { invoiceDocument } from '../../lib/accountingDocument.mjs';
import PartialInvoicePayment from './PartialInvoicePayment';
import { metalCard } from '../../lib/invoiceSkin.mjs';
import { receivablesRequest } from './invoiceReceivablesClient';

const finite = value => value !== null && value !== undefined && Number.isFinite(Number(value));

function InvoiceRow({ row, theme: C, busy, onMarkPaid, onChanged, settled = false }) {
    const viewerHeadline = invoiceViewerHeadline(row);
    const headline = invoiceHeadline(row) || row.title;
    const calculation = weeklyInvoiceCalculation(row);
    const partial = !settled && finite(row.paid) && Number(row.paid) > 0 && finite(row.owed);
    return <li data-invoice-row={row.id} style={{ ...metalCard(C), listStyle: 'none', borderRadius: 12, padding: 12, marginTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
            <strong style={{ fontSize: 14, minWidth: 0, overflowWrap: 'anywhere' }}>{headline}</strong>
            <span style={{ fontSize: 15, fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{viewerHeadline || formatInvoiceAmount(settled ? row.owed : row.remaining)}</span>
        </div>
        <div style={{ fontSize: 12, color: C.textSec, marginTop: 3, lineHeight: 1.45, overflowWrap: 'anywhere' }}>{[row.title, invoiceSubline(row)].filter(Boolean).join(' · ')}</div>
        {calculation && <InvoiceCalculation lines={calculation} theme={C} invoiceId={row.id} />}
        <WeekComparison lines={invoiceComparison(row)} theme={C} />
        {partial && <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}>Paid {formatInvoiceAmount(row.paid)} Of {formatInvoiceAmount(row.owed)}</div>}
        {!settled && <PaymentReport key={row.id} row={row} request={receivablesRequest} onChanged={busy ? null : onChanged} />}
        <InvoiceReceiptDetails row={row} request={receivablesRequest} onChanged={busy ? null : onChanged} />
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 8 }}>
            {invoiceStatusDisplay(row).label !== viewerHeadline && <InvoiceStatusPill row={row} />}
            {!settled && canMarkInvoicePaid(row) ? <div style={{ marginLeft: 'auto', maxWidth: '100%', display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                <MarkPaidControl theme={C} disabled={busy} confirmLabel={invoiceConfirmLabel(row)} onConfirm={() => onMarkPaid([row])} />
                <PartialInvoicePayment row={row} theme={C} disabled={busy} onChanged={onChanged} />
            </div> : !settled && isAwaitingConfirmation(row) ? <span style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 600, color: INVOICE_TONES.warning, textAlign: 'right' }}>{invoiceAwaitingLabel(row)}</span> : null}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12, marginTop: 8, fontSize: 13 }}>
            {invoiceQuestionHref(row.id) && <a href={invoiceQuestionHref(row.id)} style={{ color: C.blue }}>Ask About This Invoice</a>}
            {clubDataHref(row.club_id, row.period_start, row.period_end) && <a data-invoice-action="club-data" href={clubDataHref(row.club_id, row.period_start, row.period_end)} style={{ color: C.blue }}>Players And Games</a>}
            <DocumentActions theme={C} load={() => invoiceDocument(row)} />
        </div>
    </li>;
}

function Section({ title, total, rows, theme: C, busy, onMarkPaid, onChanged, bulk = false }) {
    const markable = rows.filter(canMarkInvoicePaid);
    return <section aria-label={title} style={{ marginTop: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, minWidth: 0, overflowWrap: 'anywhere' }}>{title}</h3>
            <span style={{ fontSize: 15, fontWeight: 800, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatInvoiceChips(total)}</span>
        </div>
        <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}>{rows.length === 1 ? '1 Open Invoice' : `${rows.length} Open Invoices`}</div>
        {bulk && markable.length > 1 && <div style={{ marginTop: 10 }}>
            <MarkPaidControl theme={C} block disabled={busy} label={`Mark All Paid (${markable.length})`}
                confirmLabel={`Confirm ${markable.length} Invoices Received · ${formatInvoiceChips(sumRemaining(markable))}`} onConfirm={() => onMarkPaid(markable)} />
        </div>}
        <ul style={{ padding: 0, margin: '10px 0 0' }}>{rows.map(row => <InvoiceRow key={row.id} row={row} theme={C} busy={busy} onMarkPaid={onMarkPaid} onChanged={onChanged} />)}</ul>
    </section>;
}

// The Invoices folder's always-visible list of every open invoice for this
// club (or union), all weeks, oldest due first, with one-tap Mark As Paid.
// Marking paid records a payment received outside the app; no chips move.
// From the union Balance Board a club can be picked (clubFilter) so only that
// club's invoices show; onLoaded and onChanged let the folder keep the board
// and Paid History in step with every load and every Mark As Paid.
export default function OutstandingInvoices({ clubId, clubName = '', userId = null, theme: C, clubFilter = null, onClearFilter = null,
    onLoaded = null, onChanged = null, onRefresh = null, refreshSignal = 0 }) {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [refreshed, setRefreshed] = useState('');
    const [busy, setBusy] = useState(false);
    const generation = useRef(0);
    const pending = useRef(new Map());
    const load = async ({ quiet = false } = {}) => {
        const ticket = ++generation.current;
        if (!quiet) setLoading(true);
        setError('');
        try {
            const { ok, data: result } = await receivablesRequest({ action: 'outstanding', clubId });
            if (!ok || !result?.success) throw new Error('Unavailable');
            if (ticket === generation.current) { setData(result); if (onLoaded) onLoaded(result); return true; }
        } catch {
            if (ticket === generation.current) setError('Invoices Could Not Be Loaded.');
        } finally {
            if (ticket === generation.current) setLoading(false);
        }
        return false;
    };
    // Refresh always answers: Refreshing, then the time it finished or the
    // error. It also reloads the inbox, which owns the red count on this tab.
    const refresh = async () => {
        setNotice(''); setRefreshed('');
        if (onRefresh) onRefresh();
        if (await load()) setRefreshed(balanceUpdatedLabel(new Date().toISOString()) || 'Updated');
    };
    useEffect(() => {
        setData(null); setNotice(''); setRefreshed(''); pending.current = new Map();
        void load();
        return () => { generation.current++; };
    }, [clubId, userId]);
    useEffect(() => { if (refreshSignal) void load({ quiet: true }); }, [refreshSignal]);
    const refreshPayments = async message => {
        if (message) setNotice(message);
        await load({ quiet: true });
        if (onChanged) onChanged();
    };
    const markPaid = async rows => {
        setBusy(true); setNotice('');
        try {
            await submitMarkPaid(rows, { send: receivablesRequest, pending: pending.current });
            setNotice(rows.length > 1 ? `${rows.length} Invoices Marked Paid.` : rows[0].number ? `Invoice ${rows[0].number} Marked Paid.` : 'Invoice Marked Paid.');
            await refreshPayments();
        } catch (failure) {
            if (failure?.kind === 'conflict') { setNotice(failure.message); await refreshPayments(); }
            throw failure;
        } finally { setBusy(false); }
    };
    const name = data?.club?.name || clubName || 'This Club';
    const filterId = clubFilter?.id || null;
    const isUnion = data?.club?.is_union === true;
    const owed = rowsForWorkspace(rowsForClub(Array.isArray(data?.owed_to_club) ? data.owed_to_club : [], filterId), isUnion);
    const owes = rowsForWorkspace(rowsForClub(Array.isArray(data?.club_owes) ? data.club_owes : [], filterId), isUnion);
    const paid = rowsForWorkspace(rowsForClub(Array.isArray(data?.recently_paid) ? data.recently_paid : [], filterId), isUnion);
    const payees = [...new Set(owed.map(row => row.payee_name).filter(Boolean))];
    const owedName = data?.club?.is_union && payees.length === 1 ? payees[0] : name;
    const link = { background: 'transparent', border: 'none', color: C.blue, cursor: 'pointer', fontSize: 13, padding: 4 };
    return <section aria-label="Outstanding Invoices" data-outstanding-invoices="" style={{ padding: '12px 12px 16px', borderBottom: `1px solid ${C.border}`, color: C.text, maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Outstanding Invoices</h2>
            <button type="button" style={link} disabled={loading || busy} onClick={() => void refresh()}>{loading && data ? 'Refreshing...' : 'Refresh'}</button>
        </div>
        {refreshed && !error && <p role="status" data-invoices-refreshed="" style={{ margin: '2px 0 0', fontSize: 12, color: C.textSec, textAlign: 'right' }}>{refreshed}</p>}
        <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.45, color: C.textSec }}>Only The Account That Issued An Invoice Can Mark It Paid. Marking It Paid Records The Payment Only; No Chips Move.</p>
        {filterId && <div data-outstanding-filter={filterId} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 10, padding: '6px 10px', border: `1px solid ${C.border}`, borderRadius: 16, background: C.card, boxShadow: C.raised, fontSize: 13 }}>
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>Showing {clubFilter?.name || 'One Club'} Only</span>
            {onClearFilter && <button type="button" style={{ ...link, marginLeft: 'auto' }} onClick={onClearFilter}>Show All Clubs</button>}
        </div>}
        {notice && <p role="status" style={{ margin: '10px 0 0', fontSize: 13, fontWeight: 600 }}>{notice}</p>}
        {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 13 }}>{error} <button type="button" style={link} onClick={() => void load()}>Retry</button></p>}
        {loading && !data && <p role="status" style={{ margin: '10px 0 0', fontSize: 13, color: C.textSec }}>Loading Invoices...</p>}
        {data && owed.length === 0 && owes.length === 0 && <div style={{ marginTop: 14, padding: '14px 12px', ...metalCard(C), borderRadius: 12, textAlign: 'center' }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>No Outstanding Invoices</div>
            <div style={{ fontSize: 12, color: C.textSec, marginTop: 4 }}>Every Invoice For {filterId ? clubFilter?.name || name : name} Is Settled.</div>
        </div>}
        {owed.length > 0 && <Section title={`Owed To ${owedName}`} total={filterId ? sumRemaining(owed) : data?.totals?.owed_to_club ?? sumRemaining(owed)} rows={owed} theme={C} busy={busy} onMarkPaid={markPaid} onChanged={refreshPayments} bulk />}
        {owes.length > 0 && <Section title={`${name} Owes`} total={filterId ? sumRemaining(owes) : data?.totals?.club_owes ?? sumRemaining(owes)} rows={owes} theme={C} busy={busy} onMarkPaid={markPaid} onChanged={refreshPayments} />}
        {paid.length > 0 && <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: 'pointer', color: C.blue, fontSize: 13 }}>Recently Paid ({paid.length})</summary>
            <ul style={{ padding: 0, margin: '6px 0 0' }}>{paid.map(row => <InvoiceRow key={row.id} row={row} theme={C} busy={busy} onMarkPaid={markPaid} onChanged={refreshPayments} settled />)}</ul>
        </details>}
    </section>;
}
