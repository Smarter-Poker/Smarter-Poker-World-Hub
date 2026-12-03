// Payable invoices read at a glance and can be marked paid in two taps, in the
// messenger card, the Invoices folder and the hub dock. Marking paid records
// the payment only; no chips move.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as accounting from '../src/lib/accountingMessage.mjs';
import * as display from '../src/lib/invoiceDisplay.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const theme = { card: '#242526', text: '#e4e6eb', textSec: '#b0b3b8', border: '#3e4042', blue: '#0084ff' };
const CLUB = '11111111-1111-4111-8111-111111111111';
const row = (extra = {}) => ({
    id: '22222222-2222-4222-8222-222222222222', number: 'CA-000123', kind: 'union', title: 'Weekly Union Settlement',
    payer_name: 'PokerMogul', payee_name: 'KINGS CLUB', purpose: 'Weekly Settlement Of Fees And Rakeback.',
    details: [{ label: 'Fees Generated', amount: 3200 }, { label: 'Club Rakeback', amount: 1600 }],
    period_start: '2026-11-23T08:00:00Z', period_end: '2026-11-30T08:00:00Z', due_at: '2026-12-02T08:00:00Z',
    owed: 1234.5, paid: 0, remaining: 1234.5, status: 'unpaid', nothing_owed: false, can_mark_paid: true, receipts: [],
    club_id: CLUB, club_name: 'KINGS CLUB', ...extra,
});

function compile(path, resolve, jsx = ts.JsxEmit.React) {
    const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), {
        fileName: 'fixture.jsx', compilerOptions: { jsx, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', code)(resolve, module, module.exports);
    return module.exports;
}

// A small hook host: state survives re-renders per component position, effects
// run once after the first render, and every function component is expanded so
// its buttons can be pressed the way a person would. Effects rerun when their
// dependencies change, as they do in React.
function host() {
    const slots = new Map(); const effects = []; let scope = ''; let index = 0;
    const slot = (make) => { const key = `${scope}#${index++}`; if (!slots.has(key)) slots.set(key, make()); return slots.get(key); };
    const mock = { ...React,
        useState: init => { const s = slot(() => ({ value: typeof init === 'function' ? init() : init })); return [s.value, v => { s.value = typeof v === 'function' ? v(s.value) : v; }]; },
        useRef: init => slot(() => ({ current: init })),
        useEffect: (fn, deps) => {
            const s = slot(() => ({ deps: null, cleanup: null, fresh: true }));
            if (s.fresh || !deps || deps.some((d, i) => !Object.is(d, s.deps[i]))) {
                s.fresh = false; s.deps = deps;
                effects.push(() => { if (typeof s.cleanup === 'function') s.cleanup(); s.cleanup = fn(); });
            }
        },
        useCallback: fn => fn, useMemo: fn => fn(),
    };
    const expand = (node, path) => {
        if (Array.isArray(node)) return node.map((child, i) => expand(child, `${path}/${child?.key ?? i}`));
        if (!React.isValidElement(node)) return node;
        if (typeof node.type === 'function') {
            const saved = [scope, index]; scope = `${path}<${node.type.name}:${node.key ?? ''}>`; index = 0;
            const out = node.type(node.props); [scope, index] = saved;
            return expand(out, `${path}>${node.type.name}`);
        }
        return { type: node.type, props: { ...node.props, children: expand(node.props.children, `${path}/${String(node.type)}`) } };
    };
    const render = element => { const tree = expand(element, ''); while (effects.length) effects.shift()(); return tree; };
    return { mock, render };
}
const walk = (node, out = []) => { if (Array.isArray(node)) node.forEach(n => walk(n, out)); else if (node && typeof node === 'object') { out.push(node); walk(node.props.children, out); } return out; };
const text = node => Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object' ? text(node.props.children) : node === null || node === undefined || node === false || node === true ? '' : String(node);
const buttons = tree => walk(tree).filter(n => n.type === 'button');
const press = (tree, label) => { const button = buttons(tree).find(b => text(b).trim() === label || b.props['data-invoice-action'] === label); assert.ok(button, `button ${label}`); return button.props.onClick(); };
const settle = () => new Promise(resolve => setImmediate(resolve));

test('week labels are Pacific calendar days and the exclusive end shows the Sunday before it', () => {
    assert.equal(display.invoiceWeekLabel('2026-11-23T08:00:00Z', '2026-11-30T08:00:00Z'), 'Mon Nov 23 To Sun Nov 29, 2026');
    assert.equal(display.invoiceWeekLabel('2026-12-28T08:00:00Z', '2027-01-04T08:00:00Z'), 'Mon Dec 28, 2026 To Sun Jan 3, 2027');
    assert.equal(display.invoiceWeekLabel(null, '2026-11-30T08:00:00Z'), 'Week Ending Sun Nov 29, 2026');
    assert.equal(display.invoiceWeekLabel(null, null), null);
});

test('due dates and receipts are Chicago time with the zone abbreviation', () => {
    assert.equal(display.invoiceDueLabel('2026-12-02T08:00:00Z'), 'Wed Dec 2, 2:00 AM CST');
    assert.equal(display.invoiceDueLabel('2026-07-02T22:31:00Z'), 'Thu Jul 2, 5:31 PM CDT');
    assert.equal(display.invoiceDueLabel(null), null);
    assert.equal(display.invoiceReceiptLine({ by_name: 'kingfish', received_at: '2026-12-02T23:31:00Z', amount: 5 }), 'Marked Paid By kingfish · Wed Dec 2, 5:31 PM CST');
});

test('money keeps cents and thousands separators and never invents a zero', () => {
    assert.equal(display.formatInvoiceChips(1234567.5), '1,234,567.50 Chips');
    assert.equal(display.formatInvoiceAmount('0.1'), '0.10');
    assert.equal(display.formatInvoiceAmount(null), 'Not Available');
    assert.equal(display.formatInvoiceChips(undefined), 'Not Available');
});

test('status labels are Title Case and Nothing Owed wins over unpaid', () => {
    const labels = ['unpaid', 'partial', 'overdue', 'paid', 'cancelled', 'disputed', null].map(status => display.invoiceStatusDisplay(row({ status })).label);
    assert.deepEqual(labels, ['Unpaid', 'Partially Paid', 'Overdue', 'Paid', 'Cancelled', 'Disputed', 'Status Unavailable']);
    for (const label of labels) for (const word of label.split(' ')) assert.match(word, /^[A-Z]/, label);
    assert.equal(display.invoiceStatusDisplay(row({ nothing_owed: true, owed: 0 })).label, 'Nothing Owed');
    assert.equal(display.invoiceStatusDisplay(row({ status: 'paid' })).tone, 'paid');
    assert.equal(display.invoiceStatusDisplay(row({ status: 'overdue' })).tone, 'warning');
});

test('headline, confirm and awaiting lines say who owes whom in plain words', () => {
    assert.equal(display.invoiceHeadline(row()), 'PokerMogul Owes KINGS CLUB');
    assert.equal(display.invoiceHeadline(row({ status: 'paid' })), 'PokerMogul Paid KINGS CLUB');
    assert.equal(display.invoiceHeadline(row({ payer_name: null })), null);
    assert.equal(display.invoiceConfirmLabel(row()), 'Confirm 1,234.50 Chips Received From PokerMogul');
    assert.equal(display.invoiceAwaitingLabel(row()), 'Awaiting KINGS CLUB To Confirm Payment');
    assert.equal(display.invoiceSubline(row()), 'CA-000123 · Week Mon Nov 23 To Sun Nov 29, 2026 · Due Wed Dec 2, 2:00 AM CST');
    assert.equal(display.canMarkInvoicePaid(row()), true);
    assert.equal(display.canMarkInvoicePaid(row({ can_mark_paid: false })), false);
    assert.equal(display.canMarkInvoicePaid(row({ remaining: 0 })), false);
    assert.equal(display.isAwaitingConfirmation(row({ can_mark_paid: false })), true);
});

test('the message-only fallback keeps the union direction and never guesses a top-up direction', () => {
    const union = display.invoiceRowFromMeta({ invoice_type: 'union_weekly_squareup', invoice_id: 'i', invoice_number: 'N', amount: -50,
        lines: { union_name: 'Midway', club_name: 'KINGS CLUB', direction: 'union owes club', eco_amount: 50, rake_generated: null } });
    assert.equal(union.payer_name, 'Midway'); assert.equal(union.payee_name, 'KINGS CLUB'); assert.equal(union.owed, 50);
    assert.deepEqual(union.details, [{ label: 'ECO', amount: 50 }]); assert.equal(union.status, null); assert.equal(union.can_mark_paid, false);
    const credit = display.invoiceRowFromMeta({ source_credit_invoice_id: 'x', amount: 100, status: 'generated' });
    assert.equal(credit.title, 'Agent Wallet Top-Up'); assert.equal(credit.payer_name, null); assert.equal(display.invoiceHeadline(credit), null);
    assert.equal(display.invoiceRowFromMeta({ invoice_type: 'cashier_cashout' }), null);
    assert.equal(accounting.invoiceRowFromMeta, display.invoiceRowFromMeta, 'accounting cards read the same display library');
});

test('mark paid sends the exact remaining once, reuses operation ids after a lost answer and clears them on a definite one', async () => {
    const pending = new Map(); const bodies = []; let n = 0; const newId = () => `op-${++n}`;
    let answer = () => { throw new TypeError('Failed to fetch'); };
    const send = async body => { bodies.push(body); return answer(); };
    await assert.rejects(display.submitMarkPaid([row()], { send, pending, newId }), error => error.kind === 'network' && error.retry === true && /Connection Problem/.test(error.message));
    answer = () => ({ ok: false, status: 503, data: { success: false } });
    await assert.rejects(display.submitMarkPaid([row()], { send, pending, newId }), error => error.retry === true);
    answer = () => ({ ok: true, status: 200, data: { success: true, payments: [] } });
    await display.submitMarkPaid([row()], { send, pending, newId });
    assert.equal(bodies.length, 3);
    for (const body of bodies) assert.deepEqual(body, { action: 'mark_paid', items: [{ invoice_id: row().id, operation_id: 'op-1', expected_remaining: 1234.5 }] });
    assert.equal(pending.size, 0);
    answer = () => ({ ok: false, status: 409, data: { success: false, error: 'Invoice changed' } });
    await assert.rejects(display.submitMarkPaid([row()], { send, pending, newId }), error => error.kind === 'conflict' && !error.retry && /Already Marked Paid/.test(error.message));
    assert.equal(pending.size, 0);
    answer = () => ({ ok: false, status: 403, data: { success: false } });
    await assert.rejects(display.submitMarkPaid([row()], { send, pending, newId }), error => error.kind === 'forbidden' && /Not Allowed/.test(error.message));
    assert.equal(bodies.at(-1).items[0].operation_id, 'op-3', 'a new attempt after a definite answer is a new operation');
});

const cardModule = (react = React) => compile('../src/components/messenger/AccountingInvoiceCard.js',
    name => name === 'react' ? react : name === '../../lib/accountingMessage.mjs' ? accounting : require(name));

test('the payable card reads at a glance for the receiver and offers Mark As Paid', () => {
    const { PayableInvoiceView } = cardModule();
    const html = renderToStaticMarkup(React.createElement(PayableInvoiceView, { row: row(), theme, onMarkPaid: async () => {} }));
    for (const part of ['INVOICE · CA-000123', 'Weekly Union Settlement', 'PokerMogul Owes KINGS CLUB', '1,234.50', 'Mon Nov 23 To Sun Nov 29, 2026',
        'Wed Dec 2, 2:00 AM CST', 'Unpaid', 'How This Was Calculated', 'Fees Generated', '3,200.00', 'Remaining', 'Mark As Paid']) assert.ok(html.includes(part), part);
    assert.doesNotMatch(html, /Pacific|Invoice amount|undefined|NaN|—/);
});

test('the payer sees who must confirm and no button', () => {
    const { PayableInvoiceView } = cardModule();
    const html = renderToStaticMarkup(React.createElement(PayableInvoiceView, { row: row({ can_mark_paid: false }), theme, onMarkPaid: async () => { throw new Error('never'); } }));
    assert.match(html, /Awaiting KINGS CLUB To Confirm Payment/);
    assert.doesNotMatch(html, /<button/);
});

test('a paid invoice shows its receipt and no action', () => {
    const { PayableInvoiceView } = cardModule();
    const html = renderToStaticMarkup(React.createElement(PayableInvoiceView, { row: row({ status: 'paid', paid: 1234.5, remaining: 0, can_mark_paid: false,
        receipts: [{ amount: 1234.5, reference: 'x', received_at: '2026-12-02T23:31:00Z', by_name: 'kingfish' }] }), theme, onMarkPaid: async () => {} }));
    assert.match(html, /PokerMogul Paid KINGS CLUB/); assert.match(html, /Marked Paid By kingfish · Wed Dec 2, 5:31 PM CST/);
    assert.match(html, /data-invoice-status="paid"/); assert.doesNotMatch(html, /Mark As Paid|Awaiting/);
});

test('the card hands the live wrapper its message fallback and keeps the static fallback readable', () => {
    const Card = cardModule().default;
    const meta = { kind: 'accounting_invoice', accounting_verified: true, invoice_type: 'union_weekly_squareup', invoice_id: 'inv', invoice_number: 'CA-9', amount: 250,
        lines: { union_name: 'Midway Union', club_name: 'KINGS CLUB', direction: 'club owes union', eco_amount: 250 } };
    let seen = null;
    renderToStaticMarkup(React.createElement(Card, { meta, content: 'text', theme, variant: 'compact', renderPaymentStatus: (id, fallback, view) => { seen = { id, fallback, view }; return null; } }));
    assert.equal(seen.id, 'inv'); assert.equal(seen.fallback.payer_name, 'KINGS CLUB'); assert.equal(seen.fallback.payee_name, 'Midway Union'); assert.equal(seen.view.variant, 'compact');
    const html = renderToStaticMarkup(React.createElement(Card, { meta, content: 'text', theme }));
    assert.match(html, /KINGS CLUB Owes Midway Union/); assert.match(html, /250\.00/); assert.doesNotMatch(html, /Mark As Paid|Invoice amount/);
});

test('two taps on the card: the first asks to confirm the amount from the payer, the second marks it paid once', async () => {
    const { mock, render } = host();
    const { PayableInvoiceView } = cardModule(mock);
    const calls = [];
    const element = () => mock.createElement(PayableInvoiceView, { row: row(), theme, onMarkPaid: async () => { calls.push('mark'); } });
    let tree = render(element());
    assert.equal(buttons(tree).length, 1); press(tree, 'Mark As Paid'); assert.equal(calls.length, 0, 'the first tap only asks');
    tree = render(element());
    assert.ok(buttons(tree).some(b => text(b) === 'Confirm 1,234.50 Chips Received From PokerMogul'));
    assert.ok(buttons(tree).some(b => text(b) === 'Cancel'));
    await press(tree, 'confirm');
    assert.deepEqual(calls, ['mark']);
});

test('the live card reads the current row, marks it paid once and flips to Paid; a 409 reloads the new state', async () => {
    const { mock, render } = host();
    const requests = []; let current = row(); let conflict = false;
    const receivablesRequest = async body => { requests.push(body);
        if (body.action === 'status') return { ok: true, status: 200, data: { success: true, payable: true, owed: current.owed, paid: current.paid, remaining: current.remaining, status: current.status, invoice: current } };
        if (conflict) { current = row({ status: 'paid', paid: 1234.5, remaining: 0, can_mark_paid: false, receipts: [{ amount: 1234.5, received_at: '2026-12-02T23:31:00Z', by_name: 'danimal' }] }); return { ok: false, status: 409, data: { success: false, error: 'Invoice changed' } }; }
        current = row({ status: 'paid', paid: 1234.5, remaining: 0, can_mark_paid: false, receipts: [{ amount: 1234.5, received_at: '2026-12-02T23:31:00Z', by_name: 'kingfish' }] });
        return { ok: true, status: 200, data: { success: true, payments: [] } }; };
    const cards = cardModule(mock);
    const { default: Live } = compile('../src/components/messenger/InvoicePaymentStatus.js', name => name === 'react' ? mock
        : name === './AccountingInvoiceCard' ? cards : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    const fallback = display.invoiceRowFromMeta({ invoice_type: 'union_weekly_squareup', invoice_id: row().id, amount: 1234.5, lines: {} });
    const element = () => mock.createElement(Live, { invoiceId: row().id, fallback, theme });
    let tree = render(element());
    assert.match(text(tree), /Checking Current Payment Status/);
    await settle(); tree = render(element());
    assert.match(text(tree), /PokerMogul Owes KINGS CLUB/);
    press(tree, 'Mark As Paid'); tree = render(element());
    await press(tree, 'Confirm 1,234.50 Chips Received From PokerMogul');
    assert.match(text(render(element())), /PokerMogul Paid KINGS CLUB/, 'the card flips to Paid at once');
    await settle(); tree = render(element());
    assert.match(text(tree), /Marked Paid By kingfish · Wed Dec 2, 5:31 PM CST/);
    assert.equal(requests.filter(body => body.action === 'mark_paid').length, 1);
    assert.equal(buttons(tree).filter(b => b.props['data-invoice-action']).length, 0);
    const second = host(); current = row(); conflict = true; requests.length = 0;
    const { default: Live2 } = compile('../src/components/messenger/InvoicePaymentStatus.js', name => name === 'react' ? second.mock
        : name === './AccountingInvoiceCard' ? cardModule(second.mock) : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    const element2 = () => second.mock.createElement(Live2, { invoiceId: row().id, fallback, theme });
    second.render(element2()); await settle(); tree = second.render(element2());
    press(tree, 'Mark As Paid'); tree = second.render(element2());
    await press(tree, 'Confirm 1,234.50 Chips Received From PokerMogul');
    second.render(element2()); await settle();
    assert.match(text(second.render(element2())), /Marked Paid By danimal/, 'a 409 shows the state someone else recorded');
});

test('the Invoices folder lists every open invoice, marks one paid in two taps and leaves the payer row read-only', async () => {
    const { mock, render } = host();
    const requests = [];
    const owed = [row(), row({ id: '33333333-3333-4333-8333-333333333333', number: 'CA-000124', payer_name: 'Lucky Agent', remaining: 40, owed: 100, paid: 60, status: 'partial' })];
    const owes = [row({ id: '44444444-4444-4444-8444-444444444444', number: 'CA-000125', payer_name: 'KINGS CLUB', payee_name: 'Midway Union', can_mark_paid: false, status: 'overdue' })];
    const receivablesRequest = async body => { requests.push(body); return body.action === 'outstanding'
        ? { ok: true, status: 200, data: { success: true, club: { id: CLUB, name: 'KINGS CLUB', is_union: false }, owed_to_club: owed, club_owes: owes, recently_paid: [], totals: { owed_to_club: 1274.5, club_owes: 1234.5 } } }
        : { ok: true, status: 200, data: { success: true, payments: [] } }; };
    const cards = cardModule(mock);
    const { default: Panel } = compile('../src/components/messenger/OutstandingInvoices.js', name => name === 'react' ? mock
        : name === './AccountingInvoiceCard' ? cards : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    const element = () => mock.createElement(Panel, { clubId: CLUB, clubName: 'KINGS CLUB', userId: 'u', theme });
    render(element()); await settle();
    let tree = render(element());
    const all = text(tree);
    for (const part of ['Outstanding Invoices', 'Owed To KINGS CLUB', '1,274.50 Chips', 'KINGS CLUB Owes', 'PokerMogul Owes KINGS CLUB',
        'CA-000123 · Week Mon Nov 23 To Sun Nov 29, 2026 · Due Wed Dec 2, 2:00 AM CST', 'Paid 60.00 Of 100.00', 'Awaiting Midway Union To Confirm Payment', 'Mark All Paid (2)']) assert.ok(all.includes(part), part);
    assert.equal(buttons(tree).filter(b => b.props['data-invoice-action'] === 'mark-paid').length, 3, 'two rows and Mark All, none for the payer row');
    const markRow = buttons(tree).filter(b => b.props['data-invoice-action'] === 'mark-paid').find(b => text(b) === 'Mark As Paid');
    markRow.props.onClick();
    tree = render(element());
    const confirm = buttons(tree).find(b => text(b) === 'Confirm 1,234.50 Chips Received From PokerMogul');
    assert.ok(confirm);
    await confirm.props.onClick(); await settle();
    const marks = requests.filter(body => body.action === 'mark_paid');
    assert.equal(marks.length, 1);
    assert.equal(marks[0].items.length, 1); assert.equal(marks[0].items[0].invoice_id, owed[0].id); assert.equal(marks[0].items[0].expected_remaining, 1234.5);
    assert.match(marks[0].items[0].operation_id, /^[0-9a-f-]{36}$/);
    assert.equal(requests.filter(body => body.action === 'outstanding').length, 2, 'the list reloads after marking paid');
    assert.match(text(render(element())), /Invoice CA-000123 Marked Paid\./);
});

test('an empty folder says so plainly', async () => {
    const { mock, render } = host();
    const receivablesRequest = async () => ({ ok: true, status: 200, data: { success: true, club: { id: CLUB, name: 'KINGS CLUB', is_union: false }, owed_to_club: [], club_owes: [], recently_paid: [], totals: { owed_to_club: 0, club_owes: 0 } } });
    const { default: Panel } = compile('../src/components/messenger/OutstandingInvoices.js', name => name === 'react' ? mock
        : name === './AccountingInvoiceCard' ? cardModule(mock) : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    const element = () => mock.createElement(Panel, { clubId: CLUB, theme });
    render(element()); await settle();
    assert.match(text(render(element())), /No Outstanding Invoices/);
});

test('the hub dock shows a payable invoice as a readable card with the same two-tap Mark As Paid', async () => {
    const { mock, render } = host();
    const requests = [];
    const request = async body => { requests.push(body); return body.action === 'status'
        ? { ok: true, status: 200, data: { success: true, payable: true, owed: 1234.5, paid: 0, remaining: 1234.5, status: 'unpaid', invoice: row() } }
        : { ok: true, status: 200, data: { success: true, payments: [] } }; };
    const dock = compile('../src/components/messenger/dock/DockInvoiceCard.jsx', name => name === 'react' ? mock : name === '../../../lib/invoiceDisplay.mjs' ? display : require(name), ts.JsxEmit.ReactJSX);
    const meta = { kind: 'accounting_invoice', accounting_verified: true, invoice_type: 'union_weekly_squareup', invoice_id: row().id, amount: 1234.5, lines: {} };
    assert.equal(dock.isDockPayableInvoice({ message_type: 'invoice', media_metadata: meta }), true);
    assert.equal(dock.isDockPayableInvoice({ message_type: 'invoice', media_metadata: { ...meta, invoice_type: 'cashier_cashout' } }), false);
    let opened = 0;
    const element = () => React.createElement(dock.default, { meta, request, onOpen: () => opened++ });
    render(element()); await settle();
    let tree = render(element());
    for (const part of ['PokerMogul Owes KINGS CLUB', '1,234.50', 'Mon Nov 23 To Sun Nov 29, 2026', 'Wed Dec 2, 2:00 AM CST', 'Unpaid', 'Open In Messenger']) assert.ok(text(tree).includes(part), part);
    press(tree, 'Mark As Paid'); tree = render(element());
    await press(tree, 'Confirm 1,234.50 Chips Received From PokerMogul'); await settle();
    const marks = requests.filter(body => body.action === 'mark_paid');
    assert.equal(marks.length, 1); assert.equal(marks[0].items[0].expected_remaining, 1234.5);
    press(render(element()), 'Open In Messenger'); assert.equal(opened, 1);
    const chat = fs.readFileSync(new URL('../src/components/messenger/dock/MessengerChat.jsx', import.meta.url), 'utf8');
    assert.match(chat, /payableInvoice \? <DockInvoiceCard /);
    assert.match(chat, /message\.message_type === 'invoice' \? <button type="button" onClick=\{openFull\}>Open Invoice In Messenger<\/button>/, 'other invoice kinds keep the open button');
    assert.match(chat, /services\.request\('\/api\/messenger\/receivables'/);
});

test('the Invoices folder uses the outstanding list and the old weekly tracker is gone', () => {
    const page = fs.readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8');
    assert.match(page, /<InvoicesFolder /);
    assert.match(fs.readFileSync(new URL('../src/components/messenger/InvoicesFolder.js', import.meta.url), 'utf8'), /<OutstandingInvoices /);
    assert.doesNotMatch(page, /InvoicePaymentsPanel/);
    assert.equal(fs.existsSync(new URL('../src/components/messenger/InvoicePaymentsPanel.js', import.meta.url)), false);
    for (const file of ['../src/lib/invoiceDisplay.mjs', '../src/components/messenger/OutstandingInvoices.js', '../src/components/messenger/dock/DockInvoiceCard.jsx',
        '../src/components/messenger/InvoicePaymentStatus.js', '../src/components/messenger/AccountingInvoiceCard.js']) {
        const source = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
        assert.doesNotMatch(source, /—/, `${file} has no em dash`);
        assert.doesNotMatch(source, /\p{Extended_Pictographic}/u, `${file} has no emoji`);
    }
});
