// Payable invoices read at a glance and can be marked paid in two taps, in the
// messenger card, the Invoices folder and the hub dock. Marking paid records
// the payment only; no chips move.
import { withInvoiceParts } from './helpers/invoiceParts.mjs';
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
    const dependencies = withInvoiceParts(resolve, jsx);
    new Function('require', 'module', 'exports', code)(dependencies, module, module.exports);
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
    assert.equal(display.invoiceAwaitingLabel(row()), 'Awaiting KINGS CLUB To Mark This Paid');
    assert.equal(display.invoiceSubline(row()), 'CA-000123 · Week Mon Nov 23 To Sun Nov 29, 2026 · Due Wed Dec 2, 2:00 AM CST');
    assert.equal(display.canMarkInvoicePaid(row()), true);
    assert.equal(display.canMarkInvoicePaid(row({ can_mark_paid: false })), false);
    assert.equal(display.canMarkInvoicePaid(row({ remaining: 0 })), false);
    assert.equal(display.isAwaitingConfirmation(row({ can_mark_paid: false })), true);
});

test('new weekly invoices retain the same issue-time arithmetic in message and live views', () => {
    const collection = { version: 1, basis: 'player_result_plus_rakeback', player_win_loss: -400, rakeback_credit: 75, net_before_advances: 325, prior_advance_to_union: 335, net_after_advances: -10 };
    const results = { version: 1, sign_convention: 'positive_club_owes_union', total_net_loss: 400, rakeback_credit: 75, eco_charge: 65, weekly_net_due_to_union: 390 };
    const original = { weekly_collection: collection, weekly_player_results: results };
    const meta = { invoice_type: 'union_weekly_squareup', amount: 10, lines: original };
    const fallback = display.invoiceRowFromMeta(meta);
    const live = row({ owed: 10, calculation: { ...original, issued_amount: 10 } });
    const lines = display.weeklyInvoiceCalculation(live);
    assert.deepEqual(lines, display.weeklyInvoiceCalculation(fallback));
    const asAmounts = list => Object.fromEntries(list.map(({label, amount}) => [label, amount]));
    assert.deepEqual(asAmounts(lines), {
        'Players Lost': 400, 'Club Rakeback Credit': 75,
        'Due To Union Before Advances': 325, 'Advance Paid To Union': 335, 'Invoice At Issue To Club': 10,
        'ECO Charge To Club (Excluded From Amount Due)': 65,
    });
    assert.equal(asAmounts(display.weeklyInvoiceCalculation({ ...live, owed: 0 }))['Credits Applied After Issue'], 10);
    const sponsored = { ...collection, union_promo_credit: 350, promo_credit_carried: 10, net_before_advances: -35, net_after_advances: -370 };
    const offset = asAmounts(display.weeklyInvoiceCalculation(row({ calculation: { weekly_collection: sponsored } })));
    assert.equal(offset['Union Promo Credit'], 350);
    assert.equal(offset['Prior Balance Carried'], 10);
    assert.equal(offset['Due To Club Before Advances'], 35);
    assert.equal(display.weeklyInvoiceCalculation(row()), null);
    const credit = display.invoiceRowFromMeta({ source_credit_invoice_id: 'credit', amount: 125, lines: {
        weekly_credit_basis: { version: 1, credit_line: 200, agent_wallet_before_rakeback: 75 },
    } });
    assert.deepEqual(asAmounts(display.weeklyInvoiceCalculation(credit)), {
        'Credit Line': 200, 'Less Agent Wallet Before Rakeback': 75, 'Agent Top-Up At Issue': 125,
    });
    const noWallet = { ...credit, calculation: { weekly_credit_basis: {version:1, credit_line:200}, issued_amount:125 }};
    assert.equal(display.weeklyInvoiceCalculation(noWallet)[1].amount, null);
    const html = renderToStaticMarkup(React.createElement(cardModule().PayableInvoiceView, { row:noWallet, theme }));
    assert.match(html, /Less Agent Wallet Before Rakeback/); assert.match(html, /Not Available/);
    assert.doesNotMatch(html, /Credit Line Used/);
    const partial = renderToStaticMarkup(React.createElement(cardModule().PayableInvoiceView, {
        row: { ...credit, payer_name:'Agent', payee_name:'Club', status:'partial', paid:50, remaining:75 }, theme,
    }));
    assert.match(partial, /Agent Owes Club<\/div><div[^>]*>75\.00 /);
    assert.match(partial, /Agent Top-Up At Issue<\/dt><dd[^>]*>125\.00/);
});

test('new club invoices explain the signed ECO adjustment without changing the amount due', () => {
    const collection = { version: 1, basis: 'player_result_plus_rakeback', net_after_advances: 120 };
    const results = { version: 1, sign_convention: 'positive_club_owes_union' };
    for (const [amount, label] of [[25.5, 'ECO Charge To Club'], [-25.5, 'ECO Credit To Club'], [0, 'ECO Adjustment']]) {
        const snapshot = { weekly_collection: collection, weekly_player_results: { ...results, eco_charge: amount } };
        const delivered = display.invoiceRowFromMeta({ invoice_type: 'union_weekly_squareup', amount: 120, lines: snapshot });
        const live = row({ calculation: { ...snapshot, issued_amount: 120 }, owed: 100, paid: 30, remaining: 70 });
        for (const invoice of [live, delivered]) {
            const lines = display.weeklyInvoiceCalculation(invoice);
            assert.deepEqual(lines.at(-1), { label: label + ' (Excluded From Amount Due)', amount: Math.abs(amount) });
            assert.equal(lines.find(line => line.label === 'Invoice At Issue To Union').amount, 120);
        }
        assert.equal(display.invoiceHeadlineAmount(live), 70);
    }
    for (const saved of [undefined, results, { ...results, eco_charge: null }, { ...results, eco_charge: '12' },
        { ...results, eco_charge: 12, sign_convention: 'unknown' }]) {
        const lines = display.weeklyInvoiceCalculation(row({ calculation: { weekly_collection: collection, weekly_player_results: saved } }));
        assert.equal(lines.some(line => line.label.includes('ECO')), false);
    }
    const legacy = display.invoiceRowFromMeta({ invoice_type: 'union_weekly_squareup', amount: 120, lines: { weekly_player_results: { ...results, eco_charge: 12 } } });
    assert.equal(display.weeklyInvoiceCalculation(legacy), null);
    const agent = display.invoiceRowFromMeta({ source_credit_invoice_id: 'credit', amount: 120, lines: {
        weekly_credit_basis: { version: 1, credit_line: 200, agent_wallet_before_rakeback: 80 },
        weekly_player_results: { ...results, eco_charge: 12 },
    } });
    assert.equal(display.weeklyInvoiceCalculation(agent).some(line => line.label.includes('ECO')), false);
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
    assert.match(html, /Awaiting KINGS CLUB To Mark This Paid/);
    assert.doesNotMatch(html, /<button/);
});

test('zero-at-issue notices show the result once while retaining both party names', () => {
    const { PayableInvoiceView } = cardModule();
    const invoice = row({ nothing_owed: true, owed: 0, paid: 0, remaining: 0 });
    const html = renderToStaticMarkup(React.createElement(PayableInvoiceView, { row: invoice, theme }));
    assert.equal(html.match(/Nothing Owed/g)?.length, 1);
    assert.match(html, /PokerMogul · KINGS CLUB/);
    assert.doesNotMatch(html, /Mark As Paid/);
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
    const card = extra => row({ kind: 'credit', ...extra });
    const requests = []; let current = card(); let conflict = false;
    const receivablesRequest = async body => { requests.push(body);
        if (body.action === 'status') return { ok: true, status: 200, data: { success: true, payable: true, owed: current.owed, paid: current.paid, remaining: current.remaining, status: current.status, invoice: current } };
        if (conflict) { current = card({ status: 'paid', paid: 1234.5, remaining: 0, can_mark_paid: false, receipts: [{ amount: 1234.5, received_at: '2026-12-02T23:31:00Z', by_name: 'danimal' }] }); return { ok: false, status: 409, data: { success: false, error: 'Invoice changed' } }; }
        current = card({ status: 'paid', paid: 1234.5, remaining: 0, can_mark_paid: false, receipts: [{ amount: 1234.5, received_at: '2026-12-02T23:31:00Z', by_name: 'kingfish' }] });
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
    assert.match(text(tree), /kingfish Confirmed 1,234.50 Chips Received/);
    assert.match(text(tree), /Wed Dec 2, 5:31 PM CST/);
    assert.equal(requests.filter(body => body.action === 'mark_paid').length, 1);
    assert.equal(buttons(tree).filter(b => b.props['data-invoice-action']).length, 0);
    const second = host(); current = card(); conflict = true; requests.length = 0;
    const { default: Live2 } = compile('../src/components/messenger/InvoicePaymentStatus.js', name => name === 'react' ? second.mock
        : name === './AccountingInvoiceCard' ? cardModule(second.mock) : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    const element2 = () => second.mock.createElement(Live2, { invoiceId: row().id, fallback, theme });
    second.render(element2()); await settle(); tree = second.render(element2());
    press(tree, 'Mark As Paid'); tree = second.render(element2());
    await press(tree, 'Confirm 1,234.50 Chips Received From PokerMogul');
    second.render(element2()); await settle();
    assert.match(text(second.render(element2())), /danimal Confirmed 1,234.50 Chips Received/, 'a 409 shows the state someone else recorded');
    const third = host();
    const { default: Live3 } = compile('../src/components/messenger/InvoicePaymentStatus.js', name => name === 'react' ? third.mock
        : name === './AccountingInvoiceCard' ? cardModule(third.mock) : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    current = row({ issuer_name: 'KINGS CLUB', receipts: [{ receipt_id: CLUB, amount: 5, can_correct: true }] });
    const element3 = () => third.mock.createElement(Live3, { invoiceId: row().id, fallback, theme });
    third.render(element3()); await settle(); tree = third.render(element3());
    assert.deepEqual(buttons(tree).map(text).filter(label => /Paid|Receipt|Undo/.test(label)), [], 'a union invoice message is the club\'s copy: nothing on it decides a payment');
    assert.match(text(tree), /Mark This Paid In The KINGS CLUB Invoices Folder/);
});

const partialControlModule = (mock, receivablesRequest) => compile('../src/components/messenger/PartialInvoicePayment.js',
    name => name === 'react' ? mock : name === '../../lib/invoiceDisplay.mjs' ? display
        : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));

test('the Invoices folder lists every open invoice, marks one paid in two taps and leaves the payer row read-only', async () => {
    const { mock, render } = host();
    const requests = [];
    const owed = [row({ kind: 'credit', calculation: { weekly_credit_basis: { version: 1, credit_line: 1500, agent_wallet_before_rakeback: 265.5 }, issued_amount: 1234.5 } }), row({ id: '33333333-3333-4333-8333-333333333333', number: 'CA-000124', kind: 'credit', payer_name: 'Lucky Agent', remaining: 40, owed: 100, paid: 60, status: 'partial' })];
    const owes = [row({ id: '44444444-4444-4444-8444-444444444444', number: 'CA-000125', payer_name: 'KINGS CLUB', payee_name: 'Midway Union', can_mark_paid: false, status: 'overdue' })];
    const receivablesRequest = async body => { requests.push(body); return body.action === 'outstanding'
        ? { ok: true, status: 200, data: { success: true, club: { id: CLUB, name: 'KINGS CLUB', is_union: false }, owed_to_club: owed, club_owes: owes, recently_paid: [], totals: { owed_to_club: 1274.5, club_owes: 1234.5 } } }
        : { ok: true, status: 200, data: { success: true, payments: [] } }; };
    const cards = cardModule(mock);
    const { default: Panel } = compile('../src/components/messenger/OutstandingInvoices.js', name => name === 'react' ? mock
        : name === './PartialInvoicePayment' ? partialControlModule(mock, receivablesRequest) : name === './AccountingInvoiceCard' ? cards : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    const element = () => mock.createElement(Panel, { clubId: CLUB, clubName: 'KINGS CLUB', userId: 'u', theme });
    render(element()); await settle();
    let tree = render(element());
    const all = text(tree);
    for (const part of ['Outstanding Invoices', 'Owed To KINGS CLUB', '1,274.50 Chips', 'KINGS CLUB Owes', 'PokerMogul Owes KINGS CLUB',
        'CA-000123 · Week Mon Nov 23 To Sun Nov 29, 2026 · Due Wed Dec 2, 2:00 AM CST', 'Paid 60.00 Of 100.00', 'Less Agent Wallet Before Rakeback', '265.50', 'Awaiting Midway Union To Mark This Paid', 'Mark All Paid (2)']) assert.ok(all.includes(part), part);
    assert.equal(buttons(tree).filter(b => b.props['data-invoice-action'] === 'mark-paid').length, 3, 'two rows and Mark All, none for the payer row');
    assert.equal(buttons(tree).filter(b => text(b) === 'Record Partial Payment').length, 2, 'only the receiving side can record a partial payment');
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
        : name === './PartialInvoicePayment' ? partialControlModule(mock, receivablesRequest) : name === './AccountingInvoiceCard' ? cardModule(mock) : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    const element = () => mock.createElement(Panel, { clubId: CLUB, theme });
    render(element()); await settle();
    assert.match(text(render(element())), /No Outstanding Invoices/);
});

test('the hub dock shows a payable invoice as a readable card with the same two-tap Mark As Paid', async () => {
    const { mock, render } = host();
    const requests = [];
    const request = async body => { requests.push(body); return body.action === 'status'
        ? { ok: true, status: 200, data: { success: true, payable: true, owed: 1234.5, paid: 0, remaining: 1234.5, status: 'unpaid', invoice: row({ kind: 'credit' }) } }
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

test('partial receipt confirms a valid amount once and retries an uncertain request with its original identity', async () => {
    const h = host();
    const requests = [];
    let changed = 0;
    const Component = compile('../src/components/messenger/PartialInvoicePayment.js', name => {
        if (name === 'react') return h.mock;
        if (name.includes('invoiceDisplay')) return display;
        if (name.includes('ReceivablesClient')) return { receivablesRequest: async body => {
            const item = body.payments[0];
            requests.push({ ...item });
            if (requests.length === 1) throw new TypeError('Connection interrupted');
            return { ok:true, data:{ success:true, payments:[{...item, success:true, chips_transferred:false, duplicate:true}] } };
        }};
        throw Error(name);
    }).default;
    const render = (change = {}) => h.render(React.createElement(Component, {
        row:row(change), disabled:false, theme, onChanged: async () => { changed++; },
    }));
    assert.equal(render({can_mark_paid:false}), null);
    press(render(), 'Record Partial Payment');
    const fill = (index, value) => walk(render()).filter(n => n.type === 'input')[index].props.onChange({target:{value}});
    const submitButton = () => buttons(render()).find(n => n.props.type === 'submit');
    fill(0, '1234.51'); fill(1, 'receipt-117');
    assert.equal(submitButton().props.disabled, true);
    fill(0, '12.34'); fill(1, '  ');
    assert.equal(submitButton().props.disabled, true);
    fill(1, 'receipt-117');
    const submit = () => render().props.onSubmit({preventDefault() {}});
    await submit();
    assert.match(text(render()), /Payment Unconfirmed/);
    assert.ok(walk(render()).filter(n => n.type === 'input').every(n => n.props.disabled));
    await submit();
    assert.deepEqual(requests[0], requests[1]);
    assert.equal(requests[0].amount, 12.34);
    assert.equal(changed, 1);
    assert.match(text(render()), /Record Partial Payment/);
});

test('historical payments without an itemized receipt preserve the paid record without a correction action', () => {
    const { mock, render } = host();
    const { default: Details } = compile('../src/components/messenger/InvoiceReceiptDetails.jsx', name => name === 'react' ? mock : display);
    const view = render(mock.createElement(Details, {row: row({paid: 1200, receipts: []})}));
    assert.match(text(view), /Recorded Without An Itemized Receipt/);
    assert.equal(buttons(view).length, 0);
    const legacy = render(mock.createElement(Details, {row: row({paid: 1200, receipts: [{amount:1200, by_name:'KingFish', can_correct:false, cannot_correct_reason:'Historical Receipt Is Read Only'}]})}));
    assert.match(text(legacy), /Historical Receipt Is Read Only/);
    assert.equal(buttons(legacy).length, 0);
});

test('small receivable can be carried only by explicit confirmation, never as a payment', async () => {
    const { mock, render } = host();
    const requests = [];
    let current = row({ remaining: 50, can_carry: true });
    const receivablesRequest = async body => {
        requests.push(body);
        if (body.action === 'carry_balance') current = row({ carried: 50, remaining: 0, can_carry: false, can_mark_paid: false });
        return { ok: true, data: { success: true, payable: true, invoice: current } };
    };
    const cards = cardModule(mock);
    const { default: Live } = compile('../src/components/messenger/InvoicePaymentStatus.js', name => name === 'react' ? mock
        : name === './AccountingInvoiceCard' ? cards : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    const element = () => mock.createElement(Live, { invoiceId: row().id, theme });
    render(element()); await settle();
    const tree = render(element());
    assert.equal(requests.length, 1);
    await press(tree, 'Confirm Carry Over');
    render(element()); await settle();
    assert.match(text(render(element())), /50.00 Chips Carried/);
    assert.deepEqual(requests.filter(x => x.action !== 'status'), [{ action: 'carry_balance', invoiceId: row().id, expectedRemaining: 50 }]);
});

// Owner, 2026-12-31: "THE RED NOTIFICATION DOESN'T GO AWAY WHEN ITS READ OR
// MARKED AS PAID AND THE REFRESH BUTTON SILENTLY FAILS."
function outstandingPanel(mock, receivablesRequest) {
    return compile('../src/components/messenger/OutstandingInvoices.js', name => name === 'react' ? mock
        : name === './PartialInvoicePayment' ? partialControlModule(mock, receivablesRequest) : name === './AccountingInvoiceCard' ? cardModule(mock)
        : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name)).default;
}
const emptyFolder = { success: true, club: { id: CLUB, name: 'KINGS CLUB', is_union: false }, owed_to_club: [], club_owes: [], recently_paid: [], totals: { owed_to_club: 0, club_owes: 0 } };

test('Refresh says it is refreshing, then when it finished, and reloads the inbox that owns the red count', async () => {
    const { mock, render } = host();
    let answer; let inboxReloads = 0;
    const Panel = outstandingPanel(mock, () => new Promise(resolve => { answer = () => resolve({ ok: true, status: 200, data: emptyFolder }); }));
    const element = () => mock.createElement(Panel, { clubId: CLUB, theme, onRefresh: () => inboxReloads++ });
    render(element()); answer(); await settle();
    let tree = render(element());
    assert.doesNotMatch(text(tree), /Updated/, 'opening the folder is not a refresh');
    const done = press(tree, 'Refresh'); await settle();
    assert.equal(inboxReloads, 1);
    assert.match(text(render(element())), /Refreshing\.\.\./);
    answer(); await done; await settle();
    tree = render(element());
    assert.match(text(tree), /Updated/);
    assert.ok(buttons(tree).some(b => text(b) === 'Refresh'));
});

test('a Refresh that fails says so and offers Retry', async () => {
    const { mock, render } = host();
    let ok = true;
    const Panel = outstandingPanel(mock, async () => ok ? { ok: true, status: 200, data: emptyFolder } : { ok: false, status: 503, data: null });
    const element = () => mock.createElement(Panel, { clubId: CLUB, theme });
    render(element()); await settle();
    ok = false;
    await press(render(element()), 'Refresh'); await settle();
    const tree = render(element());
    assert.match(text(tree), /Invoices Could Not Be Loaded\./);
    assert.doesNotMatch(text(tree), /Updated/);
    assert.ok(buttons(tree).some(b => text(b) === 'Retry'));
});

test('marking an invoice paid tells the folder, and the folder reloads the inbox', async () => {
    const { mock, render } = host();
    let changed = 0;
    const Panel = outstandingPanel(mock, async body => ({ ok: true, status: 200, data: body.action === 'outstanding' ? { ...emptyFolder, owed_to_club: [row({ kind: 'credit' })] } : { success: true, payments: [] } }));
    const element = () => mock.createElement(Panel, { clubId: CLUB, theme, onChanged: () => changed++ });
    render(element()); await settle();
    press(render(element()), 'mark-paid');
    await press(render(element()), 'Confirm 1,234.50 Chips Received From PokerMogul'); await settle();
    assert.equal(changed, 1);
    const folder = fs.readFileSync(new URL('../src/components/messenger/InvoicesFolder.js', import.meta.url), 'utf8');
    assert.equal(folder.match(/onInboxChanged\?\.\(\)/g).length, 3, 'mark paid, Refresh and Paid History each reload the inbox');
    assert.match(fs.readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8'), /onInboxChanged=\{\(\) => \{ loadConversationsRef\.current\?\.\(user\.id, \{ invalidate: true \}\); refreshUnread\?\.\(\); \}\}/);
});

test('a club folder never offers Mark As Paid on a union invoice, even to a person who also runs the union', async () => {
    for (const [isUnion, expected] of [[false, 0], [true, 1]]) {
        const { mock, render } = host();
        const Panel = outstandingPanel(mock, async () => ({ ok: true, status: 200, data: { ...emptyFolder, club: { id: CLUB, name: 'KINGS CLUB', is_union: isUnion },
            owed_to_club: [row({ issuer_name: 'PokerMogul' })] } }));
        const element = () => mock.createElement(Panel, { clubId: CLUB, theme });
        render(element()); await settle();
        const tree = render(element());
        assert.equal(buttons(tree).filter(b => b.props['data-invoice-action'] === 'mark-paid').length, expected);
        assert.equal(/Mark This Paid In The PokerMogul Invoices Folder/.test(text(tree)), !isUnion);
    }
});

test('marking invoices paid reads the marker\'s own copies, once per conversation, and never fails the payment', async () => {
    const { readPaidInvoices } = compile('../pages/api/messenger/receivables.js', () => ({}));
    const lookups = []; const reads = [];
    const copy = (id, conversation_id, created_at) => ({ message: { id, conversation_id, created_at } });
    const db = {
        from: () => { const q = { select: () => q, eq: (c, v) => { assert.deepEqual([c, v], ['recipient_id', 'me']); return q; },
            in: async (c, ids) => { lookups.push(ids.length); return { data: lookups.length === 1
                ? [copy('m1', 'c1', '2026-12-28T10:00:00Z'), copy('m2', 'c1', '2026-12-29T10:00:00Z'), { message: null }] : [copy('m3', 'c2', '2026-12-28T10:00:00Z')], error: null }; } }; return q; },
        rpc: async (name, args) => { reads.push([name, args.p_conversation_id, args.p_through_message_id, args.p_user_id]); return { error: null }; },
    };
    await readPaidInvoices(db, 'me', Array.from({ length: 150 }, (_, i) => `i${i}`));
    assert.deepEqual(lookups, [100, 50]);
    assert.deepEqual(reads, [['fn_mark_messages_read_through', 'c1', 'm2', 'me'], ['fn_mark_messages_read_through', 'c2', 'm3', 'me']]);
    const warn = console.warn; console.warn = () => {};
    try { await readPaidInvoices({ from: () => { throw new Error('down'); } }, 'me', ['i1']); } finally { console.warn = warn; }
});
