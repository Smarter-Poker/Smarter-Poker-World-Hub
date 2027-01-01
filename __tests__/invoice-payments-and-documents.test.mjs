// Undo, payment reports, the owner's week, week over week, big statements and
// documents (owner, 2026-12-31). The database side is __tests__/sql/invoice-payment-undone.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as display from '../src/lib/invoiceDisplay.mjs';
import * as statements from '../src/lib/statementDisplay.mjs';
import * as documents from '../src/lib/accountingDocument.mjs';
import { withInvoiceParts } from './helpers/invoiceParts.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');
const ID = n => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;

async function route(file, body, answer = { data: { success: true }, error: null }) {
    const calls = [];
    const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', 'process', code)(name => name.endsWith('statementDisplay.mjs') ? statements : {
        createClient: () => ({ rpc: async (name, args) => { calls.push([name, args]); return answer; } }),
        getServerUserWithFallback: async () => ({ user: { id: ID(9) } }), applyRateLimit: () => true, LIMITS: {},
    }, module, module.exports, { env: { SUPABASE_SERVICE_ROLE_KEY: 'fixture' } });
    const res = { setHeader() {}, status(code_) { this.code = code_; return this; }, json(value) { this.body = value; return this; } };
    await module.exports.default({ method: 'POST', body }, res);
    return { calls, code: res.code, body: res.body };
}
const receivables = (body, answer) => route('pages/api/messenger/receivables.js', body, answer);

test('undo and correct reach the issuer-only function with the signed-in person, never one named in the request', async () => {
    const good = { action: 'correct_receipt', p_user: ID(8), userId: ID(8), invoiceId: ID(1), receiptId: ID(2), operationId: ID(3), expectedAmount: 80, expectedRemaining: 0, correctedAmount: 0, reason: ' Wrong Club ' };
    const { calls, code } = await receivables(good);
    assert.equal(code, 200);
    assert.deepEqual(calls, [['fn_accounting_correct_received_payment', { p_user: ID(9), p_invoice: ID(1), p_receipt: ID(2), p_operation: ID(3), p_expected_amount: 80, p_expected_remaining: 0, p_corrected_amount: 0, p_reason: 'Wrong Club' }]]);
    for (const bad of [{ reason: ' ' }, { correctedAmount: -1 }, { correctedAmount: '0' }, { correctedAmount: 1.234 }, { receiptId: 'x' }, { expectedAmount: null }])
        assert.equal((await receivables({ ...good, ...bad })).code, 400, JSON.stringify(bad));
    assert.equal((await receivables(good, { data: null, error: { code: '42501', message: 'no' } })).code, 403);
});

test('reporting a payment and answering it each call their own function', async () => {
    const report = await receivables({ action: 'report_payment', invoiceId: ID(1), operationId: ID(3), amount: 12.5, note: 'Zelle' });
    assert.deepEqual(report.calls, [['fn_accounting_report_payment', { p_user: ID(9), p_invoice: ID(1), p_operation: ID(3), p_amount: 12.5, p_note: 'Zelle' }]]);
    assert.equal((await receivables({ action: 'report_payment', invoiceId: ID(1), operationId: ID(3), amount: 0 })).code, 400);
    const no = await receivables({ action: 'answer_report', invoiceId: ID(1), reportId: ID(4) });
    assert.deepEqual(no.calls, [['fn_accounting_answer_payment_report', { p_user: ID(9), p_invoice: ID(1), p_report: ID(4) }]]);
});

const part = name => withInvoiceParts(require)(`./${name}`).default;
const open = extra => ({ id: ID(1), number: 'CA-1', kind: 'credit', status: 'unpaid', owed: 80, paid: 0, remaining: 80, issuer_name: 'KINGS CLUB', payer_name: 'Ace', payee_name: 'KINGS CLUB', ...extra });
const report = { report_id: ID(4), amount: 30, by_name: 'Ace', reported_at: '2026-12-31T18:00:00Z', note: 'Zelle' };
const show = row => renderToStaticMarkup(React.createElement(part('PaymentReport'), { row, request: async () => ({}), onChanged: () => {} }));

test('only the billed side can say it sent a payment, and only the issuer can answer', () => {
    assert.match(show(open({ can_report_payment: true })), /I Sent This Payment/);
    assert.equal(show(open({ can_mark_paid: true })), '');
    const issuer = show(open({ can_mark_paid: true, payment_report: report }));
    assert.match(issuer, /Ace Reported 30\.00 Chips Sent/); assert.match(issuer, /Not Received/);
    const billed = show(open({ payment_report: report }));
    assert.match(billed, /The Balance Stays Open Until KINGS CLUB Confirms It/); assert.doesNotMatch(billed, /Not Received|<button/);
});

test('the receipt trail says a payment was undone, by whom and why, and offers Undo only when the server allows it', () => {
    const receipt = { receipt_id: ID(2), original_amount: 80, amount: 0, by_name: 'Boss', received_at: '2026-12-30T18:00:00Z',
        corrections: [{ operation_id: ID(3), corrected_amount: 0, reason: 'Wrong Club', by_name: 'Boss', corrected_at: '2026-12-31T18:00:00Z' }] };
    const draw = value => renderToStaticMarkup(React.createElement(part('InvoiceReceiptDetails'), { row: open({ receipts: [value] }), request: async () => ({}), onChanged: () => {} }));
    assert.match(draw(receipt), /Payment Undone[\s\S]*Boss[\s\S]*Wrong Club/);
    assert.doesNotMatch(draw({ ...receipt, amount: 80, corrections: [] }), /Undo Payment/);
    assert.match(draw({ ...receipt, amount: 80, corrections: [], can_correct: true }), /Undo Payment/);
    assert.doesNotMatch(draw({ ...receipt, can_correct: true }), /Undo Payment/, 'an undone payment is not undone twice');
});

test('the owner\'s week names a missing invoice, one that was not delivered, a reported payment and agent bills', () => {
    const lines = club => display.balanceWeekLines(club).map(line => line.text).join(' | ');
    assert.match(lines({ week_invoice: null, statements_sent: 0 }), /No Union Invoice For This Week \| 0 Agent Statements Sent/);
    const week_invoice = { number: 'M-1', owed: 20, status: 'unpaid', delivered: false, reported: report };
    assert.match(lines({ week_invoice, agent_bills: { open_count: 2, open_amount: 90, overdue_count: 1 }, statements_sent: 24 }),
        /M-1 · 20\.00 · Unpaid · Not Delivered \| Ace Reported 30\.00 Chips Sent.* \| Agents Owe 90\.00 On 2 Bills · 1 Overdue \| 24 Agent Statements Sent/);
});

test('week over week uses stored figures, says which way they went and leaves out what a week did not store', () => {
    const row = { kind: 'union', calculation: { weekly_collection: { player_win_loss: -300, rakeback_credit: 9, net_after_advances: -5 }, weekly_rake: {} }, previous: { player_win_loss: 100, rake_generated: 7, rakeback_credit: 4, net_after_advances: 0 } };
    assert.deepEqual(display.invoiceComparison(row), [{ label: 'Player Result', now: 'Lost 300.00', before: 'Won 100.00' }, { label: 'Club Rakeback Credit', now: '9.00', before: '4.00' }, { label: 'Invoice At Issue', now: 'To Club 5.00', before: '0.00' }]);
    assert.deepEqual(display.invoiceComparison({ ...row, previous: null }), []);
    assert.equal(statements.statementComparison({ totals: { net_kept: 5 }, previous: { net_kept: 3 } })[0].before, '3.00');
});

test('the players and games link opens the same club and the same seven Pacific days', () => {
    assert.equal(display.clubDataHref(ID(1), '2026-12-21T08:00:00Z', '2026-12-28T08:00:00Z'), `/hub/club-arena/clubs/${ID(1)}/data?dataStart=2026-12-21&dataEnd=2026-12-27`);
    assert.equal(display.clubDataHref('x', '2026-12-21T08:00:00Z', '2026-12-28T08:00:00Z'), null);
});

const member = (n, extra) => ({ user_id: ID(n), name: `P${n}`, level: 2, rake: n, rakeback: 1, win_loss: -n, hands: 3, tournaments: 0, ...extra });
const statement = { success: true, available: true, agent: { name: 'Ace' }, club: { id: ID(1), name: 'KINGS CLUB' }, week: { period_start: '2026-12-21T08:00:00Z', period_end: '2026-12-28T08:00:00Z' },
    bottom_line: { direction: 'none', amount: 0 }, totals: { total_rake: 10, net_kept: 2 }, lines: [{ ...member(2), kind: 'self', members: [] }, { ...member(3), kind: 'sub_agent', people: 2, members: [member(3), member(4, { name: '=HYPERLINK("x")' })] }] };

test('a statement travels without its downline; one branch or the whole of it is sent when asked for', async () => {
    const ask = extra => route('pages/api/messenger/agent-statement.js', { clubId: ID(1), agentId: ID(2), weekStart: '2026-12-21T08:00:00Z', ...extra }, { data: statement, error: null });
    const card = (await ask()).body;
    assert.deepEqual(card.lines.map(line => [line.member_count, line.members.length]), [[0, 0], [2, 0]]);
    assert.equal(statements.statementRows(card)[1].memberCount, 2);
    assert.deepEqual((await ask({ membersOf: ID(3) })).body.members.map(m => m.user_id), [ID(3), ID(4)]);
    assert.deepEqual((await ask({ membersOf: ID(7) })).body.members, []);
    assert.equal((await ask({ full: true })).body.lines[1].members.length, 2);
    assert.equal((await ask({ membersOf: 'x' })).code, 400);
});

test('a download holds every person, cannot run a formula and cannot inject markup', () => {
    const doc = documents.statementDocument(statement);
    const csv = documents.documentCsv(doc);
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/); assert.match(csv, /P3,P3,-3/); assert.match(csv, /^\uFEFFWeekly Statement/);
    const html = documents.documentHtml(documents.invoiceDocument(open({ title: '<img src=x>', details: [{ label: 'Credit <b>', amount: 80 }], receipts: [] })));
    assert.doesNotMatch(html, /<img|<b>/); assert.match(html, /&lt;img src=x&gt;/); assert.match(html, /80\.00/);
    assert.equal(documents.statementDocument({ available: false }), null);
});

test('nothing prints the whole messenger any more', () => {
    for (const file of ['AccountingInvoiceCard.js', 'OutstandingInvoices.js', 'AgentStatementCard.js'])
        assert.doesNotMatch(fs.readFileSync(`src/components/messenger/${file}`, 'utf8'), /window\.print\(/, file);
});

test('each invoice payment notice opens that account\'s Invoices folder and follows the Cashier switch', async () => {
    const { resolveNotificationRoute } = await import('../src/lib/notificationRoute.js');
    const { eventToTypeKey } = await import('../src/lib/push/push-prefs.js');
    for (const type of ['invoice_payment_reported', 'invoice_payment_corrected', 'invoice_payment_not_received']) {
        assert.equal(eventToTypeKey(type), 'cashier');
        assert.equal(resolveNotificationRoute({ type, data: { club_id: ID(1) } }), `/hub/messenger?clubId=${ID(1)}&folder=invoices`);
    }
});
