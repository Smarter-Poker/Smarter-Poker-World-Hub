// Plain-language display for the weekly agent statement. Pure functions only:
// the Messenger card reads every word and number from here. Nothing is
// recomputed; the figures are the stored amounts the Monday run certified.
import { comparisonLine, formatInvoiceAmount, invoiceStatusDisplay, invoiceTimeLabel, invoiceWeekLabel } from './invoiceDisplay.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const named = value => (typeof value === 'string' && value.trim() ? value.trim() : null);
const finite = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));

export const formatStatementAmount = formatInvoiceAmount;

export function isAgentStatementMeta(meta) {
    return meta?.kind === 'agent_weekly_statement' && UUID.test(meta.club_id || '') && UUID.test(meta.agent_user_id || '')
        && Number.isFinite(Date.parse(meta.period_start));
}

export const STATEMENT_PAGE = 50;

export function validStatementRequest({ clubId, agentId, weekStart, membersOf = null, full = false, linesFrom = null } = {}) {
    if (linesFrom !== null && (!Number.isInteger(linesFrom) || linesFrom < 1 || linesFrom > 5000)) return false;
    if ((membersOf !== null && !UUID.test(membersOf || '')) || typeof full !== 'boolean') return false;
    if (!UUID.test(clubId || '') || !UUID.test(agentId || '')) return false;
    if (typeof weekStart !== 'string' || weekStart.length > 64) return false;
    const time = Date.parse(weekStart);
    return Number.isFinite(time) && time > Date.UTC(2020, 0, 1) && time < Date.now() + WEEK_MS;
}

// What the reader sends: the first page of lines, and each sub agent's people only
// as a count, unless one branch (membersOf), the next lines (linesFrom) or the whole
// statement (full) is asked for. The biggest statement is hundreds of rows.
export function statementForWire(statement, { membersOf = null, full = false, linesFrom = null } = {}) {
    const lines = Array.isArray(statement?.lines) ? statement.lines : null;
    if (!lines || full) return statement;
    if (membersOf) return { success: true, members_of: membersOf, members: lines.find(line => line?.user_id === membersOf)?.members || [] };
    const light = lines.map(line => ({ ...line, member_count: Array.isArray(line?.members) ? line.members.length : 0, members: [] }));
    if (linesFrom) return { success: true, lines_from: linesFrom, line_count: lines.length, lines: light.slice(linesFrom, linesFrom + STATEMENT_PAGE) };
    return { ...statement, line_count: lines.length, lines: light.slice(0, STATEMENT_PAGE) };
}

// An instant inside the week before or after, for Earlier Week and Later Week.
// The database snaps any instant to its accounting week.
export function shiftStatementWeek(periodStart, weeks) {
    const time = Date.parse(periodStart);
    if (!Number.isFinite(time) || !Number.isInteger(weeks)) return null;
    return new Date(time + weeks * WEEK_MS + 12 * 60 * 60 * 1000).toISOString();
}

// A later week exists only once that week has closed.
export function canShowLaterWeek(statement, now = Date.now()) {
    const end = Date.parse(statement?.week?.period_end);
    return Number.isFinite(end) && end + WEEK_MS <= now;
}

// "Mon Nov 23 To Sun Nov 29, 2026"
export function statementWeekLabel(statement) {
    return invoiceWeekLabel(statement?.week?.period_start, statement?.week?.period_end) || 'Week Unavailable';
}

// "Closed Mon Nov 30, 2:00 AM CST"
export function statementClosedLabel(statement) {
    const when = invoiceTimeLabel(statement?.week?.period_end);
    return when ? `Closed ${when}` : null;
}

// The one sentence that matters: who owes whom, and how much.
export function statementHeadline(statement) {
    const line = statement?.bottom_line;
    const other = named(line?.counterparty) || named(statement?.club?.name) || 'The Club';
    if (!line || !finite(line.amount)) return 'Statement Unavailable';
    if (line.document === 'receipt' && line.status === 'paid') return `${other} Paid You ${formatStatementAmount(line.amount)}`;
    if (line.direction === 'agent_owes_club') {
        const remaining = line.remaining ?? line.amount;
        if (!finite(remaining)) return 'Statement Unavailable';
        if (line.status === 'paid' || Number(remaining) === 0) return 'Nothing Owed This Week';
        return `You Owe ${other} ${formatStatementAmount(remaining)}`;
    }
    if (line.direction === 'club_owes_agent' || line.direction === 'upline_owes_agent') return `${other} Owes You ${formatStatementAmount(line.amount)}`;
    return 'Nothing Owed This Week';
}

export function statementTone(statement) {
    const direction = statement?.bottom_line?.direction;
    if (direction === 'agent_owes_club') return statement.bottom_line.status === 'paid' ? 'paid' : 'warning';
    if (direction === 'club_owes_agent' || direction === 'upline_owes_agent') return 'paid';
    return 'muted';
}

// "Invoice CA-2026-00033354 · Unpaid" or "Receipt CA-2026-00033370 · Paid To Your Wallet".
export function statementDocumentLine(statement) {
    const line = statement?.bottom_line;
    if (!line || line.direction === 'none' || !named(line.number)) return null;
    if (line.document === 'invoice') {
        const status = invoiceStatusDisplay({ status: line.status }).label;
        return `Invoice ${line.number} · ${status}`;
    }
    const numbers = Array.isArray(line.numbers) ? line.numbers.filter(named) : [];
    const label = numbers.length > 1 ? `Receipts ${numbers.join(', ')}` : `Receipt ${line.number}`;
    return `${label} · Paid To Your Wallet`;
}

export function statementStatusDisplay(statement) {
    const line = statement?.bottom_line;
    if (!line || line.direction === 'none') return { key: 'nothing_owed', label: 'Nothing Owed', tone: 'muted' };
    if (line.document === 'invoice') return invoiceStatusDisplay({ status: line.status });
    return { key: 'paid', label: 'Paid', tone: 'paid' };
}

// Rows for the Player / Rake / Rakeback table, in the stored order: your own
// play first, then players and sub agents by rake.
// A sub agent's row carries `members`: that sub agent and everyone under them.
const winLossText = value => (!finite(value) ? null
    : Number(value) < 0 ? `Lost ${formatStatementAmount(Math.abs(Number(value)))}`
    : Number(value) > 0 ? `Won ${formatStatementAmount(value)}` : 'Even');

function numbersText(line) {
    return [
        winLossText(line?.win_loss),
        finite(line?.cash_rake) && Number(line.cash_rake) !== 0 ? `Cash Rake ${formatStatementAmount(line.cash_rake)}` : null,
        finite(line?.tournament_rake) && Number(line.tournament_rake) !== 0 ? `Tournament Rake ${formatStatementAmount(line.tournament_rake)}` : null,
        finite(line?.agent_rakeback) && Number(line.agent_rakeback) !== 0 ? `Agent Rakeback ${formatStatementAmount(line.agent_rakeback)}` : null,
    ].filter(Boolean).join(' · ') || null;
}

export function statementRows(statement) {
    return rowsFrom(Array.isArray(statement?.lines) ? statement.lines : []);
}

function rowsFrom(lines) {
    return lines.map((line, index) => {
        const name = named(line?.name) || 'Player';
        const people = Number(line?.people) || 1;
        const hands = Number(line?.hands) || 0;
        const tournaments = Number(line?.tournaments) || 0;
        const detail = [
            line?.kind === 'sub_agent' ? `Sub Agent · ${people} ${people === 1 ? 'Player' : 'Players'}` : null,
            hands ? `${hands.toLocaleString('en-US')} ${hands === 1 ? 'Hand' : 'Hands'}` : null,
            tournaments ? `${tournaments.toLocaleString('en-US')} ${tournaments === 1 ? 'Tournament' : 'Tournaments'}` : null,
        ].filter(Boolean).join(' · ');
        return {
            key: `${line?.user_id || 'line'}:${index}`,
            name: line?.kind === 'self' ? `${name} (Your Play)` : name,
            detail: detail || null,
            numbers: numbersText(line),
            level: Math.max(0, (Number(line?.level) || 2) - 2),
            userId: UUID.test(line?.user_id || '') ? line.user_id : null,
            memberCount: Math.max(Number(line?.member_count) || 0, Array.isArray(line?.members) ? line.members.length : 0),
            members: Array.isArray(line?.members) && line.members.length > 1 ? rowsFrom(line.members) : [],
            rake: formatStatementAmount(line?.rake),
            rakeback: formatStatementAmount(line?.rakeback),
        };
    });
}

export function statementMemberRows(members) {
    return rowsFrom(Array.isArray(members) ? members : []);
}

// Totals block. Only figures the book stores; rows with no value are dropped.
export function statementTotals(statement) {
    const t = statement?.totals || {};
    const rows = [
        [Number(t.win_loss) < 0 ? 'Players Lost' : 'Players Won', finite(t.win_loss) ? Math.abs(Number(t.win_loss)) : null],
        ['Cash Rake', t.cash_rake],
        ['Tournament Rake', t.tournament_rake],
        ['Total Rake', t.total_rake],
        ['Rakeback On Your Own Play', t.own_play_commission],
        ['Rakeback On Your Downline', t.downline_commission],
        ['Your Rakeback Earned', t.rakeback_earned],
        ['Passed To Sub Agents', t.passed_to_sub_agents],
        ['Players Rakeback Paid', t.players_rakeback_paid],
        ['Net You Keep', t.net_kept],
    ];
    return rows.filter(([label, value]) => finite(value) && (Number(value) !== 0 || label !== 'Passed To Sub Agents'))
        .map(([label, value]) => ({ label, value: formatStatementAmount(value), strong: label === 'Net You Keep' }));
}

export function statementRateLabel(statement) {
    const rate = statement?.totals?.rate;
    if (!finite(rate)) return null;
    const pct = Math.round(Number(rate) * 10000) / 100;
    return `Rakeback Rate ${pct}%`;
}

export function statementUnavailableText(statement) {
    if (statement?.status === 'week_open') return 'This Week Is Still Open. The Statement Arrives Monday Morning.';
    if (statement?.status === 'not_ready') return 'The Weekly Close Has Not Finished For This Week Yet.';
    return 'No Statement For This Week.';
}

// This week against the agent's own stored book for the week before.
export function statementComparison(statement) {
    const now = statement?.totals;
    const before = statement?.previous;
    if (!now || !before) return [];
    return [
        comparisonLine('Player Result', now.win_loss, before.win_loss, value => (value < 0 ? 'Lost' : 'Won')),
        comparisonLine('Total Rake', now.total_rake, before.total_rake),
        comparisonLine('Your Rakeback Earned', now.rakeback_earned, before.rakeback_earned),
        comparisonLine('Net You Keep', now.net_kept, before.net_kept),
    ].filter(Boolean);
}
