// Payable invoice display (week, due time, who owes whom) shares this module's
// import path so every accounting card reads one display library.
export * from './invoiceDisplay.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CASHIER_ROLES = new Set(['owner', 'co_owner', 'admin', 'super_agent', 'agent', 'sub_agent']);
const REQUESTER_ROLES = new Set(['player', 'member', ...CASHIER_ROLES]);
const CASHIER_STATES = Object.freeze({
    hold: { state: 'held', status: 'generated', label: 'Chips Held', detail: 'Chips are held while the cashout is reviewed.' },
    approval: { state: 'approved', status: 'paid', label: 'Cashout Approved', detail: 'Chips were transferred to the approving cashier.' },
    cancellation: { state: 'refunded', status: 'paid', label: 'Chips Returned', detail: "The cashout was cancelled. Chips were returned to the player's wallet." },
    decline: { state: 'refunded', status: 'paid', label: 'Chips Returned', detail: "The cashout was declined. Chips were returned to the player's wallet." },
    expiry_refund: { state: 'refunded', status: 'paid', label: 'Chips Returned', detail: "The cashout expired. Chips were returned to the player's wallet." },
});
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const uuid = value => typeof value === 'string' && UUID.test(value);

// settlement_invoices is numeric(12,2). This bound is its existing transport
// range, not a new business limit; no floating-point arithmetic formats money.
function invoiceAmount(value) {
    const text = typeof value === 'number' && Number.isFinite(value) ? String(value) : value;
    if (typeof text !== 'string' || text.length > 13) return null;
    const match = /^(0|[1-9]\d{0,9})(?:\.(\d{1,2}))?$/.exec(text);
    return match ? `${match[1]}.${(match[2] || '').padEnd(2, '0')}` : null;
}

function timestamp(value) {
    if (typeof value !== 'string' || value.length > 32) return false;
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.exec(value);
    if (!match || !Number.isFinite(Date.parse(value))) return false;
    const [year, month, day, hour, minute, second] = match.slice(1).map(Number);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return year > 0 && month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1] &&
        hour < 24 && minute < 60 && second < 60;
}

// The argument is a separate server receipt from the private database reader,
// not the message's user-supplied metadata. That reader joins the immutable
// cashier event to its invoice and overrides these fields from those records.
export function parseVerifiedCashierReceipt(receipt) {
    if (!object(receipt) || receipt.accounting_verified !== true || receipt.invoice_type !== 'cashier_cashout' ||
        receipt.cashier_verified !== true || !object(receipt.cashier)) return null;
    const c = parseCashierEvent(receipt.cashier);
    if (!c || c.invoice_id !== receipt.id || c.source_ledger_id !== receipt.source_ledger_id ||
        c.club_id !== receipt.club_id || invoiceAmount(receipt.amount) !== c.amount ||
        receipt.status !== CASHIER_STATES[c.event_kind].status ||
        receipt.chips_transferred !== (c.event_kind !== 'hold')) return null;
    return c;
}

// Shape validation shared by the private invoice reader and the authenticated
// cashier RPC bridge. This alone never grants message verification or authority.
export function parseCashierEvent(c) {
    if (!object(c)) return null;
    const state = typeof c.event_kind === 'string' && Object.hasOwn(CASHIER_STATES, c.event_kind) ? CASHIER_STATES[c.event_kind] : null;
    if (!state || c.contract_version !== 1) return null;
    const idFields = ['event_id', 'invoice_id', 'cashout_id', 'escrow_id', 'source_transaction_id',
        'source_ledger_id', 'club_id', 'player_id', 'assigned_agent_id', 'issuer_representative_id'];
    if (!idFields.every(key => uuid(c[key])) || c.assigned_agent_id === c.player_id ||
        c.display_state !== state.state ||
        c.custody_movement_recorded !== true ||
        c.cashout_completed !== (c.event_kind === 'approval') ||
        c.refund_recorded !== (state.state === 'refunded') ||
        typeof c.amount !== 'string' || invoiceAmount(c.amount) !== c.amount || c.amount === '0.00' ||
        !timestamp(c.occurred_at) || !timestamp(c.issued_at)) return null;
    if (c.event_kind === 'hold') {
        if (c.hold_event_id !== null || c.hold_invoice_id !== null) return null;
    } else if (!uuid(c.hold_event_id) || !uuid(c.hold_invoice_id) ||
        c.hold_event_id === c.event_id || c.hold_invoice_id === c.invoice_id) return null;
    if (c.event_kind === 'expiry_refund') {
        if (c.actor_user_id !== null || c.actor_role !== 'system') return null;
    } else {
        if (!uuid(c.actor_user_id)) return null;
        if (c.event_kind === 'hold' || c.event_kind === 'cancellation') {
            if (c.actor_user_id !== c.player_id || !REQUESTER_ROLES.has(c.actor_role)) return null;
        } else if (c.actor_user_id === c.player_id || !CASHIER_ROLES.has(c.actor_role)) return null;
    }
    const held = c.event_kind === 'hold';
    const approved = c.event_kind === 'approval';
    const bank = approved && c.ledger_to_type === 'club_treasury';
    if (bank && (c.approval_destination !== 'club_bank' || !['owner', 'co_owner', 'admin'].includes(c.actor_role))) return null;
    if (!bank && c.approval_destination !== undefined) return null;
    if (c.ledger_from_type !== (held ? 'player_wallet' : 'escrow') ||
        c.ledger_from_entity_id !== (held ? c.player_id : c.escrow_id) ||
        c.ledger_to_type !== (held ? 'escrow' : approved ? (bank ? 'club_treasury' : 'agent_wallet') : 'player_wallet') ||
        c.ledger_to_entity_id !== (held ? c.escrow_id : approved ? (bank ? c.club_id : c.actor_user_id) : c.player_id)) return null;
    // Whitelist the contract. Counterparty balances and arbitrary metadata do
    // not become part of a verified cashier document.
    const keys = [...idFields, 'contract_version', 'actor_user_id', 'actor_role', 'event_kind',
        'display_state', 'amount', 'occurred_at', 'issued_at', 'hold_event_id', 'hold_invoice_id',
        'ledger_from_type', 'ledger_from_entity_id', 'ledger_to_type', 'ledger_to_entity_id',
        'custody_movement_recorded', 'cashout_completed', 'refund_recorded'];
    if (bank) keys.push('approval_destination');
    return Object.fromEntries(keys.map(key => [key, c[key]]));
}

export function cashierInvoiceDisplay(meta) {
    if (!object(meta) || meta.invoice_type !== 'cashier_cashout' || meta.accounting_verified !== true) return null;
    const cashier = parseVerifiedCashierReceipt({ ...meta, id: meta.invoice_id });
    if (!cashier) return { verified: false, label: 'Cashier Receipt', detail: 'Receipt details are unavailable.', amount: 'Not Available' };
    const state = CASHIER_STATES[cashier.event_kind];
    const [whole, fraction] = cashier.amount.split('.');
    return { verified: true, label: state.label, detail: cashier.approval_destination === 'club_bank' ? 'Chips were transferred to the club chip bank.' : state.detail,
        amount: `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}` };
}

const CORRECTION_DETAIL = 'A correction was recorded in the accounting journal. This record does not establish a new chip payment.';
const CORRECTION_UNAVAILABLE = 'Receipt unavailable.';
const CORRECTION_IDENTITY_UNAVAILABLE = 'Correction receipt unavailable.';

// Historical identity is a separate private-reader assertion, never accounting
// or payment verification. Preserve the original stored invoice type.
export function parseUnverifiedCorrectionIdentity(receipt) {
    if (!object(receipt) || receipt.invoice_identity_verified !== true || receipt.correction_unverified !== true ||
        receipt.accounting_verified !== false || receipt.correction_verified !== false ||
        ['amount', 'status', 'chips_transferred', 'due_at', 'transferred_at', 'correction'].some(key => receipt[key] !== undefined) ||
        !uuid(receipt.id) || !uuid(receipt.source_ledger_id) || !uuid(receipt.club_id) ||
        !(receipt.union_id === null || uuid(receipt.union_id)) ||
        typeof receipt.invoice_type !== 'string' || !/^[a-z][a-z0-9_]{0,63}$/.test(receipt.invoice_type)) return null;
    return { invoice_id: receipt.id, invoice_type: receipt.invoice_type,
        source_ledger_id: receipt.source_ledger_id, club_id: receipt.club_id, union_id: receipt.union_id };
}

export function isUnverifiedCorrectionPlaceholder(meta) {
    return object(meta) && meta.kind === 'accounting_invoice' &&
        parseUnverifiedCorrectionIdentity({ ...meta, id: meta.invoice_id }) !== null;
}

// Only the private reader's invoice + immutable correction-provenance join is
// a receipt. Copied message metadata cannot establish journal or payment facts.
export function parseVerifiedCorrectionReceipt(receipt) {
    if (!object(receipt) || receipt.accounting_verified !== true ||
        receipt.invoice_type !== 'accounting_correction' || receipt.correction_verified !== true ||
        receipt.status !== 'generated' || receipt.chips_transferred !== false ||
        receipt.due_at !== null || receipt.transferred_at !== null || !object(receipt.correction)) return null;
    const c = receipt.correction;
    const scope = value => value === null || uuid(value);
    const utcTimestamp = value => timestamp(value) && /(?:Z|\+00:00)$/.test(value);
    if (c.contract_version !== 1 || c.event_kind !== 'correction_recorded' || c.display_state !== 'recorded' ||
        !['document_id', 'invoice_id', 'source_ledger_id'].every(key => uuid(c[key])) ||
        !uuid(c.club_id) || !scope(c.union_id) ||
        c.invoice_id !== receipt.id || c.source_ledger_id !== receipt.source_ledger_id ||
        c.club_id !== receipt.club_id || c.union_id !== receipt.union_id ||
        typeof c.amount !== 'string' || invoiceAmount(c.amount) !== c.amount || c.amount === '0.00' ||
        typeof receipt.amount !== 'string' || receipt.amount !== c.amount ||
        !utcTimestamp(c.recorded_at) || !utcTimestamp(c.issued_at) ||
        c.payment_proven !== false || c.new_chip_movement_claimed !== false ||
        c.original_payment_invoice_id !== null) return null;
    const keys = ['contract_version', 'document_id', 'invoice_id', 'source_ledger_id', 'event_kind',
        'display_state', 'amount', 'club_id', 'union_id', 'recorded_at', 'issued_at',
        'payment_proven', 'new_chip_movement_claimed', 'original_payment_invoice_id'];
    return Object.fromEntries(keys.map(key => [key, c[key]]));
}

export function correctionInvoiceDisplay(meta) {
    if (isUnverifiedCorrectionPlaceholder(meta)) return { verified: false, label: 'Correction Record',
        status: 'Receipt Unavailable', detail: CORRECTION_IDENTITY_UNAVAILABLE, amount: 'Not Available' };
    if (!object(meta) || meta.invoice_type !== 'accounting_correction' || meta.accounting_verified !== true) return null;
    const correction = parseVerifiedCorrectionReceipt({ ...meta, id: meta.invoice_id });
    if (!correction) return { verified: false, label: 'Correction Record', status: 'Receipt Unavailable',
        detail: CORRECTION_UNAVAILABLE, amount: 'Not Available' };
    const [whole, fraction] = correction.amount.split('.');
    return { verified: true, label: 'Correction Recorded', status: 'Recorded', detail: CORRECTION_DETAIL,
        amount: `${whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${fraction}` };
}

const CREDIT_CHANGE_DETAIL = 'This records a credit-capacity change. No chips were transferred and no payment is due.';
const CREDIT_CHANGE_UNAVAILABLE = 'Credit change receipt unavailable.';
const creditId = value => uuid(value) && value === value.toLowerCase() && value !== '00000000-0000-0000-0000-000000000000';
const creditAmount = value => typeof value === 'string' && /^(0|[1-9][0-9]{0,12})\.[0-9]{2}$/.test(value)
    ? BigInt(value.replace('.', '')) : null;
const creditRevision = value => typeof value === 'string' && /^(0|[1-9][0-9]{0,18})$/.test(value) &&
    BigInt(value) <= 9223372036854775807n ? BigInt(value) : null;
const exactCreditTime = value => timestamp(value) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/.test(value);
const formatCreditAmount = value => value.replace(/\B(?=(\d{3})+(?!\d))/g, ',');

// A credit-limit record is neither a chip transfer nor a payable invoice. The
// private reader supplies the immutable operation/document join separately.
export function parseVerifiedCreditChangeReceipt(receipt) {
    if (!object(receipt) || receipt.accounting_verified !== true || receipt.credit_change_verified !== true ||
        receipt.invoice_type !== 'credit_limit_change' || receipt.status !== 'generated' ||
        receipt.chips_transferred !== false || receipt.due_at !== null || receipt.transferred_at !== null ||
        receipt.source_ledger_id !== null || !object(receipt.credit_change)) return null;
    const c = receipt.credit_change;
    const ids = ['document_id', 'invoice_id', 'operation_receipt_id', 'operation_id', 'assignment_id',
        'club_id', 'agent_id', 'target_user_id', 'actor_user_id'];
    if (c.contract_version !== 1 || !ids.every(key => creditId(c[key])) ||
        new Set([c.document_id, c.invoice_id, c.assignment_id]).size !== 3 ||
        c.invoice_id !== receipt.id || c.club_id !== receipt.club_id ||
        c.event_kind !== 'credit_limit_reduced' || c.display_state !== 'recorded' ||
        c.chip_movement_recorded !== false || c.payable !== false || c.amount_due !== '0.00' ||
        c.before_prepaid !== false || typeof c.after_prepaid !== 'boolean' ||
        c.amount !== c.applied_reduction || receipt.amount !== c.amount ||
        !exactCreditTime(c.recorded_at) || !exactCreditTime(c.issued_at) || c.issued_at !== c.recorded_at) return null;
    const before = creditAmount(c.before_limit), after = creditAmount(c.after_limit);
    const requested = creditAmount(c.requested_reduction), applied = creditAmount(c.applied_reduction);
    const beforeRevision = creditRevision(c.before_revision), afterRevision = creditRevision(c.after_revision);
    if ([before, after, requested, applied, beforeRevision, afterRevision].some(value => value === null) ||
        before === 0n || requested === 0n || requested > 100000000000n || applied === 0n ||
        applied !== (requested < before ? requested : before) || after !== before - applied ||
        c.after_prepaid !== (after === 0n) || afterRevision !== beforeRevision + 1n) return null;
    const keys = ['contract_version', ...ids, 'event_kind', 'display_state', 'amount', 'requested_reduction',
        'applied_reduction', 'before_limit', 'after_limit', 'before_prepaid', 'after_prepaid',
        'before_revision', 'after_revision', 'recorded_at', 'issued_at', 'chip_movement_recorded', 'payable', 'amount_due'];
    return Object.fromEntries(keys.map(key => [key, c[key]]));
}

export function creditChangeInvoiceDisplay(meta) {
    if (!object(meta) || meta.invoice_type !== 'credit_limit_change' || meta.accounting_verified !== true) return null;
    const credit = parseVerifiedCreditChangeReceipt({ ...meta, id: meta.invoice_id });
    if (!credit) return { verified: false, label: 'Credit Change Record', status: 'Receipt Unavailable',
        detail: CREDIT_CHANGE_UNAVAILABLE, rows: [['Credit reduction', 'Not Available']] };
    return { verified: true, label: 'Credit Line Updated', status: 'Recorded', detail: CREDIT_CHANGE_DETAIL,
        rows: [['Requested reduction', formatCreditAmount(credit.requested_reduction)],
            ['Applied reduction', formatCreditAmount(credit.applied_reduction)],
            ['Limit after this change', formatCreditAmount(credit.after_limit)],
            ['Funding after this change', credit.after_prepaid ? 'Prepaid' : 'Credit']] };
}

// Only the server may supply receipt, from accounting_invoice_deliveries.
export function verifyAccountingMessage(message, receipt) {
    const metadata = { ...message.media_metadata, accounting_verified: false };
    delete metadata.weekly_club_details;
    delete metadata.cashier;
    delete metadata.cashier_verified;
    delete metadata.correction;
    delete metadata.correction_verified;
    delete metadata.invoice_identity_verified;
    delete metadata.correction_unverified;
    delete metadata.credit_change;
    delete metadata.credit_change_verified;
    const correctionIdentity = parseUnverifiedCorrectionIdentity(receipt);
    if (correctionIdentity) {
        return { ...message, content: CORRECTION_IDENTITY_UNAVAILABLE, text: CORRECTION_IDENTITY_UNAVAILABLE, media_metadata: {
            kind: 'accounting_invoice', ...correctionIdentity,
            invoice_identity_verified: true, correction_unverified: true,
            accounting_verified: false, correction_verified: false,
        } };
    }
    // A malformed explicit identity-only proof must not fall through to the
    // generic receipt path and acquire accounting verification from its ID.
    if (object(receipt) && (receipt.correction_unverified !== undefined ||
        receipt.invoice_identity_verified !== undefined)) receipt = null;
    const verified = object(receipt) && typeof receipt.id === 'string' && receipt.id.length > 0;
    if (verified) {
        const issuedStatus = message.media_metadata?.issued_status ?? message.media_metadata?.status;
        if (receipt.invoice_type === 'credit_limit_change' ||
            (receipt.invoice_type === undefined && metadata.invoice_type === 'credit_limit_change')) {
            const credit = parseVerifiedCreditChangeReceipt(receipt);
            const content = credit ? CREDIT_CHANGE_DETAIL : CREDIT_CHANGE_UNAVAILABLE;
            return { ...message, content, text: content, media_metadata: {
                kind: 'accounting_invoice', accounting_verified: true, invoice_type: 'credit_limit_change',
                invoice_id: receipt.id, club_id: receipt.club_id, source_ledger_id: null,
                status: credit ? 'generated' : null, chips_transferred: credit ? false : null,
                due_at: null, transferred_at: null, amount: credit?.amount ?? null, currency: 'CHIPS',
                credit_change_verified: credit !== null, credit_change: credit,
            } };
        }
        if (receipt.invoice_type === 'accounting_correction' ||
            (receipt.invoice_type === undefined && metadata.invoice_type === 'accounting_correction')) {
            const correction = parseVerifiedCorrectionReceipt(receipt);
            const content = correction ? CORRECTION_DETAIL : CORRECTION_UNAVAILABLE;
            return { ...message, content, text: content, media_metadata: {
                kind: 'accounting_invoice', accounting_verified: true, invoice_type: 'accounting_correction',
                invoice_id: receipt.id, source_ledger_id: receipt.source_ledger_id,
                club_id: receipt.club_id, union_id: receipt.union_id,
                status: correction ? 'generated' : null, chips_transferred: correction ? false : null,
                due_at: null, transferred_at: null, amount: correction?.amount ?? null, currency: 'CHIPS',
                correction_verified: correction !== null, correction,
            } };
        }
        if (receipt.invoice_type === 'cashier_cashout' ||
            (receipt.invoice_type === undefined && metadata.invoice_type === 'cashier_cashout')) {
            const cashier = parseVerifiedCashierReceipt(receipt);
            return { ...message, media_metadata: {
                kind: 'accounting_invoice', accounting_verified: true, invoice_type: 'cashier_cashout',
                invoice_id: receipt.id, invoice_number: metadata.invoice_number,
                source_ledger_id: receipt.source_ledger_id, club_id: receipt.club_id,
                status: receipt.status, issued_status: issuedStatus, chips_transferred: receipt.chips_transferred,
                amount: cashier?.amount ?? null, currency: 'CHIPS',
                cashier_verified: cashier !== null, cashier,
            } };
        }
        return { ...message, media_metadata: { ...metadata, accounting_verified: true,
            ...(typeof receipt.invoice_type === 'string' ? { invoice_type: receipt.invoice_type } : {}),
            invoice_id: receipt.id, issued_status: issuedStatus,
            ...(receipt.invoice_type === 'club_weekly_accounting' ? { weekly_club_details: parseWeeklyClubDetails(receipt.weekly_club_details) } : {}),
            status: receipt.status, chips_transferred: receipt.chips_transferred } };
    }
    if (message.message_type === 'invoice') return { ...message, message_type: 'text',
        media_metadata: { ...metadata, kind: 'unverified_document' } };
    return { ...message, media_metadata: metadata };
}

// Supplementary club facts come from the authorized reader, never message text
// or the sign of ECO. Each section retains its own availability/provenance.
export function parseWeeklyClubDetails(value) {
    if (!object(value) || value.version !== 1 || value.timezone !== 'America/Los_Angeles'
        || !timestamp(value.period_start) || !timestamp(value.period_end)
        || Date.parse(value.period_end) <= Date.parse(value.period_start)) return null;
    const money = n => typeof n === 'number' && Number.isFinite(n) ? n : null;
    const nonnegative = n => money(n) !== null && n >= 0 ? n : null;
    const results = value.weekly_player_results;
    const recorded = value.player_results_status === 'recorded' && object(results)
        && results.version === 1 && results.sign_convention === 'positive_club_owes_union';
    const settlement = value.settlement;
    const settled = value.settlement_status === 'recorded' && object(settlement)
        && ['club owes union', 'union owes club', 'square'].includes(settlement.direction)
        && uuid(settlement.invoice_id) && nonnegative(settlement.remaining) !== null
        && (settlement.direction !== 'square' || settlement.remaining === 0);
    const basis = settled && settlement.weekly_collection;
    const collection = basis?.version === 1 && basis.basis === 'player_result_plus_rakeback' ? {
        version: 1, basis: basis.basis, player_win_loss: money(basis.player_win_loss),
        union_promo_credit: nonnegative(basis.union_promo_credit), promo_credit_carried: nonnegative(basis.promo_credit_carried),
        rakeback_credit: money(basis.rakeback_credit), net_before_advances: money(basis.net_before_advances),
    } : null;
    return {
        version: 1, period_start: value.period_start, period_end: value.period_end, timezone: value.timezone,
        rake_status: value.rake_status === 'certified' ? 'certified' : 'unavailable',
        cash_rake: value.rake_status === 'certified' ? nonnegative(value.cash_rake) : null,
        tournament_rake: value.rake_status === 'certified' ? nonnegative(value.tournament_rake) : null,
        total_rake: nonnegative(value.total_rake),
        player_results_status: recorded ? 'recorded' : 'unavailable',
        weekly_player_results: recorded ? {
            version: 1, sign_convention: results.sign_convention,
            total_net_loss: money(results.total_net_loss), cash_net_loss: money(results.cash_net_loss),
            tournament_net_loss: money(results.tournament_net_loss),
            weekly_net_due_to_union: money(results.weekly_net_due_to_union),
        } : null,
        settlement_status: settled ? 'recorded' : 'unavailable',
        settlement: settled ? { invoice_id: settlement.invoice_id, invoice_number: settlement.invoice_number,
            direction: settlement.direction, remaining: settlement.remaining, ...(collection ? { weekly_collection: collection } : {}) } : null,
    };
}
export function weeklyClubStatementRows(value, fallbackRake) {
    const details = parseWeeklyClubDetails(value);
    const basis = details?.settlement?.weekly_collection;
    const result = basis ? Number.isFinite(basis.player_win_loss) ? -basis.player_win_loss : null : details?.weekly_player_results?.total_net_loss;
    const net = basis ? basis.net_before_advances : details?.weekly_player_results?.weekly_net_due_to_union;
    const invoice = details?.settlement;
    const balanceLabel = !invoice ? 'Invoice Balance' : invoice.remaining === 0 ? 'No Balance Due'
        : invoice.direction === 'union owes club' ? 'Invoice Balance · Union To Club' : 'Invoice Balance · Club To Union';
    const netLabel = basis?.union_promo_credit > 0 || basis?.promo_credit_carried > 0 ? 'After Credits, Before Advances' : basis ? 'After Rakeback, Before Advances' : 'Full Weekly Net';
    const known = n => typeof n === 'number' && Number.isFinite(n);
    return [
        [known(result) ? result > 0 ? 'Players Lost' : result < 0 ? 'Players Won' : 'Players Net Result' : 'Players Won / Lost', known(result) ? Math.abs(result) : null],
        ['Cash Rake', details?.cash_rake], ['Tournament Rake', details?.tournament_rake],
        ['Total Rake', details?.total_rake ?? fallbackRake],
        ...(basis ? [['Club Rakeback Credit', basis.rakeback_credit]] : []),
        ...(basis?.union_promo_credit > 0 ? [['Union Promo Credit', basis.union_promo_credit]] : []),
        ...(basis?.promo_credit_carried > 0 ? [['Prior Balance Carried', basis.promo_credit_carried]] : []),
        [known(net) ? netLabel + (net > 0 ? ' · Club To Union' : net < 0 ? ' · Union To Club' : ' · Even') : netLabel, known(net) ? Math.abs(net) : null],
        [balanceLabel, invoice?.remaining],
    ];
}
