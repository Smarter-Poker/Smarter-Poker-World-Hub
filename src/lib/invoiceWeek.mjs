// Plain words for the Weekly view: who was sent each document and whether they
// opened it, this week so far, twelve weeks side by side, and the whole week as
// one book. Pure functions; every figure comes from the server untouched.
import { formatInvoiceAmount, invoiceStatusDisplay, invoiceTimeLabel, invoiceWeekLabel } from './invoiceDisplay.mjs';

const finite = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
const list = value => (Array.isArray(value) ? value : []);
const plural = (n, one, many = `${one}s`) => `${Number(n).toLocaleString('en-US')} ${Number(n) === 1 ? one : many}`;

export function documentKey(doc) {
    return doc?.kind === 'statement' ? `statement:${doc.club_id}:${doc.agent_user_id}` : `invoice:${doc?.invoice_id}`;
}

export function deliveryDisplay(doc) {
    const people = doc?.kind === 'statement' ? (doc.sent_at ? [doc] : []) : list(doc?.recipients);
    if (!people.length) return { key: 'not_sent', label: 'Not Sent', tone: 'danger', when: null };
    const opened = people.map(p => p.opened_at).filter(Boolean).sort();
    const sent = people.map(p => p.resent_at || p.sent_at).filter(Boolean).sort().at(-1);
    if (opened.length) return { key: 'opened', label: 'Opened', tone: 'paid', when: invoiceTimeLabel(opened[0]) };
    if (doc.quiet === true && !doc.resent_at) return { key: 'quiet', label: 'Sent, No Activity', tone: 'muted', when: invoiceTimeLabel(sent) };
    return { key: 'sent', label: 'Sent, Not Opened', tone: 'warning', when: invoiceTimeLabel(sent) };
}

export function weekDocuments(book) {
    return [...list(book?.invoices), ...list(book?.statements)];
}

export function deliveryCounts(docs) {
    const counts = { total: docs.length, opened: 0, sent: 0, quiet: 0, not_sent: 0 };
    for (const doc of docs) counts[deliveryDisplay(doc).key] += 1;
    return counts;
}

// The ones that need somebody first: never sent, then sent and not opened.
const ORDER = { not_sent: 0, sent: 1, opened: 2, quiet: 3 };
export function filterDocuments(docs, filter = 'all') {
    const shown = filter === 'all' ? docs : docs.filter(doc => deliveryDisplay(doc).key === filter);
    // Inside each group the biggest money comes first; an agent with no play comes last.
    const size = doc => Math.max(Math.abs(Number(doc.rake) || 0), Math.abs(Number(doc.win_loss) || 0), Math.abs(Number(doc.owed) || 0));
    return [...shown].sort((a, b) => ORDER[deliveryDisplay(a).key] - ORDER[deliveryDisplay(b).key] || size(b) - size(a));
}

export function documentFigures(doc) {
    if (doc?.kind === 'statement' && !Number(doc.rake) && !Number(doc.win_loss)) return ['No Play This Week', plural(doc.people || 0, 'Person', 'People')].join(' · ');
    if (doc?.kind === 'statement') return [`Rake ${formatInvoiceAmount(doc.rake)}`, finite(doc.net_kept) && `Keeps ${formatInvoiceAmount(doc.net_kept)}`, plural(doc.people || 0, 'Person', 'People')].filter(Boolean).join(' · ');
    if (doc?.nothing_owed === true) return 'Nothing Owed';
    return [doc?.number, formatInvoiceAmount(doc?.owed), invoiceStatusDisplay(doc).label].filter(Boolean).join(' · ');
}

export function resendRequest(doc, periodEnd) {
    return doc?.kind === 'statement'
        ? { action: 'resend', kind: 'statement', clubId: doc.club_id, agentId: doc.agent_user_id, periodEnd }
        : { action: 'resend', kind: 'invoice', invoiceId: doc.invoice_id };
}

export function winLossText(value) {
    if (!finite(value)) return null;
    const n = Number(value);
    return n === 0 ? 'Even' : `${n < 0 ? 'Lost' : 'Won'} ${formatInvoiceAmount(Math.abs(n))}`;
}

export function runningClubLine(club) {
    return [`Rake ${formatInvoiceAmount(club?.rake)}`, winLossText(club?.win_loss) && `Players ${winLossText(club.win_loss)}`, plural(club?.people || 0, 'Player')].filter(Boolean).join(' · ');
}

export function runningEstimate(club, isUnion) {
    if (!finite(club?.estimate) || !club?.direction) return { amount: null, label: 'No Estimate Yet', tone: 'muted' };
    const amount = Math.abs(Number(club.estimate));
    if (club.direction === 'settled' || amount === 0) return { amount: 0, label: 'Even', tone: 'muted' };
    const owes = club.direction === 'owes_union';
    return { amount, tone: owes === isUnion ? 'paid' : 'danger', label: owes ? (isUnion ? 'Would Owe The Union' : 'You Would Owe The Union') : (isUnion ? 'Union Would Owe' : 'The Union Would Owe You') };
}

export function flagText(flag) {
    const who = flag?.kind?.startsWith('club') ? flag.club_name : `${flag?.name} (${flag?.club_name})`;
    if (flag?.kind === 'agent_gone') return `${who} Had A Statement Last Week And Is No Longer An Active Agent.`;
    return `${who}: Rake ${formatInvoiceAmount(flag?.rake)}, Usually About ${formatInvoiceAmount(flag?.usual)}.`;
}

// One bar per week, widest week full. Oldest first from the server, newest shown first.
export function historyRows(history) {
    const weeks = list(history?.weeks).filter(week => Number.isFinite(Date.parse(week?.period_end)));
    const top = Math.max(0, ...weeks.map(week => Number(week.rake) || 0));
    return [...weeks].reverse().map(week => ({
        key: week.period_end,
        week: invoiceWeekLabel(new Date(Date.parse(week.period_end) - 6.5 * 86400000).toISOString(), week.period_end)?.replace(/^\w+ (.*?) To \w+ (.*), \d{4}$/, '$1 To $2') || '',
        rake: formatInvoiceAmount(week.rake), share: top > 0 ? Math.max(2, Math.round((Number(week.rake) || 0) / top * 100)) : 0,
        net: formatInvoiceAmount(Math.abs(Number(week.net) || 0)), sign: Number(week.net) > 0 ? 'in' : Number(week.net) < 0 ? 'out' : 'even',
        result: winLossText(week.win_loss), rakeback: formatInvoiceAmount(week.rakeback),
    }));
}

export function historyNetLabel(kind, sign) {
    if (sign === 'even') return 'Even';
    if (kind === 'agent') return sign === 'in' ? 'You Kept' : 'Paid Out';
    if (kind === 'union') return sign === 'in' ? 'To Collect' : 'To Pay';
    return sign === 'in' ? 'From The Union' : 'To The Union';
}

const number = value => (finite(value) ? Math.round(Number(value) * 100) / 100 : null);
const sentText = doc => { const d = deliveryDisplay(doc); return [d.label, d.when].filter(Boolean).join(' · '); };

// The whole week, every club and agent, as one spreadsheet or page.
export function weekBookDocument(book) {
    if (!book) return null;
    const week = invoiceWeekLabel(book.week?.period_start, book.week?.period_end);
    const invoices = list(book.invoices);
    const statements = list(book.statements);
    const owes = doc => (doc.nothing_owed === true ? 'Nobody' : doc.direction === 'union owes club' ? 'The Union' : doc.name);
    return {
        name: `${book.scope_name || 'Week'} ${String(book.week?.period_end || '').slice(0, 10)}`,
        title: `${book.scope_name || 'Weekly'} · Every Invoice And Statement`,
        headline: null,
        facts: [['Week', week], ['Invoices', invoices.length], ['Agent Statements', statements.length]].filter(([, value]) => value !== null && value !== undefined),
        tables: [
            { title: 'Invoices', columns: ['Name', 'Number', 'Who Owes', 'Chips Owed', 'Chips Paid', 'Chips Remaining', 'Status', 'Rake', 'Player Result Chips', 'Rakeback', 'Delivery'],
                rows: invoices.map(d => [d.name, d.number || '', owes(d), number(d.owed), number(d.paid), number(d.remaining), invoiceStatusDisplay(d).label, number(d.rake), number(d.win_loss), number(d.rakeback), sentText(d)]) },
            { title: 'Agent Statements', columns: ['Club', 'Agent', 'Role', 'People', 'Rake', 'Player Result Chips', 'Rakeback Earned', 'Rakeback Paid To Players', 'Rakeback Passed To Agents', 'Net Kept Chips', 'Delivery'],
                rows: statements.map(d => [d.club_name, d.name, String(d.role || 'agent').replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase()), Number(d.people) || 0, number(d.rake), number(d.win_loss), number(d.rakeback_earned), number(d.paid_to_players), number(d.passed_to_agents), number(d.net_kept), sentText(d)]) },
        ].filter(table => table.rows.length > 0),
    };
}

// A week boundary the server will snap: half a week inside the week wanted.
export function shiftPeriodEnd(periodEnd, weeks) {
    const time = Date.parse(periodEnd);
    return Number.isFinite(time) ? new Date(time + weeks * 7 * 86400000 + 43200000).toISOString() : null;
}
