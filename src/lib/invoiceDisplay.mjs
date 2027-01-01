// Plain-language display for payable Club Arena invoices (weekly union
// settlements and agent wallet top-up bills). Pure functions only: the
// messenger card, the Outstanding Invoices panel and the hub dock all read the
// same words from here, so an invoice says the same thing everywhere.
//
// Week boundaries are Pacific midnight and period_end is exclusive. Due dates
// and receipt times are shown in Chicago time with the zone abbreviation.

import { RELIABILITY_PLATFORM_SENDER_ID } from './messenger/reliabilityIncident.mjs';

const PACIFIC = 'America/Los_Angeles';
const CHICAGO = 'America/Chicago';

const finite = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

export function formatInvoiceAmount(value) {
    if (!finite(value)) return 'Not Available';
    return Number(value).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function formatInvoiceChips(value) {
    return finite(value) ? `${formatInvoiceAmount(value)} Chips` : 'Not Available';
}

function parts(time, timeZone, options) {
    const out = {};
    for (const part of new Intl.DateTimeFormat('en-US', { timeZone, ...options }).formatToParts(new Date(time))) out[part.type] = part.value;
    return out;
}

function pacificDay(time) {
    const p = parts(time, PACIFIC, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    return { text: `${p.weekday} ${p.month} ${p.day}`, year: p.year };
}

// Use opaque IDs in links. The signed-in invoice reader supplies the number and week.
// `about` is the line being asked about; it waits in the message box, unsent.
export function invoiceQuestionHref(invoiceId, conversationId = null, about = '') {
    const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
    if (!uuid.test(invoiceId || '')) return null;
    const query = new URLSearchParams({ askInvoice: invoiceId });
    if (uuid.test(conversationId || '')) query.set('conversation', conversationId);
    if (typeof about === 'string' && about.trim()) query.set('draft', about.trim().slice(0, 300));
    return '/hub/messenger?' + query;
}

// "Mon Nov 23 To Sun Nov 29, 2026". The end is exclusive, so the last day
// shown is the instant one millisecond before period_end.
export function invoiceWeekLabel(periodStart, periodEnd) {
    const start = Date.parse(periodStart);
    const end = Date.parse(periodEnd);
    if (!Number.isFinite(end)) return null;
    const last = pacificDay(end - 1);
    if (!Number.isFinite(start) || start >= end) return `Week Ending ${last.text}, ${last.year}`;
    const first = pacificDay(start);
    return first.year === last.year
        ? `${first.text} To ${last.text}, ${last.year}`
        : `${first.text}, ${first.year} To ${last.text}, ${last.year}`;
}

// "Wed Dec 2, 2:00 AM CST"
export function invoiceTimeLabel(value) {
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return null;
    const p = parts(time, CHICAGO, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' });
    return `${p.weekday} ${p.month} ${p.day}, ${p.hour}:${p.minute} ${String(p.dayPeriod || '').toUpperCase()} ${p.timeZoneName}`;
}

export const invoiceDueLabel = invoiceTimeLabel;

export const INVOICE_TONES = Object.freeze({ paid: '#31A24C', warning: '#0084FF', danger: '#E41E3F', muted: '#8A8D91' });

export function invoiceStatusDisplay(row) {
    const status = row?.status;
    if (status === 'cancelled') return { key: 'cancelled', label: 'Cancelled', tone: 'muted' };
    if (status === 'disputed') return { key: 'disputed', label: 'Disputed', tone: 'danger' };
    if (row?.nothing_owed === true) return { key: 'nothing_owed', label: 'Nothing Owed', tone: 'muted' };
    if (status === 'paid') return { key: 'paid', label: 'Paid', tone: 'paid' };
    if (status === 'overdue') return { key: 'overdue', label: 'Overdue', tone: 'danger' };
    if (status === 'partial') return { key: 'partial', label: 'Partially Paid', tone: 'warning' };
    if (status === 'unpaid') return { key: 'unpaid', label: 'Unpaid', tone: 'warning' };
    return { key: 'unknown', label: 'Status Unavailable', tone: 'muted' };
}

const named = value => typeof value === 'string' && value.trim() ? value.trim() : null;

// "PokerMogul Owes KINGS CLUB". Null when either side is unknown, so a
// fallback card never guesses who owes whom.
export function invoiceViewerHeadline(row) {
    const remaining = remainingAmount(row);
    if (remaining === null || remaining < 0 || row?.status === 'disputed' || row?.status === 'cancelled') return null;
    if (remaining === 0) return 'Nothing Owed';
    if (row?.viewer_side === 'payer') return 'You Owe ' + formatInvoiceChips(remaining);
    if (row?.viewer_side === 'payee') return "You're Owed " + formatInvoiceChips(remaining);
    return null;
}

export function invoiceHeadline(row) {
    const payer = named(row?.payer_name);
    const payee = named(row?.payee_name);
    if (!payer || !payee) return null;
    if (row.nothing_owed === true) return `${payer} · ${payee}`;
    if (row.status === 'paid') return `${payer} Paid ${payee}`;
    return `${payer} Owes ${payee}`;
}

// Issued documents keep their face amount in the arithmetic. The headline on
// new open bills names the balance the payer still owes after receipts.
export function invoiceHeadlineAmount(row) {
    return row?.calculation && row.status !== 'paid' && Number.isFinite(row.remaining) ? row.remaining : row?.owed;
}

export function remainingAmount(row) {
    return finite(row?.remaining) ? Number(row.remaining) : null;
}

// Compact promo-credit and carryover offset figures for the invoice card face.
export function invoicePromoOffsetSummary(row) {
    const collection = row?.calculation?.weekly_collection;
    if (!collection || typeof collection !== 'object') return { promoCredit: 0, promoCarried: 0 };
    const promoCredit = finite(collection.union_promo_credit) ? Number(collection.union_promo_credit) : 0;
    const promoCarried = finite(collection.promo_credit_carried) ? Number(collection.promo_credit_carried) : 0;
    return {
        promoCredit: promoCredit > 0 ? promoCredit : 0,
        promoCarried: promoCarried > 0 ? promoCarried : 0,
    };
}

// Single-line copyable payment summary for off-app settlement instructions.
export function invoiceCopySummary(row) {
    if (!row || typeof row !== 'object') return '';
    const parts = [];
    if (named(row.number)) parts.push(named(row.number));
    const title = invoiceHeadline(row);
    if (title) parts.push(title);
    const amountValue = invoiceHeadlineAmount(row);
    if (finite(amountValue)) parts.push(formatInvoiceChips(amountValue));
    const week = invoiceWeekLabel(row.period_start, row.period_end);
    if (week) parts.push(`Week ${week}`);
    return parts.join(' · ');
}

export function canMarkInvoicePaid(row) {
    const remaining = remainingAmount(row);
    return row?.can_mark_paid === true && remaining !== null && remaining > 0
        && !['paid', 'cancelled', 'disputed'].includes(row.status);
}

// Only the issuer marks an invoice paid (owner, 2026-12-31). When the issuer is
// also the side that owes, it confirms what it paid, not what it received.
export function invoiceConfirmLabel(row) {
    const payer = named(row?.payer_name);
    const payee = named(row?.payee_name);
    if (payer && payee && named(row?.issuer_name) === payer) return `Confirm ${formatInvoiceChips(row?.remaining)} Paid To ${payee}`;
    return `Confirm ${formatInvoiceChips(row?.remaining)} Received${payer ? ` From ${payer}` : ''}`;
}

// A club's own folder never marks a union invoice paid, even for a person who
// also runs the union: they mark it in the union's folder (owner, 2026-12-31).
// The same holds for a message card: a union invoice is delivered to the club,
// so it is read there as the club and decided only in the union's folder.
export function clubSideRow(row) {
    if (row?.kind !== 'union') return row;
    const receipts = Array.isArray(row.receipts) && row.receipts.some(receipt => receipt?.can_correct)
        ? row.receipts.map(receipt => ({ ...receipt, can_correct: false })) : row.receipts;
    return row.can_mark_paid === true || receipts !== row.receipts
        ? { ...row, receipts, can_mark_paid: false, decide_in_issuer_folder: row.can_mark_paid === true } : row;
}

export function rowsForWorkspace(rows, isUnion) {
    return isUnion ? rows : rows.map(clubSideRow);
}

export function invoiceAwaitingLabel(row) {
    if (row?.decide_in_issuer_folder === true) return `Mark This Paid In The ${named(row.issuer_name) || 'Union'} Invoices Folder`;
    return `Awaiting ${named(row?.issuer_name) || named(row?.payee_name) || 'The Issuer'} To Mark This Paid`;
}

// Shown to anyone who can read an open invoice they did not issue.
export function isAwaitingConfirmation(row) {
    const remaining = remainingAmount(row);
    return row?.can_mark_paid !== true && remaining !== null && remaining > 0
        && !['paid', 'cancelled', 'disputed'].includes(row?.status);
}

const RAW_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Who marked a payment received. Never blank and never a raw account id.
export function receiptActorName(receipt) {
    const by = named(receipt?.by_name);
    return by && !RAW_ID.test(by) ? by : 'Unnamed Member';
}

// "Marked Paid By kingfish · Wed Dec 2, 5:31 PM CST"
export function invoiceReceiptLine(receipt) {
    const when = invoiceTimeLabel(receipt?.received_at);
    return [`Marked Paid By ${receiptActorName(receipt)}`, when].filter(Boolean).join(' · ');
}

// What the billed side says it sent. It changes no balance.
export function paymentReportLine(report) {
    if (!report || !finite(report.amount)) return null;
    return [`${receiptActorName(report)} Reported ${formatInvoiceChips(report.amount)} Sent`, invoiceTimeLabel(report.reported_at)].filter(Boolean).join(' · ');
}

// One line of this week against last week. A figure either week did not store
// is left out, never shown as zero.
export function comparisonLine(label, now, before, side = null) {
    if (!finite(now) || !finite(before)) return null;
    const say = value => (side && Number(value) !== 0 ? `${side(Number(value))} ${formatInvoiceAmount(Math.abs(Number(value)))}` : formatInvoiceAmount(value));
    return { label, now: say(now), before: say(before) };
}

export function invoiceComparison(row) {
    const calculation = row?.calculation;
    const before = row?.previous;
    if (row?.kind !== 'union' || !calculation?.weekly_collection || !before) return [];
    return [
        comparisonLine('Player Result', calculation.weekly_collection.player_win_loss, before.player_win_loss, value => (value < 0 ? 'Lost' : 'Won')),
        comparisonLine('Rake Generated', calculation.weekly_rake?.rake_generated, before.rake_generated),
        comparisonLine('Club Rakeback Credit', calculation.weekly_collection.rakeback_credit, before.rakeback_credit),
        comparisonLine('Invoice At Issue', calculation.weekly_collection.net_after_advances, before.net_after_advances, value => (value < 0 ? 'To Club' : 'To Union')),
    ].filter(Boolean);
}

// The players and games behind a week's numbers: Club Data for the same club
// and the same Pacific days. Club Data applies its own access rules.
export function clubDataHref(clubId, periodStart, periodEnd) {
    const start = Date.parse(periodStart);
    const end = Date.parse(periodEnd);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(clubId || '') || !Number.isFinite(start) || !Number.isFinite(end) || start >= end) return null;
    const day = time => { const p = parts(time, PACIFIC, { year: 'numeric', month: '2-digit', day: '2-digit' }); return `${p.year}-${p.month}-${p.day}`; };
    return `/hub/club-arena/clubs/${clubId}/data?dataStart=${day(start)}&dataEnd=${day(end - 1)}`;
}

export function invoiceSubline(row) {
    const week = invoiceWeekLabel(row?.period_start, row?.period_end);
    const due = invoiceDueLabel(row?.due_at);
    return [named(row?.number), week && `Week ${week}`, due && `Due ${due}`].filter(Boolean).join(' · ');
}

export function isPayableInvoiceMeta(meta) {
    return !!meta && (meta.invoice_type === 'union_weekly_squareup' || !!meta.source_credit_invoice_id);
}

// Signed club figures use positive for club debt and negative for union debt.
// Keep missing components unavailable even when the invoice itself is zero.
export function weeklyInvoiceCalculation(row) {
    const snapshot = row?.calculation;
    if (!snapshot) return null;
    const line = (label, value) => ({ label, amount: Number.isFinite(value) ? value : null });
    const signed = (value, positive, negative, unknown) => {
        if (!Number.isFinite(value)) return line(unknown, null);
        return line(value < 0 ? negative : positive, Math.abs(value));
    };
    const credit = snapshot.weekly_credit_basis;
    const collection = snapshot.weekly_collection;
    let lines;
    if (row.kind === 'credit' && credit?.version === 1) {
        lines = [
            line('Credit Line', credit.credit_line),
            line('Less Agent Wallet Before Rakeback', credit.agent_wallet_before_rakeback),
            line('Agent Top-Up At Issue', snapshot.issued_amount),
        ];
    } else if (row.kind === 'union' && collection?.version === 1) {
        // Every stored number behind the amount. A figure an older invoice did
        // not store is left out, never shown as zero.
        const split = snapshot.weekly_player_results;
        const rake = snapshot.weekly_rake;
        const stored = (label, value) => (Number.isFinite(value) ? [line(label, value)] : []);
        const result = (game, loss) => (Number.isFinite(loss) ? [line(`${game} Players ${loss < 0 ? 'Won' : 'Lost'}`, Math.abs(loss))] : []);
        const promo = (label, value) => (value > 0 ? [line(label, value)] : []);
        lines = [
            ...result('Cash Game', split?.cash_net_loss),
            ...result('Tournament', split?.tournament_net_loss),
            signed(collection.player_win_loss, 'Players Won', 'Players Lost', 'Player Result'),
            ...stored('Rake Generated', rake?.rake_generated),
            ...stored('Union Fee Kept', rake?.union_fee_kept),
            line('Club Rakeback Credit', collection.rakeback_credit),
            ...promo('Promo Lost In Cash Games', collection.promo_cash),
            ...promo('Promo Lost In Tournaments', collection.promo_event),
            ...promo('Promo Used On Tournament Fees', collection.promo_fees),
            ...promo('Union Promo Credit', collection.union_promo_credit),
            ...(collection.promo_credit_carried > 0 ? [line('Prior Balance Carried', collection.promo_credit_carried)] : []),
            signed(collection.net_before_advances, 'Due To Union Before Advances', 'Due To Club Before Advances', 'Due Before Advances'),
            signed(collection.prior_advance_to_union, 'Advance Paid To Union', 'Advance Paid To Club', 'Advance Payment'),
            signed(collection.net_after_advances, 'Invoice At Issue To Union', 'Invoice At Issue To Club', 'Invoice At Issue'),
        ];
        if (collection.net_after_advances === 0) lines[lines.length - 1] = line('Nothing Owed At Issue', 0);
        if (Number.isFinite(snapshot.issued_amount) && Number.isFinite(row.owed) && row.owed < snapshot.issued_amount) {
            lines.push(line('Credits Applied After Issue', Math.round((snapshot.issued_amount - row.owed) * 100) / 100));
        }
        const results = snapshot.weekly_player_results;
        if (collection.basis === 'player_result_plus_rakeback' && results?.version === 1 &&
            results.sign_convention === 'positive_club_owes_union' && Number.isFinite(results.eco_charge)) {
            const eco = results.eco_charge;
            const label = eco > 0 ? 'ECO Charge To Club' : eco < 0 ? 'ECO Credit To Club' : 'ECO Adjustment';
            for (const part of Array.isArray(snapshot.eco_components) ? snapshot.eco_components : []) {
                if (!Number.isFinite(part?.amount) || part.amount === 0) continue;
                const game = { cash: 'Cash Games', tournament: 'Tournaments', spin: 'Spins', sng: 'Sit And Gos', satellite: 'Satellites' }[part.activity] || 'Other Games';
                const how = Number.isFinite(part.rate) && Number.isFinite(part.base) ? ` (${Math.round(part.rate * 1e6) / 1e4}% Of ${formatInvoiceAmount(part.base)})` : '';
                lines.push(line(`ECO On ${game}${how}`, Math.abs(part.amount)));
            }
            lines.push(line(`${label} (Excluded From Amount Due)`, Math.abs(eco)));
        }
    } else return null;
    return lines;
}

const KNOWN_STATUSES = new Set(['unpaid', 'partial', 'overdue', 'paid', 'cancelled', 'disputed']);

// A display row built only from the delivered message, used while the live
// status loads or when it cannot be read. It never claims a payment state or
// a direction the message does not carry.
export function invoiceRowFromMeta(meta) {
    if (!isPayableInvoiceMeta(meta)) return null;
    const lines = meta.lines || {};
    const union = meta.invoice_type === 'union_weekly_squareup';
    const owed = finite(meta.amount) ? Math.abs(Number(meta.amount)) : null;
    let payer = null;
    let payee = null;
    if (union && named(lines.union_name) && named(lines.club_name)) {
        [payer, payee] = lines.direction === 'union owes club' ? [lines.union_name, lines.club_name] : [lines.club_name, lines.union_name];
    }
    const details = union ? [['Fees Generated', lines.rake_generated], ['Club Rakeback', lines.rakeback_due], ['Union Fee', lines.union_fee_kept],
        ['ECO', lines.eco_amount], ['Presettlements', lines.presettled]].filter(([, amount]) => finite(amount)).map(([label, amount]) => ({ label, amount: Number(amount) })) : [];
    return {
        id: meta.invoice_id || null,
        number: meta.invoice_number || null,
        kind: union ? 'union' : 'credit',
        title: union ? 'Weekly Union Settlement' : 'Agent Wallet Top-Up',
        payer_name: payer,
        payee_name: payee,
        issuer_name: union ? named(lines.union_name) : null,
        purpose: null,
        details,
        ...(lines.weekly_credit_basis?.version === 1 || lines.weekly_collection?.version === 1
            ? { calculation: { weekly_credit_basis: lines.weekly_credit_basis, weekly_collection: lines.weekly_collection,
                weekly_player_results: lines.weekly_player_results, eco_components: lines.eco_components,
                weekly_rake: { rake_generated: lines.rake_generated, union_fee_kept: lines.union_fee_kept }, issued_amount: owed } } : {}),
        period_start: lines.period_start || meta.period_start || null,
        period_end: lines.period_end || meta.period_end || null,
        due_at: meta.due_at || null,
        owed,
        paid: null,
        remaining: null,
        status: KNOWN_STATUSES.has(meta.status) ? meta.status : null,
        nothing_owed: owed === 0,
        can_mark_paid: false,
        receipts: [],
        club_id: meta.club_id || null,
        club_name: union ? lines.club_name || null : null,
    };
}

// Mark-paid requests. Each invoice keeps one operation id until the server
// gives a definite answer, so a retry after a network failure is the same
// request and can never record a payment twice.
export function markPaidRequestItems(rows, pending, newId = () => globalThis.crypto.randomUUID()) {
    return rows.map(row => {
        const expected = remainingAmount(row);
        const kept = pending?.get(row.id);
        const item = kept && kept.expected_remaining === expected ? kept
            : { invoice_id: row.id, operation_id: newId(), expected_remaining: expected };
        pending?.set(row.id, item);
        return item;
    });
}

export function markPaidFailure(status, data) {
    if (status === 409) return { kind: 'conflict', retry: false,
        message: 'This Invoice Changed Or Was Already Marked Paid. Showing The Latest Status.' };
    if (status === 403) return { kind: 'forbidden', retry: false, message: 'You Are Not Allowed To Mark This Invoice Paid.' };
    if (status === 401) return { kind: 'signed_out', retry: false, message: 'Please Sign In Again To Mark This Invoice Paid.' };
    if (status === 400) return { kind: 'invalid', retry: false,
        message: named(data?.error) ? `This Invoice Could Not Be Marked Paid: ${data.error}` : 'This Invoice Could Not Be Marked Paid.' };
    return { kind: 'network', retry: true, message: 'Connection Problem. Nothing Was Lost. Tap Confirm Again To Finish.' };
}

// send(body) resolves { ok, status, data } or rejects on a network failure.
export async function submitMarkPaid(rows, { send, pending, newId } = {}) {
    const items = markPaidRequestItems(rows, pending, newId);
    let response;
    try { response = await send({ action: 'mark_paid', items }); }
    catch { throw Object.assign(new Error(markPaidFailure(0).message), markPaidFailure(0)); }
    if (response.ok && response.data?.success === true) {
        for (const row of rows) pending?.delete(row.id);
        return response.data;
    }
    const failure = markPaidFailure(response.status, response.data);
    if (!failure.retry) for (const row of rows) pending?.delete(row.id);
    throw Object.assign(new Error(failure.message), failure);
}

export function sumRemaining(rows) {
    return Math.round(rows.reduce((total, row) => total + (remainingAmount(row) || 0), 0) * 100) / 100;
}

// Balance Board (union workspace). A club's net is what it owes the union
// minus what the union owes it, so a positive net is money coming to the union.
export const BALANCE_BOARD_POLL_MS = 30000;

export function balanceDirectionDisplay(club) {
    if (club?.direction === 'owes_union') return { key: 'owes_union', label: 'Owes The Union', tone: 'paid' };
    if (club?.direction === 'owed_by_union') return { key: 'owed_by_union', label: 'Union Owes', tone: 'danger' };
    return { key: 'settled', label: 'Settled', tone: 'muted' };
}

// The big number on a club row: always the size of the balance, with the
// direction said in words beside it.
export function balanceNetAmount(club) {
    return finite(club?.net) ? Math.abs(Number(club.net)) : null;
}

export function balanceOpenLabel(count) {
    const n = Number(count) || 0;
    return n === 0 ? 'No Open Invoices' : n === 1 ? '1 Open Invoice' : `${n} Open Invoices`;
}

export function balanceOverdueLabel(club) {
    const days = Number(club?.days_overdue) || 0;
    if (days <= 0 || !(Number(club?.overdue_count) > 0)) return null;
    const week = invoiceWeekLabel(club.oldest_week_start, club.oldest_week_end);
    return `Oldest ${days === 1 ? '1 Day' : `${days} Days`} Overdue${week ? ` (Week ${week})` : ''}`;
}

// The closed week, one line per club: its union invoice, its agents' bills and
// how many agents got their statement.
export function balanceWeekLines(club) {
    const invoice = club?.week_invoice;
    const agents = club?.agent_bills;
    const lines = [];
    if (!invoice) lines.push({ key: 'invoice', text: 'No Union Invoice For This Week', tone: 'warning' });
    else {
        const status = invoiceStatusDisplay(invoice);
        const amount = invoice.nothing_owed === true ? null : formatInvoiceAmount(invoice.owed);
        lines.push({ key: 'invoice', tone: status.tone, text: [named(invoice.number) || 'Invoice', amount, status.label, invoice.delivered === false && 'Not Delivered'].filter(Boolean).join(' · ') });
        const report = paymentReportLine(invoice.reported);
        if (report) lines.push({ key: 'report', text: report, tone: 'warning' });
    }
    const open = Number(agents?.open_count) || 0;
    if (open > 0) lines.push({ key: 'agents', tone: Number(agents.overdue_count) > 0 ? 'danger' : 'muted',
        text: `Agents Owe ${formatInvoiceAmount(agents.open_amount)} On ${open} ${open === 1 ? 'Bill' : 'Bills'}${Number(agents.overdue_count) > 0 ? ` · ${agents.overdue_count} Overdue` : ''}` });
    else if (Number(agents?.week_billed) > 0) lines.push({ key: 'agents', text: `Agent Bills Paid ${agents.week_paid} Of ${agents.week_billed}`, tone: 'muted' });
    const sent = Number(club?.statements_sent) || 0;
    lines.push({ key: 'statements', text: sent === 1 ? '1 Agent Statement Sent' : `${sent} Agent Statements Sent`, tone: 'muted' });
    return lines;
}

export function balanceLastPaymentLine(club) {
    const last = club?.last_payment;
    if (!last || !finite(last.amount)) return null;
    const when = invoiceTimeLabel(last.received_at);
    return [`Last Paid ${formatInvoiceAmount(last.amount)} By ${receiptActorName(last)}`, when].filter(Boolean).join(' · ');
}

// "6:51 PM CST"
export function invoiceClockLabel(value) {
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return null;
    const p = parts(time, CHICAGO, { hour: 'numeric', minute: '2-digit', hour12: true, timeZoneName: 'short' });
    return `${p.hour}:${p.minute} ${String(p.dayPeriod || '').toUpperCase()} ${p.timeZoneName}`;
}

export function balanceUpdatedLabel(asOf) {
    const clock = invoiceClockLabel(asOf);
    return clock ? `Updated ${clock}` : null;
}

// The Outstanding list narrowed to one club from the Balance Board.
export function rowsForClub(rows, clubId) {
    if (!Array.isArray(rows)) return [];
    return clubId ? rows.filter(row => row?.club_id === clubId) : rows;
}

// Paid History rows: "Kings Club Paid Midway Union".
export function paidHistoryHeadline(row) {
    const payer = named(row?.payer_name);
    const payee = named(row?.payee_name);
    return payer && payee ? `${payer} Paid ${payee}` : named(row?.title) || 'Payment Recorded';
}

export function paidHistoryDetail(row) {
    return [named(row?.number), named(row?.reference) && `Reference ${row.reference.trim()}`].filter(Boolean).join(' · ');
}

// Unpaid invoice reminders (fn_send_invoice_reminders) are Messenger messages
// from the system sender whose metadata lists the invoices. Each listed
// invoice opens its delivered invoice thread when the recipient has one,
// otherwise that workspace's Outstanding Invoices, where Mark as Paid lives.
// Links are built here from ids only, never taken from the message.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isInvoiceReminderMeta(meta) {
    return meta?.kind === 'invoice_reminder' && ['before_due', 'nudge', 'flag'].includes(meta?.stage)
        && Array.isArray(meta?.items) && meta.items.length > 0;
}

// Any account can put metadata on its own message, so the card is drawn only
// for the platform sender, whose id a client cannot choose (same rule as the
// Reliability Controller messages).
export function invoiceReminderMessageMeta(message) {
    if (!message || message.is_deleted) return null;
    const meta = message.media_metadata || message.metadata;
    if (!isInvoiceReminderMeta(meta)) return null;
    if (String(message.sender_id || '').toLowerCase() !== RELIABILITY_PLATFORM_SENDER_ID) return null;
    return meta;
}

export function invoiceReminderHref(item) {
    if (UUID_RE.test(String(item?.link_conversation_id || ''))) return `/hub/messenger?conversation=${item.link_conversation_id}`;
    if (UUID_RE.test(String(item?.link_club_id || ''))) return `/hub/messenger?clubId=${item.link_club_id}&folder=invoices`;
    return '/hub/messenger';
}

export function invoiceReminderHeading(meta) {
    return meta?.stage === 'flag' ? 'Unpaid Invoices Flagged' : meta?.stage === 'before_due' ? 'Invoice Due Soon' : 'Invoice Payment Reminder';
}

export function invoiceReminderSubheading(meta) {
    const count = Array.isArray(meta?.items) ? meta.items.length : 0;
    if (meta?.stage === 'flag') return count === 1 ? 'Still Unpaid 5 Days After It Was Issued' : `${count} Invoices Still Unpaid 5 Days After They Were Issued`;
    if (meta?.stage === 'before_due') return count === 1 ? 'Due Within 24 Hours' : `${count} Invoices Due Within 24 Hours`;
    return count === 1 ? 'Open For More Than 48 Hours' : `${count} Invoices Open For More Than 48 Hours`;
}
