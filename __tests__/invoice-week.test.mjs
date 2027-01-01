import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as week from '../src/lib/invoiceWeek.mjs';
import { documentCsv, documentHtml } from '../src/lib/accountingDocument.mjs';
import { INVOICE_TONES, invoiceQuestionHref, isInvoiceReminderMeta, invoiceReminderHeading } from '../src/lib/invoiceDisplay.mjs';
import { invoiceSkin } from '../src/lib/invoiceSkin.mjs';
import { STATEMENT_PAGE, statementForWire, validStatementRequest } from '../src/lib/statementDisplay.mjs';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const ID = '11111111-1111-4111-8111-111111111111';
const statement = (extra = {}) => ({ kind: 'statement', club_id: ID, club_name: 'KINGS CLUB', agent_user_id: '22222222-2222-4222-8222-222222222222', name: 'Agent One', role: 'super_agent',
    people: 4, rake: 100, win_loss: -50, rakeback_earned: 40, paid_to_players: 10, passed_to_agents: 5, net_kept: 25, sent_at: '2026-12-28T16:00:00Z', opened_at: null, resent_at: null, quiet: false, can_resend: true, ...extra });
const invoice = (extra = {}) => ({ kind: 'invoice', invoice_id: '33333333-3333-4333-8333-333333333333', number: 'MIDWAY-9', name: 'KINGS CLUB', club_name: 'KINGS CLUB', direction: 'club owes union',
    owed: 1000.5, paid: 0, remaining: 1000.5, status: 'unpaid', rake: 2000, win_loss: -10, rakeback: 900, can_resend: true, recipients: [{ name: 'Owner', sent_at: '2026-12-28T16:00:00Z', opened_at: null }], ...extra });
const book = { scope_name: 'Midway Union', is_union: true, week: { period_start: '2026-12-21T08:00:00Z', period_end: '2026-12-28T08:00:00Z' }, invoices: [invoice()], statements: [statement(), statement({ name: '=HYPERLINK("x")', sent_at: null })] };

test('a document never delivered says Not Sent, one not read says so, and a read one says Opened', () => {
    assert.equal(week.deliveryDisplay(statement({ sent_at: null })).label, 'Not Sent');
    assert.equal(week.deliveryDisplay(invoice({ recipients: [] })).label, 'Not Sent');
    assert.equal(week.deliveryDisplay(statement()).label, 'Sent, Not Opened');
    assert.equal(week.deliveryDisplay(statement({ quiet: true })).label, 'Sent, No Activity');
    assert.equal(week.deliveryDisplay(statement({ opened_at: '2026-12-29T16:00:00Z' })).label, 'Opened');
    const counts = week.deliveryCounts(week.weekDocuments(book));
    assert.deepEqual(counts, { total: 3, opened: 0, sent: 2, quiet: 0, not_sent: 1 });
    assert.equal(week.filterDocuments(week.weekDocuments(book))[0].sent_at, null, 'never sent comes first');
});

test('the biggest money nobody was sent comes first, and an agent with no play says so and comes last', () => {
    const unsent = (name, rake, win_loss = 0) => statement({ name, rake, win_loss, sent_at: null });
    const docs = [unsent('Quiet', 0), unsent('Small', 5), unsent('Big', 900), unsent('Loser', 0, -400), statement({ name: 'Sent', rake: 99999 })];
    assert.deepEqual(week.filterDocuments(docs).map(d => d.name), ['Big', 'Loser', 'Small', 'Quiet', 'Sent']);
    assert.equal(week.documentFigures(docs[0]), 'No Play This Week · 4 People');
});

test('the whole week is one file with every invoice and statement, and a name cannot run as a formula', () => {
    const doc = week.weekBookDocument(book);
    assert.deepEqual(doc.tables.map(t => t.rows.length), [1, 2]);
    for (const table of doc.tables) for (const row of table.rows) assert.equal(row.length, table.columns.length);
    const csv = documentCsv(doc);
    assert.match(csv, /MIDWAY-9/); assert.match(csv, /Not Sent/); assert.doesNotMatch(csv, /(^|,|")=HYPERLINK/m);
    assert.match(documentHtml(doc), /Agent Statements/);
});

test('this week so far reads from the viewer side and never as final', () => {
    const owes = { estimate: 120, direction: 'owes_union' };
    assert.deepEqual([week.runningEstimate(owes, true).label, week.runningEstimate(owes, true).tone], ['Would Owe The Union', 'paid']);
    assert.deepEqual([week.runningEstimate(owes, false).label, week.runningEstimate(owes, false).tone], ['You Would Owe The Union', 'danger']);
    assert.equal(week.runningEstimate({ estimate: null }, true).label, 'No Estimate Yet');
    assert.match(read('../src/components/messenger/InvoiceWeek.jsx'), /Not Final\. These Numbers Change Until The Week Closes/);
});

test('twelve weeks run newest first with one bar each', () => {
    const rows = week.historyRows({ weeks: [{ period_end: '2026-12-21T08:00:00Z', rake: 50, net: 5, win_loss: 0 }, { period_end: '2026-12-28T08:00:00Z', rake: 100, net: -7, win_loss: -3 }] });
    assert.deepEqual(rows.map(r => [r.week, r.share, r.sign, r.result]), [['Dec 21 To Dec 27', 100, 'out', 'Lost 3.00'], ['Dec 14 To Dec 20', 50, 'in', 'Even']]);
});

test('Ask carries the line being asked about, unsent, and refuses a bad invoice id', () => {
    const href = invoiceQuestionHref(ID, null, 'My Question Is About Rake: ');
    assert.equal(new URLSearchParams(href.split('?')[1]).get('draft'), 'My Question Is About Rake:');
    assert.equal(invoiceQuestionHref('nope', null, 'x'), null);
    assert.match(read('../pages/hub/messenger.js'), /result\.question\.text, draftText\.slice\(0, 300\)/);
});

test('the before due reminder renders, and no other unknown stage does', () => {
    const meta = { kind: 'invoice_reminder', stage: 'before_due', items: [{}] };
    assert.equal(isInvoiceReminderMeta(meta), true); assert.equal(invoiceReminderHeading(meta), 'Invoice Due Soon');
    assert.equal(isInvoiceReminderMeta({ ...meta, stage: 'later' }), false);
});

test('a big statement arrives a page at a time and no line is lost or repeated', () => {
    const lines = Array.from({ length: 130 }, (_, n) => ({ user_id: `u${n}`, members: [] }));
    const first = statementForWire({ success: true, available: true, totals: { total_rake: 9 }, lines });
    assert.equal(first.lines.length, STATEMENT_PAGE); assert.equal(first.line_count, 130);
    const got = [...first.lines];
    while (got.length < first.line_count) got.push(...statementForWire({ lines }, { linesFrom: got.length }).lines);
    assert.deepEqual(got.map(l => l.user_id), lines.map(l => l.user_id));
    assert.equal(statementForWire({ lines }, { full: true }).lines.length, 130, 'downloads still carry everyone');
    assert.equal(validStatementRequest({ clubId: ID, agentId: ID, weekStart: '2026-12-21T08:00:00Z', linesFrom: -1 }), false);
});

test('every invoice colour is readable on the metal card', () => {
    const light = hex => { const c = hex.match(/\w\w/g).map(x => parseInt(x, 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const skin = invoiceSkin({});
    const lightest = light(skin.card.match(/#\w{6}/)[0]);
    for (const [name, hex] of [...Object.entries(INVOICE_TONES), ['text', skin.text], ['second', skin.textSec], ['link', skin.blue]])
        assert.ok((light(hex) + 0.05) / (lightest + 0.05) >= 4.5, `${name} ${hex}`);
});

test('no invoice screen is green, and nothing told apart by colour looks the same', () => {
    // Owner, 2026-12-31: "we don't use green anywhere either!"
    const green = (r, g, b) => g > 70 && g > r * 1.25 && g > b * 1.12;
    const files = ['../src/lib/invoiceSkin.mjs', '../src/lib/invoiceDisplay.mjs', '../src/lib/invoiceWeek.mjs', ...['InvoicesFolder.js', 'AccountingInvoiceCard.js', 'AgentStatementCard.js', 'InvoiceReminderCard.js', 'BalanceBoard.js',
        'OutstandingInvoices.js', 'PaidHistory.js', 'PartialInvoicePayment.js', 'InvoiceWeek.jsx', 'PaymentReport.jsx', 'InvoiceReceiptDetails.jsx', 'WeekComparison.jsx', 'DocumentActions.jsx'].map(f => `../src/components/messenger/${f}`)];
    for (const file of files) { const text = read(file);
        for (const [hex, h] of text.matchAll(/#([0-9a-f]{6})\b/gi)) assert.ok(!green(...[0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16))), `${file}: ${hex}`);
        for (const [rgb, r, g, b] of text.matchAll(/rgba?\((\d+), ?(\d+), ?(\d+)/g)) assert.ok(!green(+r, +g, +b), `${file}: ${rgb}`);
        assert.doesNotMatch(text, /C\.green|['"]green['"]/, file); }
    assert.equal(new Set(Object.values(INVOICE_TONES)).size, Object.keys(INVOICE_TONES).length);
});

test('every invoice and statement surface takes its look from one place', () => {
    for (const name of ['InvoicesFolder', 'AccountingInvoiceCard', 'AgentStatementCard', 'InvoiceReminderCard']) assert.match(read(`../src/components/messenger/${name}.js`), /= invoiceSkin\(theme\)/, name);
});

test('the live check fails when a club or an agent could mark an invoice paid, and never writes', async () => {
    const { invoiceChecks } = await import('../scripts/ci/player-actions-live.mjs');
    const world = ({ clubMay = false, agentMay = false, rake = 5, status = 403, outstanding = [] } = {}) => {
        const called = [];
        const rows = { unions: [{ id: 'u', owner_id: 'union-owner', union_clubs: [{ club_id: 'c', clubs: { owner_id: 'club-owner' } }] }],
            settlement_invoices: [{ id: 'bill', club_id: 'c', source_credit_invoice_id: 'credit' }], credit_invoices: [{ agent_id: 'agent' }], agents: [{ user_id: 'agent-user' }] };
        const admin = { rpc: async (fn, args) => { called.push(fn);
            if (fn === 'fn_accounting_issuer_authority') return { data: { 'union-owner': true, 'club-owner': clubMay, 'agent-user': agentMay }[args.p_user] };
            if (fn === 'fn_is_union_overseer') return { data: false };
            return { data: { invoices: [{ invoice_id: 'i', club_id: 'c', rake, win_loss: -1, rakeback: 1, owed: 2 }], statements: [{ rake: 1, win_loss: 0, rakeback_earned: 0, net_kept: 0 }] } }; },
        from: table => { const q = { then: (yes, no) => Promise.resolve({ data: rows[table], error: null }).then(yes, no) }; for (const k of ['select', 'not', 'eq', 'order', 'limit']) q[k] = () => q; return q; } };
        return { called, checks: invoiceChecks({ admin, outsider: { id: 'x', token: 't' }, fetchImpl: async (url, o) => (o.headers.Authorization && o.body.includes('"outstanding"')
            ? { status: 200, json: async () => ({ owed_to_club: outstanding, club_owes: [], recently_paid: [] }) } : { status: o.headers.Authorization ? status : 401 }) }) };
    };
    const good = world(); for (const [, run] of good.checks) await run();
    assert.deepEqual([...new Set(good.called)].sort(), ['fn_accounting_issuer_authority', 'fn_invoice_week_book', 'fn_is_union_overseer'], 'read only');
    await assert.rejects(world({ clubMay: true }).checks[0][1](), /a club can mark/);
    await assert.rejects(world({ agentMay: true }).checks[0][1](), /their own bill/);
    await assert.rejects(world({ rake: null }).checks[1][1](), /missing a number/);
    assert.match(read('../scripts/ci/player-actions-live.mjs'), /const agentId = union\.owner_id;/, 'an outsider is refused another person, not themselves');
    await assert.rejects(world({ outstanding: [{ id: 'i' }] }).checks[2][1](), /an outsider was shown/);
    await assert.rejects(world({ status: 200 }).checks[2][1](), /an outsider asking week_book got HTTP 200/);
});

test('the missed Monday check is asked from a scheduler that is not the one it watches', () => {
    assert.match(read('../pages/api/cron/push-dispatch.js'), /rpc\('fn_weekly_close_check_ran'\)/);
});

test('every database proof in __tests__/sql is run by a CI script', () => {
    // invoice-week-book.sql was written, passed by hand and was run by nothing (2026-12-31).
    const dir = new URL('./sql/', import.meta.url);
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql'));
    assert.ok(files.length >= 15, 'the database proofs were not found');
    const runners = fs.readdirSync(new URL('../scripts/ci/', import.meta.url)).filter(f => /^test-.*\.(mjs|sh|py)$/.test(f)).map(f => read(`../scripts/ci/${f}`)).join('\n')
        + fs.readdirSync(new URL('./', import.meta.url)).filter(f => f.endsWith('-postgres.test.mjs')).map(f => read(`./${f}`)).join('\n');
    const reached = new Set(files.filter(f => runners.includes(`sql/${f}`)));
    for (let size = -1; size !== reached.size;) { size = reached.size;
        for (const f of [...reached]) for (const [, name] of read(`./sql/${f}`).matchAll(/^\\ir (\S+)/gm)) if (files.includes(name)) reached.add(name); }
    assert.deepEqual(files.filter(f => !reached.has(f)), []);
});
