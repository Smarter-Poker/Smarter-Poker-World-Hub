import React, { useEffect, useRef, useState } from 'react';
import { clubSideRow, formatInvoiceAmount, invoiceReceiptLine, paidHistoryDetail, paidHistoryHeadline } from '../../lib/invoiceDisplay.mjs';
import InvoiceReceiptDetails from './InvoiceReceiptDetails';
import { receivablesRequest } from './invoiceReceivablesClient';

export const PAID_HISTORY_PAGE = 25;

function HistoryReceipt({ item, isUnion, onChanged }) {
    const [open, setOpen] = useState(false);
    const [invoice, setInvoice] = useState(null);
    const [failed, setFailed] = useState(false);
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        if (!open) return;
        let active = true;
        setInvoice(null); setFailed(false);
        receivablesRequest({ action: 'status', invoiceId: item.invoice_id }).then(({ ok, data }) => {
            if (!active) return;
            if (!ok || !data?.success || !data.invoice?.receipts?.some(receipt => receipt.receipt_id === item.receipt_id)) throw new Error();
            setInvoice(isUnion ? data.invoice : clubSideRow(data.invoice));
        }).catch(() => { if (active) setFailed(true); });
        return () => { active = false; };
    }, [item.invoice_id, item.receipt_id, open, revision, isUnion]);
    if (!item.receipt_id) return null;
    return <div>
        <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)}
            style={{ background: 'transparent', border: 0, color: 'inherit', cursor: 'pointer', padding: '5px 0', textDecoration: 'underline' }}>
            {open ? 'Hide Receipt Details' : 'Receipt Details'}
        </button>
        {open && (failed ? <span role="alert">Receipt Unavailable. <button type="button" onClick={() => setRevision(n => n + 1)}>Retry</button></span>
            : invoice ? <InvoiceReceiptDetails expanded row={invoice} selectedReceipt={item.receipt_id} request={receivablesRequest}
                onChanged={() => { setRevision(n => n + 1); onChanged(); }} />
            : <span role="status">Loading Receipt...</span>)}
    </div>;
}

// Every Mark As Paid for this workspace, newest first, with who marked it and
// when (Chicago time), so nobody argues later about whether it was paid.
export default function PaidHistory({ clubId, isUnion = false, theme: C, refreshSignal = 0, onChanged = null }) {
    const [open, setOpen] = useState(false);
    const [rows, setRows] = useState([]);
    const [total, setTotal] = useState(null);
    const [cursor, setCursor] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const generation = useRef(0);
    const load = async ({ more = false } = {}) => {
        const ticket = ++generation.current;
        setLoading(true); setError('');
        try {
            const { ok, data } = await receivablesRequest({ action: 'paid_history', clubId, limit: PAID_HISTORY_PAGE, before: more ? cursor : null });
            if (!ok || !data?.success || !Array.isArray(data.rows)) throw new Error('Unavailable');
            if (ticket !== generation.current) return;
            setRows(previous => more ? [...previous, ...data.rows.filter(row => !previous.some(seen => seen.key === row.key))] : data.rows);
            setTotal(Number.isFinite(Number(data.total_count)) ? Number(data.total_count) : null);
            setCursor(data.next_cursor || null);
        } catch {
            if (ticket === generation.current) setError('Paid History Could Not Be Loaded.');
        } finally {
            if (ticket === generation.current) setLoading(false);
        }
    };
    useEffect(() => {
        setRows([]); setTotal(null); setCursor(null);
        if (open) void load();
        return () => { generation.current++; };
    }, [clubId]);
    useEffect(() => { if (open && refreshSignal) void load(); }, [refreshSignal]);
    const toggle = () => { const next = !open; setOpen(next); if (next) void load(); };
    const link = { background: 'transparent', border: 'none', color: C.blue, cursor: 'pointer', fontSize: 13, padding: 4 };
    return <section aria-label="Paid History" data-paid-history="" style={{ padding: '12px 12px 16px', borderBottom: `1px solid ${C.border}`, color: C.text, maxWidth: '100%', boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
        <button type="button" aria-expanded={open} data-paid-history-toggle="" onClick={toggle}
            style={{ display: 'flex', width: '100%', justifyContent: 'space-between', alignItems: 'center', background: 'transparent', border: 'none', color: C.text, padding: 0, cursor: 'pointer', font: 'inherit' }}>
            <span style={{ fontSize: 17, fontWeight: 800 }}>Paid History{total !== null ? ` (${total})` : ''}</span>
            <span style={{ fontSize: 13, color: C.blue }}>{open ? 'Hide' : 'Show'}</span>
        </button>
        {open && <>
            <p style={{ margin: '4px 0 0', fontSize: 12, lineHeight: 1.45, color: C.textSec }}>Every Payment Marked Paid, Newest First, With Who Marked It And When.</p>
            {error && <p role="alert" style={{ margin: '10px 0 0', fontSize: 13 }}>{error} <button type="button" style={link} onClick={() => void load()}>Retry</button></p>}
            {loading && rows.length === 0 && <p role="status" style={{ margin: '10px 0 0', fontSize: 13, color: C.textSec }}>Loading Paid History...</p>}
            {!loading && !error && total === 0 && <p style={{ margin: '10px 0 0', fontSize: 13, color: C.textSec }}>No Payments Have Been Marked Paid Yet.</p>}
            <ul style={{ padding: 0, margin: '8px 0 0' }}>{rows.map(row => <li key={row.key} data-paid-history-row={row.key} style={{ listStyle: 'none', borderTop: `1px solid ${C.border}`, padding: '10px 0' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
                    <strong style={{ fontSize: 14, minWidth: 0, overflowWrap: 'anywhere' }}>{paidHistoryHeadline(row)}</strong>
                    <span style={{ fontSize: 15, fontWeight: 700, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{Number(row.amount) === 0 ? 'Undone' : formatInvoiceAmount(row.amount)}</span>
                </div>
                <div style={{ fontSize: 12, color: C.textSec, marginTop: 3, overflowWrap: 'anywhere' }}>{invoiceReceiptLine(row)}</div>
                {paidHistoryDetail(row) && <div style={{ fontSize: 12, color: C.textSec, marginTop: 2, overflowWrap: 'anywhere' }}>{paidHistoryDetail(row)}</div>}
                <HistoryReceipt item={row} isUnion={isUnion} onChanged={() => { if (onChanged) onChanged(); else void load(); }} />
            </li>)}</ul>
            {cursor && <button type="button" style={{ ...link, marginTop: 6 }} disabled={loading} onClick={() => void load({ more: true })}>{loading ? 'Loading...' : 'Show More'}</button>}
        </>}
    </section>;
}
