import React from 'react';
import { formatInvoiceChips, invoiceReminderHeading, invoiceReminderHref, invoiceTimeLabel, invoiceWeekLabel,
    INVOICE_TONES } from '../../lib/invoiceDisplay.mjs';

import { invoiceSkin, metalCard } from '../../lib/invoiceSkin.mjs';
import { receivablesRequest } from './invoiceReceivablesClient';

// A reminder identifies the invoices. Its balances were frozen at send time.
export default function InvoiceReminderCard({ meta, theme }) {
    const ids = JSON.stringify([...new Set(meta.items.map(item => item.invoice_id))]);
    const [snapshot, setSnapshot] = React.useState(null);
    const [revision, refresh] = React.useReducer(n => n + 1, 0);
    React.useEffect(() => {
        let active = true;
        const pending = JSON.parse(ids);
        const rows = new Map();
        async function read() {
            while (active && pending.length) {
                const invoiceId = pending.shift();
                try {
                    const { ok, data } = await receivablesRequest({ action: 'status', invoiceId });
                    const row = data?.invoice;
                    if (ok && data?.success && data.payable && row?.id === invoiceId &&
                        Number.isFinite(row.remaining) && row.remaining >= 0 &&
                        (row.status !== 'paid' || row.remaining === 0)) rows.set(invoiceId, row);
                } catch { /* Unverified amounts stay unavailable. */ }
            }
        }
        Promise.all(Array.from({ length: Math.min(3, pending.length) }, read)).then(() => {
            if (active) setSnapshot({ ids, revision, rows });
        });
        window.addEventListener('focus', refresh);
        return () => { active = false; window.removeEventListener('focus', refresh); };
    }, [ids, revision]);
    return <ReminderBalances meta={meta} theme={theme} refresh={refresh}
        rows={snapshot?.ids === ids && snapshot.revision === revision ? snapshot.rows : null} />;
}

export function ReminderBalances({ meta, theme, rows, refresh }) {
    const C = invoiceSkin(theme);
    const items = [...new Map(meta.items.map(item => [item.invoice_id, item])).values()];
    const complete = rows && items.every(item => rows.has(item.invoice_id));
    const total = complete ? items.reduce((sum, item) => sum + Math.round(rows.get(item.invoice_id).remaining * 100), 0) / 100 : null;
    const tone = total === 0 ? C.textSec : meta.stage === 'flag' ? INVOICE_TONES.danger : INVOICE_TONES.warning;
    const unknown = rows ? 'Unavailable' : 'Checking…';
    return (
        <div data-testid="invoice-reminder-card" style={{ ...metalCard(C), borderLeft: `4px solid ${tone}`,
            borderRadius: 12, padding: 14, width: 'min(340px, 70vw)', maxWidth: '100%', boxSizing: 'border-box' }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{total === 0 ? 'Invoices Settled' : invoiceReminderHeading(meta)}</div>
            <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}><button type="button" onClick={refresh} style={{ color: C.blue || C.text, background: 'none', border: 0, padding: 0, cursor: 'pointer' }}>Refresh Balances</button></div>
            {items.map(item => {
                const row = rows?.get(item.invoice_id);
                const week = invoiceWeekLabel(item?.period_start, item?.period_end);
                const issued = invoiceTimeLabel(item?.issued_at);
                return (
                    <a key={String(item?.invoice_id || item?.number)} href={invoiceReminderHref(item)} data-invoice-reminder-link={String(item?.invoice_id || '')}
                        style={{ display: 'block', textDecoration: 'none', color: C.text, borderTop: `1px solid ${C.border}`, marginTop: 10, paddingTop: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, fontWeight: 600 }}>
                            <span style={{ overflowWrap: 'anywhere' }}>Invoice {item?.number || 'Not Numbered'}</span>
                            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{row ? formatInvoiceChips(row.remaining) : unknown}</span>
                        </div>
                        <div style={{ fontSize: 12, marginTop: 2 }}>{item?.payer_name || 'Payer'} {row?.remaining > 0 ? 'Owes' : '→'} {item?.payee_name || 'Payee'}{row?.remaining === 0 && (row.status === 'paid' ? ' · Paid' : ' · Settled')}</div>
                        {week && <div style={{ fontSize: 12, color: C.textSec }}>Week: {week}</div>}
                        {issued && <div style={{ fontSize: 12, color: C.textSec }}>Issued: {issued}</div>}
                        <div style={{ fontSize: 12, color: C.blue || tone, marginTop: 4 }}>Open Invoice</div>
                    </a>
                );
            })}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, borderTop: `1px solid ${C.border}`, marginTop: 10, paddingTop: 10, fontSize: 13, fontWeight: 700 }}>
                <span>Total Remaining</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{complete ? formatInvoiceChips(total) : unknown}</span>
            </div>
        </div>
    );
}
