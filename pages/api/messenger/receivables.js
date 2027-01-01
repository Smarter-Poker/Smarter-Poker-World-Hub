import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cents = value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1e12 && Math.abs(value * 100 - Math.round(value * 100)) < 0.0001;
const centsOrZero = value => value === 0 || cents(value);
let client;

// The person who marks an invoice paid has dealt with it, so their own copy of
// it stops counting as unread. The payment is already recorded: a failure here
// is logged and never reported as a failed payment.
export async function readPaidInvoices(db, userId, invoiceIds) {
    try {
        // One read per conversation, through the newest paid copy in it.
        const newest = new Map();
        for (let start = 0; start < invoiceIds.length; start += 100) {
            const { data: copies, error } = await db.from('accounting_invoice_deliveries')
                .select('message:social_messages(id,conversation_id,created_at)').eq('recipient_id', userId)
                .in('invoice_id', invoiceIds.slice(start, start + 100));
            if (error) throw error;
            for (const { message } of copies || []) {
                const known = message && newest.get(message.conversation_id);
                if (message && (!known || Date.parse(message.created_at) > Date.parse(known.created_at))) newest.set(message.conversation_id, message);
            }
        }
        for (const message of newest.values()) {
            const { error } = await db.rpc('fn_mark_messages_read_through', {
                p_conversation_id: message.conversation_id, p_user_id: userId, p_through_message_id: message.id,
            });
            if (error) throw error;
        }
    } catch (e) {
        console.warn('[messenger/receivables] paid invoice read receipt', e?.message || e);
    }
}
export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'Method not allowed' });
    if (!applyRateLimit(req, res, LIMITS.read)) return;
    try {
        if (!process.env.SUPABASE_SERVICE_ROLE_KEY) throw new Error('Service unavailable');
        client ||= createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);
        const { user } = await getServerUserWithFallback(req, client);
        if (!user) return res.status(401).json({ success: false, error: 'Sign in required' });
        const { action = 'list', clubId, unionId, periodEnd = null, payments, invoiceId, items, limit = 25, before = null } = req.body || {};
        let rpc, args;
        if (action === 'list') {
            if (!UUID.test(clubId || '') || (periodEnd !== null && (typeof periodEnd !== 'string' || !Number.isFinite(Date.parse(periodEnd)))))
                return res.status(400).json({ success: false, error: 'Invalid invoice request' });
            rpc = 'fn_messenger_receivables'; args = { p_user: user.id, p_club: clubId, p_period_end: periodEnd };
        } else if (action === 'status') {
            if (!UUID.test(invoiceId || '')) return res.status(400).json({ success: false, error: 'Invalid invoice' });
            rpc = 'fn_messenger_invoice_payment_status'; args = { p_user: user.id, p_invoice: invoiceId };
        } else if (action === 'carry_balance') {
            const expected = req.body.expectedRemaining;
            if (!UUID.test(invoiceId || '') || !cents(expected) || expected > 100)
                return res.status(400).json({ success: false, error: 'Select a positive balance up to 100 chips.' });
            rpc = 'fn_messenger_carry_union_balance';
            args = { p_user: user.id, p_invoice: invoiceId, p_expected: expected };
        } else if (action === 'record') {
            if (!Array.isArray(payments) || !payments.length || payments.length > 200 || payments.some(p => !p || !UUID.test(p.invoice_id || '') || !UUID.test(p.operation_id || '') || !cents(p.amount) || !cents(p.expected_remaining) || typeof p.reference !== 'string' || !p.reference.trim() || p.reference.length > 256))
                return res.status(400).json({ success: false, error: 'Enter a valid payment amount and reference' });
            rpc = 'fn_accounting_record_received_batch'; args = { p_user: user.id, p_items: payments };
        } else if (action === 'correct_receipt') {
            // Undo (0) or correct a recorded payment. Only the issuer; the first
            // entry is kept and the correction is its own entry with a reason.
            const { receiptId, operationId, expectedAmount, expectedRemaining, correctedAmount, reason } = req.body;
            if (![invoiceId, receiptId, operationId].every(id => UUID.test(id || '')) || ![expectedAmount, expectedRemaining, correctedAmount].every(centsOrZero)
                || typeof reason !== 'string' || !reason.trim() || reason.length > 256)
                return res.status(400).json({ success: false, error: 'Enter the correct amount and a reason' });
            rpc = 'fn_accounting_correct_received_payment';
            args = { p_user: user.id, p_invoice: invoiceId, p_receipt: receiptId, p_operation: operationId, p_expected_amount: expectedAmount,
                p_expected_remaining: expectedRemaining, p_corrected_amount: correctedAmount, p_reason: reason.trim() };
        } else if (action === 'report_payment') {
            // The billed side says it sent a payment. The balance never changes here.
            const { operationId, amount, note = null } = req.body;
            if (!UUID.test(invoiceId || '') || !UUID.test(operationId || '') || !cents(amount) || (note !== null && (typeof note !== 'string' || note.length > 256)))
                return res.status(400).json({ success: false, error: 'Enter the amount you sent' });
            rpc = 'fn_accounting_report_payment';
            args = { p_user: user.id, p_invoice: invoiceId, p_operation: operationId, p_amount: amount, p_note: note };
        } else if (action === 'answer_report') {
            // The issuer says a reported payment has not arrived.
            const { reportId } = req.body;
            if (!UUID.test(invoiceId || '') || !UUID.test(reportId || '')) return res.status(400).json({ success: false, error: 'Invalid payment report' });
            rpc = 'fn_accounting_answer_payment_report'; args = { p_user: user.id, p_invoice: invoiceId, p_report: reportId };
        } else if (action === 'outstanding') {
            // Every open invoice for this workspace, all weeks, oldest due first.
            if (!UUID.test(clubId || '')) return res.status(400).json({ success: false, error: 'Invalid invoice request' });
            rpc = 'fn_messenger_outstanding_invoices'; args = { p_user: user.id, p_club: clubId };
        } else if (action === 'mark_paid') {
            // One tap pays exactly the remaining balance the user saw. The same
            // operation id on retry returns the original receipt.
            if (!Array.isArray(items) || !items.length || items.length > 200 || items.some(i => !i || !UUID.test(i.invoice_id || '') || !UUID.test(i.operation_id || '') || !cents(i.expected_remaining)))
                return res.status(400).json({ success: false, error: 'Invalid invoice selection' });
            rpc = 'fn_accounting_mark_invoices_paid';
            args = { p_user: user.id, p_items: items.map(i => ({ invoice_id: i.invoice_id, operation_id: i.operation_id, expected_remaining: Math.round(i.expected_remaining * 100) / 100 })) };
        } else if (action === 'balance_board') {
            // One row per member club: what it owes the union and what the
            // union owes it. Only the union owner, co-owner or admin may read.
            if (!UUID.test(unionId || '')) return res.status(400).json({ success: false, error: 'Invalid union' });
            rpc = 'fn_union_balance_board'; args = { p_user: user.id, p_union: unionId };
        } else if (['week_book', 'running_week', 'history'].includes(action)) {
            // The Weekly view: a union's or club's own week, or one agent's. The
            // database decides who may read which; periodEnd only picks the week.
            const { scopeId, agentId = null } = req.body;
            const badWeek = periodEnd !== null && (typeof periodEnd !== 'string' || periodEnd.length > 64 || !Number.isFinite(Date.parse(periodEnd)));
            if (!UUID.test(scopeId || '') || (agentId !== null && !UUID.test(agentId)) || badWeek) return res.status(400).json({ success: false, error: 'Invalid week request' });
            [rpc, args] = action === 'week_book' ? ['fn_invoice_week_book', { p_user: user.id, p_scope: scopeId, p_period_end: periodEnd }]
                : [action === 'history' ? 'fn_invoice_history' : 'fn_invoice_running_week', { p_user: user.id, p_scope: scopeId, p_agent: agentId }];
        } else if (action === 'resend') {
            // Send Again, by the issuer only. The reader never gets a second copy.
            const { kind, agentId = null } = req.body;
            const statement = kind === 'statement' && UUID.test(clubId || '') && UUID.test(agentId || '') && typeof periodEnd === 'string' && Number.isFinite(Date.parse(periodEnd));
            if (!statement && !(kind === 'invoice' && UUID.test(invoiceId || ''))) return res.status(400).json({ success: false, error: 'Invalid document' });
            rpc = 'fn_resend_weekly_document';
            args = { p_user: user.id, p_kind: kind, p_invoice: statement ? null : invoiceId, p_club: statement ? clubId : null, p_agent: statement ? agentId : null, p_period_end: statement ? periodEnd : null };
        } else if (action === 'set_reminders') {
            const { scopeId, on } = req.body;
            if (!UUID.test(scopeId || '') || !UUID.test(clubId || '') || typeof on !== 'boolean') return res.status(400).json({ success: false, error: 'Invalid reminder setting' });
            rpc = 'fn_set_invoice_reminders'; args = { p_user: user.id, p_scope: scopeId, p_club: clubId, p_on: on };
        } else if (action === 'paid_history') {
            // Every recorded payment for this workspace, newest first, by page.
            const validBefore = before === null || (before && typeof before === 'object' && typeof before.before_at === 'string'
                && Number.isFinite(Date.parse(before.before_at)) && typeof before.before_key === 'string' && before.before_key.length > 0 && before.before_key.length <= 200);
            if (!UUID.test(clubId || '') || !Number.isInteger(limit) || limit < 1 || limit > 100 || !validBefore)
                return res.status(400).json({ success: false, error: 'Invalid history request' });
            rpc = 'fn_messenger_paid_history';
            args = { p_user: user.id, p_club: clubId, p_limit: limit, p_before_at: before?.before_at ?? null, p_before_key: before?.before_key ?? null };
        } else return res.status(400).json({ success: false, error: 'Unknown invoice action' });
        const { data, error } = await client.rpc(rpc, args);
        if (error) {
            const status = error.code === '42501' ? 403 : ['PT409', '40001', '23505'].includes(error.code) ? 409 : error.code === '22023' ? 400 : 503;
            return res.status(status).json({ success: false, error: status === 503 ? 'Payment service unavailable. Keep this request and retry to check its outcome.' : error.message });
        }
        if (data?.success !== true) throw new Error('Invalid payment response');
        if (action === 'mark_paid') await readPaidInvoices(client, user.id, items.map(i => i.invoice_id));
        return res.status(200).json(data);
    } catch (e) {
        console.warn('[messenger/receivables]', e.message);
        return res.status(503).json({ success: false, error: 'Invoice service unavailable. Please retry.' });
    }
}
