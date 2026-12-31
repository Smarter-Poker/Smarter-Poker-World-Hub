import React, { useEffect, useRef, useState } from 'react';
import InvoiceReceiptDetails from './InvoiceReceiptDetails';
import { PayableInvoiceView } from './AccountingInvoiceCard';
import PaymentReport from './PaymentReport';
import { clubSideRow, submitMarkPaid } from '../../lib/invoiceDisplay.mjs';
import { receivablesRequest } from './invoiceReceivablesClient';

const BLANK = { title: 'Invoice', details: [], receipts: [], payer_name: null, payee_name: null };

// The live payable invoice card. The message supplies a fallback row (what the
// message itself carries); the receivables status call supplies the current
// row: who owes whom, paid, remaining, receipts and whether this viewer may
// mark it paid. Marking paid records the payment only; no chips move.
export default function InvoicePaymentStatus({ invoiceId, fallback = null, theme: C, variant = 'overview', fullWidth = false, notice = false, content = '' }) {
    const [live, setLive] = useState(null);
    const [state, setState] = useState('loading');
    const [carrying, setCarrying] = useState(false);
    const [carryError, setCarryError] = useState('');
    const [reload, setReload] = useState(0);
    const pending = useRef(new Map());
    const quiet = useRef(false);
    useEffect(() => {
        if (!invoiceId) return undefined;
        let active = true;
        if (!quiet.current) setState('loading');
        quiet.current = false;
        receivablesRequest({ action: 'status', invoiceId })
            .then(({ ok, data }) => {
                if (!ok || !data?.success) throw new Error('Unavailable');
                if (!active) return;
                if (data.superseded) { setLive(null); setState('superseded'); return; }
                if (!data.payable) { setLive(null); setState('not_payable'); return; }
                setLive(data.invoice && typeof data.invoice === 'object' ? data.invoice
                    : { ...BLANK, ...(fallback || {}), owed: data.owed ?? fallback?.owed ?? null, paid: data.paid ?? null, remaining: data.remaining ?? null, status: data.status ?? null });
                setState('ready');
            })
            .catch(() => { if (active) setState('error'); });
        return () => { active = false; };
    }, [invoiceId, reload]);
    if (state === 'superseded') return <div role="status">Replaced By A Corrected Weekly Invoice. Nothing Is Due On This Copy.</div>;
    if (!invoiceId) return fallback ? <PayableInvoiceView row={fallback} theme={C} variant={variant} fullWidth={fullWidth} notice={notice} content={content} /> : null;
    const row = clubSideRow(live || fallback || (state === 'loading' || state === 'error' ? BLANK : null));
    if (!row) return null;
    const refresh = () => setReload(n => n + 1);
    const markPaid = async () => {
        try {
            await submitMarkPaid([row], { send: receivablesRequest, pending: pending.current });
        } catch (failure) {
            // 409: someone else marked it or it changed. Show the new state.
            if (failure?.kind === 'conflict') { quiet.current = true; refresh(); }
            throw failure;
        }
        // Show the recorded state at once, then read the receipt back.
        setLive(current => {
            const base = current || row;
            return { ...base, status: 'paid', paid: Math.round(((Number(base.paid) || 0) + (Number(base.remaining) || 0)) * 100) / 100, remaining: 0, can_mark_paid: false, payment_report: null };
        });
        quiet.current = true; refresh();
    };
    const carry = async () => {
        if (carrying || !live?.can_carry || live.id !== invoiceId) return;
        setCarrying(true);
        setCarryError('');
        try {
            const result = await receivablesRequest({ action: 'carry_balance', invoiceId, expectedRemaining: live.remaining });
            if (!result.ok || !result.data?.success) throw new Error();
        } catch {
            setCarryError('Could not confirm carry-over. Check the refreshed balance.');
        } finally {
            setCarrying(false);
            refresh();
        }
    };
    if (live?.carried > 0 && live.id === invoiceId) return <div role="status">{live.number} · {live.carried.toFixed(2)} Chips Carried To The Next Settlement. No Payment Due Here.</div>;
    return <><PayableInvoiceView row={row} theme={C} variant={variant} fullWidth={fullWidth} notice={notice} content={content}
        live={state === 'loading' || state === 'error' ? { state, retry: refresh } : null}
        renderReceipts={current => <InvoiceReceiptDetails key={current.id} row={current} request={receivablesRequest} onChanged={state === 'ready' && live ? refresh : null} />}
        renderReport={current => <PaymentReport key={current.id} row={current} request={receivablesRequest} onChanged={state === 'ready' && live ? () => { quiet.current = true; refresh(); } : null} />}
        onMarkPaid={state === 'ready' && live && !carrying ? markPaid : null} />
        {state === 'ready' && live?.id === invoiceId && live.can_carry === true && live.remaining > 0 && live.remaining <= 100 &&
            <details style={{ padding: 12, color: C.text, background: C.card }}>
                <summary style={{ cursor: 'pointer' }}>Carry Over Balance</summary>
                <p>Apply {live.remaining.toFixed(2)} Chips To The Next Weekly Settlement Instead Of Collecting This Week. No Chips Move. This Choice Is Final.</p>
                <button type="button" disabled={carrying} onClick={carry}>Confirm Carry Over</button>
            </details>}
        {carryError && <div role="alert">{carryError}</div>}
    </>;
}
