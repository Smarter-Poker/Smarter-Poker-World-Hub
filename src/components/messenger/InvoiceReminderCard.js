import React from 'react';
import { formatInvoiceChips, invoiceReminderHeading, invoiceReminderHref, invoiceReminderSubheading, invoiceTimeLabel, invoiceWeekLabel,
    INVOICE_TONES } from '../../lib/invoiceDisplay.mjs';

// The 48 hour nudge and 5 day flag sent by fn_send_invoice_reminders. Each
// listed invoice is a link to where it can be reviewed and marked paid. The
// card reads only the message's own list; the live balance stays in
// Outstanding Invoices.
export default function InvoiceReminderCard({ meta, theme: C }) {
    const items = Array.isArray(meta?.items) ? meta.items.slice(0, 50) : [];
    const tone = meta?.stage === 'flag' ? INVOICE_TONES.danger : INVOICE_TONES.warning;
    const total = items.reduce((sum, item) => sum + (Number.isFinite(Number(item?.remaining)) ? Number(item.remaining) : 0), 0);
    return (
        <div data-testid="invoice-reminder-card" style={{ background: C.card, color: C.text, border: `1px solid ${C.border}`, borderLeft: `4px solid ${tone}`,
            borderRadius: 12, padding: 14, width: 'min(340px, 70vw)', maxWidth: '100%', boxSizing: 'border-box' }}>
            <div style={{ fontSize: 15, fontWeight: 700 }}>{invoiceReminderHeading(meta)}</div>
            <div style={{ fontSize: 12, color: C.textSec, marginTop: 2 }}>{invoiceReminderSubheading(meta)}</div>
            {items.map(item => {
                const week = invoiceWeekLabel(item?.period_start, item?.period_end);
                const issued = invoiceTimeLabel(item?.issued_at);
                return (
                    <a key={String(item?.invoice_id || item?.number)} href={invoiceReminderHref(item)} data-invoice-reminder-link={String(item?.invoice_id || '')}
                        style={{ display: 'block', textDecoration: 'none', color: C.text, borderTop: `1px solid ${C.border}`, marginTop: 10, paddingTop: 10 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 13, fontWeight: 600 }}>
                            <span>Invoice {item?.number || 'Not Numbered'}</span>
                            <span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInvoiceChips(item?.remaining)}</span>
                        </div>
                        <div style={{ fontSize: 12, marginTop: 2 }}>{item?.payer_name || 'Payer'} Owes {item?.payee_name || 'Payee'}</div>
                        {week && <div style={{ fontSize: 12, color: C.textSec }}>Week: {week}</div>}
                        {issued && <div style={{ fontSize: 12, color: C.textSec }}>Issued: {issued}</div>}
                        <div style={{ fontSize: 12, color: C.blue || tone, marginTop: 4 }}>Open Invoice</div>
                    </a>
                );
            })}
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, borderTop: `1px solid ${C.border}`, marginTop: 10, paddingTop: 10, fontSize: 13, fontWeight: 700 }}>
                <span>Total Remaining</span><span style={{ fontVariantNumeric: 'tabular-nums' }}>{formatInvoiceChips(total)}</span>
            </div>
        </div>
    );
}
