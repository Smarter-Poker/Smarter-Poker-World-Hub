import React, { useRef, useState } from 'react';
import { canMarkInvoicePaid, formatInvoiceChips } from '../../lib/invoiceDisplay.mjs';
import { metalKey, metalWell } from '../../lib/invoiceSkin.mjs';
import { receivablesRequest } from './invoiceReceivablesClient';

export default function PartialInvoicePayment({ row, disabled, onChanged, theme = {} }) {
    const [open, setOpen] = useState(false);
    const [amount, setAmount] = useState('');
    const [reference, setReference] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const pending = useRef(null);
    const sending = useRef(false);
    if (!canMarkInvoicePaid(row)) return null;
    const chips = Number(amount);
    const valid = /^\d+(\.\d{1,2})?$/.test(amount) && chips > 0 && chips < Number(row.remaining) && reference.trim().length > 0;
    const record = async event => {
        event.preventDefault();
        if (sending.current || disabled || (!valid && !pending.current)) return;
        sending.current = true;
        setBusy(true);
        setError('');
        try {
            const item = pending.current ||= { invoice_id: row.id, operation_id: globalThis.crypto.randomUUID(),
                amount: chips, expected_remaining: Number(row.remaining), reference: reference.trim() };
            const answer = await receivablesRequest({ action: 'record', payments: [item] });
            if (!answer.ok) {
                if (answer.status < 500) pending.current = null;
                if (answer.status === 409) await onChanged();
                throw new Error(answer.status >= 500 ? 'Payment Unconfirmed. Retry With The Same Reference.' :
                    answer.status === 409 ? 'Invoice Changed. Check The Remaining Balance.' : 'Payment Could Not Be Recorded.');
            }
            const receipt = answer.data?.payments?.[0];
            if (!answer.data?.success || receipt?.success !== true || receipt.invoice_id !== item.invoice_id ||
                Number(receipt.amount) !== item.amount || receipt.chips_transferred !== false ||
                (!receipt.duplicate && receipt.operation_id !== item.operation_id)) {
                throw new Error('Payment Unconfirmed. Retry With The Same Reference.');
            }
            pending.current = null;
            setOpen(false); setAmount(''); setReference('');
            await onChanged(formatInvoiceChips(receipt.amount) + ' Recorded As Received.');
        } catch (failure) {
            setError(failure instanceof TypeError ? 'Payment Unconfirmed. Retry With The Same Reference.' : failure.message);
        } finally {
            sending.current = false; setBusy(false);
        }
    };
    const control = { ...metalKey(theme), padding: '9px 12px', font: 'inherit', fontSize: 14, fontWeight: 600, cursor: 'pointer' };
    const input = { ...metalWell(theme), borderRadius: 8, padding: '8px 10px', font: 'inherit', boxSizing: 'border-box', width: '100%', minWidth: 0, marginTop: 3 };
    if (!open) return <button type="button" style={control} disabled={disabled} onClick={() => setOpen(true)}>Record Partial Payment</button>;
    return <form onSubmit={record} aria-label="Record Partial Payment" style={{ display: 'grid', gap: 8, width: '100%', minWidth: 0 }}>
        <label>Amount Received <input style={input} inputMode="decimal" value={amount} disabled={busy || !!pending.current} onChange={e => setAmount(e.target.value)} /></label>
        <label>Payment Reference <input style={input} value={reference} maxLength={256} disabled={busy || !!pending.current} onChange={e => setReference(e.target.value)} /></label>
        <button style={control} type="submit" disabled={disabled || busy || (!valid && !pending.current)}>{pending.current && !busy ? 'Retry Payment' : valid ? 'Confirm ' + formatInvoiceChips(chips) + ' Received' : 'Confirm Payment'}</button>
        <button style={control} type="button" disabled={busy || !!pending.current} onClick={() => { setOpen(false); setError(''); }}>Cancel</button>
        {error && <p role="alert">{error}</p>}
    </form>;
}
