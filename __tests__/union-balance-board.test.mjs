// The union owner's Balance Board, Paid History and the receipt trail: every
// club's balance at a glance, live, and who marked each payment paid and when.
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
const UNION = 'fade0000-0000-4000-8000-000000000001';
const KINGS = '11111111-1111-4111-8111-111111111111';
const SAVAGE = '55555555-5555-4555-8555-555555555555';
const DEEP = '66666666-6666-4666-8666-666666666666';

function compile(path, resolve, jsx = ts.JsxEmit.React) {
    const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), {
        fileName: 'fixture.jsx', compilerOptions: { jsx, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const module = { exports: {} };
    const dependencies = withInvoiceParts(resolve, jsx);
    new Function('require', 'module', 'exports', code)(dependencies, module, module.exports);
    return module.exports;
}

// Same small hook host as the mark-paid suite: state per component position,
// effects rerun when their dependencies change, every component expanded.
function host() {
    const slots = new Map(); const effects = []; let scope = ''; let index = 0;
    const slot = make => { const key = `${scope}#${index++}`; if (!slots.has(key)) slots.set(key, make()); return slots.get(key); };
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
        if (node.type === React.Fragment) return expand(node.props.children, `${path}/frag`);
        return { type: node.type, props: { ...node.props, children: expand(node.props.children, `${path}/${String(node.type)}`) } };
    };
    const render = element => { const tree = expand(element, ''); while (effects.length) effects.shift()(); return tree; };
    return { mock, render };
}
const walk = (node, out = []) => { if (Array.isArray(node)) node.forEach(n => walk(n, out)); else if (node && typeof node === 'object') { out.push(node); walk(node.props.children, out); } return out; };
const text = node => Array.isArray(node) ? node.map(text).join('') : node && typeof node === 'object' ? text(node.props.children) : node === null || node === undefined || node === false || node === true ? '' : String(node);
const buttons = tree => walk(tree).filter(n => n.type === 'button');
const settle = () => new Promise(resolve => setImmediate(resolve));

const boardData = (extra = {}) => ({ success: true, as_of: '2026-12-03T00:51:00Z', union: { id: UNION, name: 'Midway Union' },
    clubs: [
        { club_id: KINGS, club_name: 'KINGS CLUB', is_member: true, owes_union: 538115.1, union_owes: 0, net: 538115.1, direction: 'owes_union', open_count: 8, overdue_count: 7,
            oldest_due_at: '2026-10-21T06:00:00Z', oldest_week_start: '2026-10-12T07:00:00Z', oldest_week_end: '2026-10-19T07:00:00Z', days_overdue: 42, paid_last_14_days: 50,
            last_payment: { amount: 50, by_name: 'kingfish', received_at: '2026-12-02T03:00:46Z', invoice_number: 'CA-2026-00033357' } },
        { club_id: SAVAGE, club_name: 'Club Savage', is_member: true, owes_union: 0, union_owes: 969.3, net: -969.3, direction: 'owed_by_union', open_count: 3, overdue_count: 0,
            days_overdue: 0, paid_last_14_days: 0, last_payment: null },
        { club_id: DEEP, club_name: 'Deep Stack Society', is_member: true, owes_union: 0, union_owes: 0, net: 0, direction: 'settled', open_count: 0, overdue_count: 0,
            days_overdue: 0, paid_last_14_days: 0, last_payment: null },
    ],
    totals: { owed_to_union: 538115.1, union_owes: 969.3, net: 537145.8, open_count: 11, overdue_count: 7, paid_last_14_days: 50, club_count: 3, reconciled: true }, ...extra });

const outstandingRow = (extra = {}) => ({ id: '22222222-2222-4222-8222-222222222222', number: 'MIDWAY-56', kind: 'union', title: 'Weekly Union Settlement',
    payer_name: 'KINGS CLUB', payee_name: 'Midway Union', period_start: '2026-11-23T08:00:00Z', period_end: '2026-11-30T08:00:00Z', due_at: '2026-12-05T01:25:00Z',
    owed: 1000, paid: 0, remaining: 1000, status: 'unpaid', nothing_owed: false, can_mark_paid: true, receipts: [], club_id: KINGS, club_name: 'KINGS CLUB', ...extra });

test('balance helpers say the direction in words, keep cents and show Chicago clock times', () => {
    assert.deepEqual(display.balanceDirectionDisplay({ direction: 'owes_union' }), { key: 'owes_union', label: 'Owes The Union', tone: 'paid' });
    assert.equal(display.balanceDirectionDisplay({ direction: 'owed_by_union' }).label, 'Union Owes');
    assert.equal(display.balanceDirectionDisplay({ direction: 'settled' }).label, 'Settled');
    assert.equal(display.balanceDirectionDisplay(null).label, 'Settled');
    assert.equal(display.balanceNetAmount({ net: -969.3 }), 969.3);
    assert.equal(display.balanceNetAmount({ net: null }), null);
    assert.equal(display.balanceOpenLabel(0), 'No Open Invoices');
    assert.equal(display.balanceOpenLabel(1), '1 Open Invoice');
    assert.equal(display.balanceOpenLabel(8), '8 Open Invoices');
    assert.equal(display.balanceOverdueLabel(boardData().clubs[0]), 'Oldest 42 Days Overdue (Week Mon Oct 12 To Sun Oct 18, 2026)');
    assert.equal(display.balanceOverdueLabel({ days_overdue: 1, overdue_count: 1 }), 'Oldest 1 Day Overdue');
    assert.equal(display.balanceOverdueLabel(boardData().clubs[1]), null);
    assert.equal(display.balanceLastPaymentLine(boardData().clubs[0]), 'Last Paid 50.00 By kingfish · Tue Dec 1, 9:00 PM CST');
    assert.equal(display.balanceLastPaymentLine(boardData().clubs[1]), null);
    assert.equal(display.balanceUpdatedLabel('2026-12-03T00:51:00Z'), 'Updated 6:51 PM CST');
    assert.equal(display.invoiceClockLabel('2026-07-02T22:31:00Z'), '5:31 PM CDT');
    assert.equal(display.balanceUpdatedLabel(null), null);
    assert.equal(display.BALANCE_BOARD_POLL_MS, 30000);
});

test('a receipt never shows a blank name or a raw account id', () => {
    assert.equal(display.receiptActorName({ by_name: 'kingfish' }), 'kingfish');
    assert.equal(display.receiptActorName({ by_name: '   ' }), 'Unnamed Member');
    assert.equal(display.receiptActorName({ by_name: null }), 'Unnamed Member');
    assert.equal(display.receiptActorName({ by_name: '47965354-0e56-43ef-931c-ddaab82af765' }), 'Unnamed Member');
    assert.equal(display.invoiceReceiptLine({ by_name: '', received_at: '2026-12-02T23:31:00Z' }), 'Marked Paid By Unnamed Member · Wed Dec 2, 5:31 PM CST');
    assert.equal(display.invoiceReceiptLine({ by_name: 'Club Arena System', received_at: '2026-12-02T23:31:00Z' }), 'Marked Paid By Club Arena System · Wed Dec 2, 5:31 PM CST');
});

test('rows narrow to one club and paid history reads as who paid whom', () => {
    const rows = [outstandingRow(), outstandingRow({ id: 'b', club_id: SAVAGE })];
    assert.deepEqual(display.rowsForClub(rows, SAVAGE).map(r => r.id), ['b']);
    assert.equal(display.rowsForClub(rows, null).length, 2);
    assert.deepEqual(display.rowsForClub(null, KINGS), []);
    assert.equal(display.paidHistoryHeadline({ payer_name: 'KINGS CLUB', payee_name: 'Midway Union' }), 'KINGS CLUB Paid Midway Union');
    assert.equal(display.paidHistoryHeadline({ title: 'Agent Wallet Top-Up' }), 'Agent Wallet Top-Up');
    assert.equal(display.paidHistoryHeadline({}), 'Payment Recorded');
    assert.equal(display.paidHistoryDetail({ number: 'CA-1', reference: ' Zelle ' }), 'CA-1 · Reference Zelle');
    assert.equal(display.paidHistoryDetail({}), '');
});

const boardModule = (mock, receivablesRequest) => compile('../src/components/messenger/BalanceBoard.js', name => name === 'react' ? mock
    : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));

test('the board shows union totals, each club net coloured by direction, and a tap picks the club', async () => {
    const { mock, render } = host();
    const requests = [];
    const receivablesRequest = async body => { requests.push(body); return { ok: true, status: 200, data: boardData() }; };
    const { default: Board } = boardModule(mock, receivablesRequest);
    const picked = [];
    const element = () => mock.createElement(Board, { unionId: UNION, theme, onSelectClub: club => picked.push(club.club_id) });
    render(element()); await settle();
    const tree = render(element());
    const all = text(tree);
    for (const part of ['Balance Board', 'Midway Union · Updated 6:51 PM CST', 'Clubs Owe The Union', '538,115.10', 'Union Owes Clubs', '969.30',
        'Net Owed To The Union', '537,145.80 Chips', '11 Open Invoices · 7 Overdue · 50.00 Paid In The Last 14 Days',
        'KINGS CLUB', 'Owes The Union', '8 Open Invoices', 'Oldest 42 Days Overdue', 'Last Paid 50.00 By kingfish · Tue Dec 1, 9:00 PM CST',
        'Club Savage', 'Union Owes', 'Deep Stack Society', 'Settled', 'No Open Invoices']) assert.ok(all.includes(part), part);
    assert.deepEqual(requests, [{ action: 'balance_board', unionId: UNION }]);
    const nets = walk(tree).filter(n => n.props?.['data-balance-net']);
    assert.deepEqual(nets.map(n => [n.props['data-balance-net'], n.props.style.color]),
        [['owes_union', display.INVOICE_TONES.paid], ['owed_by_union', display.INVOICE_TONES.danger], ['settled', display.INVOICE_TONES.muted]]);
    const selectable = buttons(tree).filter(b => b.props['data-balance-select']);
    assert.deepEqual(selectable.map(b => b.props['data-balance-select']), [KINGS, SAVAGE], 'a settled club has nothing to open');
    selectable[1].props.onClick();
    assert.deepEqual(picked, [SAVAGE]);
    assert.doesNotMatch(renderToStaticMarkup(React.createElement('div', null, all)), /—|NaN|undefined/);
});

test('the board refreshes every 30 seconds only while visible, and hides itself for a club owner', async () => {
    const saved = { window: globalThis.window, document: globalThis.document };
    const timers = []; const listeners = {};
    globalThis.window = { setInterval: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearInterval: () => {} };
    globalThis.document = { visibilityState: 'visible', addEventListener: (k, fn) => { listeners[k] = fn; }, removeEventListener: () => {} };
    try {
        const { mock, render } = host();
        let count = 0;
        const receivablesRequest = async () => { count++; return { ok: true, status: 200, data: boardData({ as_of: `2026-12-03T00:5${count}:00Z` }) }; };
        const { default: Board } = boardModule(mock, receivablesRequest);
        const element = () => mock.createElement(Board, { unionId: UNION, theme, active: true });
        render(element()); await settle();
        assert.equal(timers.length, 1); assert.equal(timers[0].ms, 30000);
        timers[0].fn(); await settle();
        assert.equal(count, 2, 'a tick reloads');
        assert.match(text(render(element())), /Updated 6:52 PM CST/);
        globalThis.document.visibilityState = 'hidden';
        timers[0].fn(); await settle();
        assert.equal(count, 2, 'a hidden tab does not poll');
        globalThis.document.visibilityState = 'visible'; listeners.visibilitychange(); await settle();
        assert.equal(count, 3, 'coming back refreshes at once');

        const second = host(); let hidden = 0;
        const { default: Board2 } = boardModule(second.mock, async () => ({ ok: false, status: 403, data: { success: false } }));
        second.render(second.mock.createElement(Board2, { unionId: UNION, theme, onUnavailable: () => hidden++ })); await settle();
        assert.equal(hidden, 1);
    } finally { globalThis.window = saved.window; globalThis.document = saved.document; }
});

const cardModule = mock => compile('../src/components/messenger/AccountingInvoiceCard.js',
    name => name === 'react' ? mock : name === '../../lib/accountingMessage.mjs' ? accounting : require(name));

function folderModule(mock, receivablesRequest) {
    const resolveCommon = name => name === 'react' ? mock : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : null;
    const cards = cardModule(mock);
    const partial = compile('../src/components/messenger/PartialInvoicePayment.js', name => resolveCommon(name) || require(name));
    const outstanding = compile('../src/components/messenger/OutstandingInvoices.js', name => resolveCommon(name) || (name === './AccountingInvoiceCard' ? cards : name === './PartialInvoicePayment' ? partial : require(name)));
    const board = compile('../src/components/messenger/BalanceBoard.js', name => resolveCommon(name) || require(name));
    const history = compile('../src/components/messenger/PaidHistory.js', name => resolveCommon(name) || require(name));
    return compile('../src/components/messenger/InvoicesFolder.js', name => name === 'react' ? mock : name === './OutstandingInvoices' ? outstanding
        : name === './BalanceBoard' ? board : name === './PaidHistory' ? history : require(name));
}

test('a union workspace opens on the Balance Board; tapping a club shows only its invoices, and Mark As Paid refreshes the board', async () => {
    const { mock, render } = host();
    const requests = [];
    let paid = false;
    const owed = [outstandingRow(), outstandingRow({ id: '33333333-3333-4333-8333-333333333333', number: 'CA-9', payer_name: 'Agent', club_id: UNION, club_name: 'Midway Union', remaining: 75.25 })];
    const owes = [outstandingRow({ id: '44444444-4444-4444-8444-444444444444', number: 'MIDWAY-54', payer_name: 'Midway Union', payee_name: 'Club Savage', club_id: SAVAGE, remaining: 969.3, can_mark_paid: false })];
    const receivablesRequest = async body => { requests.push(body);
        if (body.action === 'outstanding') return { ok: true, status: 200, data: { success: true, club: { id: UNION, name: 'Midway Union', is_union: true },
            owed_to_club: paid ? owed.slice(1) : owed, club_owes: owes, recently_paid: [], totals: { owed_to_club: paid ? 75.25 : 1075.25, club_owes: 969.3 } } };
        if (body.action === 'balance_board') return { ok: true, status: 200, data: boardData() };
        if (body.action === 'mark_paid') { paid = true; return { ok: true, status: 200, data: { success: true, payments: [] } }; }
        if (body.action === 'paid_history') return { ok: true, status: 200, data: { success: true, rows: [], total_count: 0, next_cursor: null } };
        throw new Error(body.action); };
    const { default: Folder } = folderModule(mock, receivablesRequest);
    const element = () => mock.createElement(Folder, { clubId: UNION, clubName: 'Midway Union', userId: 'u', theme });
    render(element()); await settle(); render(element()); await settle();
    let tree = render(element());
    const tabs = buttons(tree).filter(b => b.props['data-invoice-view']);
    assert.deepEqual(tabs.map(b => [text(b), b.props['aria-selected']]), [['Balance Board', true], ['Outstanding', false], ['Weekly', false]]);
    const boardWrap = walk(tree).find(n => n.props?.hidden !== undefined && walk(n).some(x => x.props?.['data-balance-board'] === ''));
    assert.equal(boardWrap.props.hidden, false, 'board is the visible view');
    buttons(tree).find(b => b.props['data-balance-select'] === KINGS).props.onClick(); await settle();
    tree = render(element());
    assert.equal(buttons(tree).find(b => b.props['data-invoice-view'] === 'outstanding').props['aria-selected'], true);
    const list = walk(tree).find(n => n.props?.['data-outstanding-invoices'] === '');
    const shownRows = walk(list).filter(n => n.props?.['data-invoice-row']).map(n => n.props['data-invoice-row']);
    assert.deepEqual(shownRows, [owed[0].id], 'only KINGS CLUB invoices show');
    assert.match(text(list), /Showing KINGS CLUB Only/);
    assert.match(text(list), /1,000\.00 Chips/, 'the section total is the filtered club total');
    const before = requests.filter(b => b.action === 'balance_board').length;
    buttons(list).find(b => text(b) === 'Mark As Paid').props.onClick();
    tree = render(element());
    await buttons(tree).find(b => text(b) === 'Confirm 1,000.00 Chips Received From KINGS CLUB').props.onClick(); await settle();
    render(element()); await settle();
    assert.equal(requests.filter(b => b.action === 'mark_paid').length, 1);
    assert.ok(requests.filter(b => b.action === 'balance_board').length > before, 'the board reloads right after Mark As Paid');
    tree = render(element());
    buttons(tree).find(b => text(b) === 'Show All Clubs').props.onClick();
    tree = render(element());
    const all = walk(walk(tree).find(n => n.props?.['data-outstanding-invoices'] === '')).filter(n => n.props?.['data-invoice-row']).map(n => n.props['data-invoice-row']);
    assert.deepEqual(all, [owed[1].id, owes[0].id]);
});

test('a club workspace shows no Balance Board and never asks for one', async () => {
    const { mock, render } = host();
    const requests = [];
    const receivablesRequest = async body => { requests.push(body); return { ok: true, status: 200, data: body.action === 'outstanding'
        ? { success: true, club: { id: KINGS, name: 'KINGS CLUB', is_union: false }, owed_to_club: [], club_owes: [outstandingRow({ can_mark_paid: false })], recently_paid: [], totals: { owed_to_club: 0, club_owes: 1000 } }
        : { success: true, rows: [], total_count: 0, next_cursor: null } }; };
    const { default: Folder } = folderModule(mock, receivablesRequest);
    const element = () => mock.createElement(Folder, { clubId: KINGS, clubName: 'KINGS CLUB', userId: 'u', theme });
    render(element()); await settle();
    const tree = render(element());
    assert.deepEqual(buttons(tree).filter(b => b.props['data-invoice-view']).map(text), ['Outstanding', 'Weekly'], 'no Balance Board tab');
    assert.equal(requests.filter(b => b.action === 'balance_board').length, 0);
    assert.match(text(tree), /Outstanding Invoices/); assert.match(text(tree), /Paid History/);
});

test('Paid History opens newest first, names who marked each payment and pages with the cursor', async () => {
    const { mock, render } = host();
    const requests = [];
    const page1 = { success: true, total_count: 3, next_cursor: { before_at: '2026-12-01T00:00:00Z', before_key: 'r:b' }, rows: [
        { key: 'r:a', number: 'MIDWAY-54', payer_name: 'Midway Union', payee_name: 'Club Savage', amount: 25, by_name: 'savage', received_at: '2026-12-02T23:31:00Z', reference: 'Venmo' },
        { key: 'r:b', number: 'MIDWAY-50', payer_name: 'KINGS CLUB', payee_name: 'Midway Union', amount: 100, by_name: '  ', received_at: '2026-12-01T00:00:00Z', reference: 'Zelle' }] };
    const page2 = { success: true, total_count: 3, next_cursor: null, rows: [
        { key: 'b:x:1', number: 'MIDWAY-50', payer_name: 'KINGS CLUB', payee_name: 'Midway Union', amount: 50, by_name: 'Club Arena System', received_at: '2026-10-01T15:00:00Z', reference: 'Cash' }] };
    const receivablesRequest = async body => { requests.push(body); return { ok: true, status: 200, data: body.before ? page2 : page1 }; };
    const { default: History } = compile('../src/components/messenger/PaidHistory.js', name => name === 'react' ? mock
        : name === '../../lib/invoiceDisplay.mjs' ? display : name === './invoiceReceivablesClient' ? { receivablesRequest } : require(name));
    const element = () => mock.createElement(History, { clubId: UNION, theme });
    let tree = render(element());
    assert.equal(requests.length, 0, 'nothing loads until opened');
    buttons(tree).find(b => b.props['data-paid-history-toggle'] === '').props.onClick(); await settle();
    tree = render(element());
    const all = text(tree);
    for (const part of ['Paid History (3)', 'Midway Union Paid Club Savage', '25.00', 'Marked Paid By savage · Wed Dec 2, 5:31 PM CST', 'MIDWAY-54 · Reference Venmo',
        'Marked Paid By Unnamed Member · Mon Nov 30, 6:00 PM CST']) assert.ok(all.includes(part), part);
    assert.deepEqual(requests[0], { action: 'paid_history', clubId: UNION, limit: 25, before: null });
    buttons(tree).find(b => text(b) === 'Show More').props.onClick(); await settle();
    tree = render(element());
    assert.deepEqual(requests[1].before, page1.next_cursor);
    assert.deepEqual(walk(tree).filter(n => n.props?.['data-paid-history-row']).map(n => n.props['data-paid-history-row']), ['r:a', 'r:b', 'b:x:1']);
    assert.match(text(tree), /Marked Paid By Club Arena System · Thu Oct 1, 10:00 AM CDT/);
    assert.equal(buttons(tree).filter(b => text(b) === 'Show More').length, 0, 'the last page has no Show More');
});

test('the invoice card in a chat shows the full receipt trail: every partial payment with who and when', () => {
    const { PayableInvoiceView } = cardModule(React);
    const html = renderToStaticMarkup(React.createElement(PayableInvoiceView, { theme, onMarkPaid: async () => {}, row: outstandingRow({ owed: 1000, paid: 600, remaining: 400, status: 'partial',
        receipts: [{ amount: 200, reference: 'Zelle 1', received_at: '2026-11-13T18:00:00Z', by_name: 'Kingfish' },
            { amount: 400, reference: 'Zelle 2', received_at: '2026-11-30T23:31:00Z', by_name: 'Danimal' }] }) }));
    assert.match(html, /Marked Paid By Kingfish · Fri Nov 13, 12:00 PM CST/);
    assert.match(html, /200\.00 Chips/);
    assert.match(html, /Marked Paid By Danimal · Mon Nov 30, 5:31 PM CST/);
    assert.match(html, /400\.00 Chips/);
    assert.ok(html.indexOf('Kingfish') < html.indexOf('Danimal'), 'oldest payment first, as received');
});

test('the receivables route validates and forwards balance_board and paid_history to the read-only functions', async () => {
    const calls = [];
    let rpcAnswer = () => ({ data: { success: true }, error: null });
    const route = compile('../pages/api/messenger/receivables.js', name =>
        name === '../../../src/lib/supabaseServerClient' ? { createClient: () => ({ rpc: async (fn, args) => { calls.push({ fn, args }); return rpcAnswer(); } }) }
        : name === '../../../src/lib/serverAuth' ? { getServerUserWithFallback: async () => ({ user: { id: 'user-1' } }) }
        : name === '../../../src/lib/apiRateLimit' ? { applyRateLimit: () => true, LIMITS: { read: {} } } : require(name));
    process.env.SUPABASE_SERVICE_ROLE_KEY ||= 'test'; process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://localhost';
    const call = async body => { const res = { code: 0, body: null, setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } };
        await route.default({ method: 'POST', body, headers: {} }, res); return res; };
    assert.equal((await call({ action: 'balance_board', unionId: 'nope' })).code, 400);
    for (const [body, fn, args] of [
        [{ action: 'week_book', scopeId: UNION }, 'fn_invoice_week_book', { p_user: 'user-1', p_scope: UNION, p_period_end: null }],
        [{ action: 'running_week', scopeId: UNION, agentId: KINGS }, 'fn_invoice_running_week', { p_user: 'user-1', p_scope: UNION, p_agent: KINGS }],
        [{ action: 'history', scopeId: UNION }, 'fn_invoice_history', { p_user: 'user-1', p_scope: UNION, p_agent: null }],
        [{ action: 'resend', kind: 'invoice', invoiceId: KINGS }, 'fn_resend_weekly_document', { p_user: 'user-1', p_kind: 'invoice', p_invoice: KINGS, p_club: null, p_agent: null, p_period_end: null }],
        [{ action: 'resend', kind: 'statement', clubId: KINGS, agentId: SAVAGE, periodEnd: '2026-12-28T08:00:00Z' }, 'fn_resend_weekly_document', { p_user: 'user-1', p_kind: 'statement', p_invoice: null, p_club: KINGS, p_agent: SAVAGE, p_period_end: '2026-12-28T08:00:00Z' }],
        [{ action: 'set_reminders', scopeId: UNION, clubId: KINGS, on: false }, 'fn_set_invoice_reminders', { p_user: 'user-1', p_scope: UNION, p_club: KINGS, p_on: false }],
    ]) { assert.equal((await call(body)).code, 200, body.action); assert.deepEqual(calls.at(-1), { fn, args }); }
    const sent = calls.length;
    for (const body of [{ action: 'week_book', scopeId: 'nope' }, { action: 'week_book', scopeId: UNION, periodEnd: 'x' }, { action: 'history', scopeId: UNION, agentId: 'x' }, { action: 'resend', kind: 'other', invoiceId: KINGS },
        { action: 'resend', kind: 'statement', clubId: KINGS }, { action: 'set_reminders', scopeId: UNION, clubId: KINGS, on: 'yes' }]) assert.equal((await call(body)).code, 400, JSON.stringify(body));
    assert.equal(calls.length, sent, 'a refused request never reaches the database');
    assert.equal((await call({ action: 'balance_board', unionId: UNION })).code, 200);
    assert.deepEqual(calls.at(-1), { fn: 'fn_union_balance_board', args: { p_user: 'user-1', p_union: UNION } });
    assert.equal((await call({ action: 'paid_history', clubId: KINGS })).code, 200);
    assert.deepEqual(calls.at(-1), { fn: 'fn_messenger_paid_history', args: { p_user: 'user-1', p_club: KINGS, p_limit: 25, p_before_at: null, p_before_key: null } });
    await call({ action: 'paid_history', clubId: KINGS, limit: 10, before: { before_at: '2026-12-01T00:00:00Z', before_key: 'r:b' } });
    assert.deepEqual(calls.at(-1).args, { p_user: 'user-1', p_club: KINGS, p_limit: 10, p_before_at: '2026-12-01T00:00:00Z', p_before_key: 'r:b' });
    assert.equal((await call({ action: 'carry_balance', invoiceId: KINGS, expectedRemaining: 100, user: 'forged' })).code, 200);
    assert.deepEqual(calls.at(-1), { fn: 'fn_messenger_carry_union_balance', args: { p_user: 'user-1', p_invoice: KINGS, p_expected: 100 } });
    const n = calls.length;
    for (const amount of [0, -1, 100.01, 0.001, '50']) assert.equal((await call({ action: 'carry_balance', invoiceId: KINGS, expectedRemaining: amount })).code, 400);
    for (const bad of [{ clubId: 'x' }, { clubId: KINGS, limit: 0 }, { clubId: KINGS, limit: 101 }, { clubId: KINGS, limit: 2.5 },
        { clubId: KINGS, before: { before_at: 'soon', before_key: 'k' } }, { clubId: KINGS, before: { before_at: '2026-12-01T00:00:00Z' } }])
        assert.equal((await call({ action: 'paid_history', ...bad })).code, 400, JSON.stringify(bad));
    assert.equal(calls.length, n, 'invalid requests never reach the database');
    rpcAnswer = () => ({ data: null, error: { code: '42501', message: 'Only the union owner, co-owner or admin may read the balance board' } });
    const denied = await call({ action: 'balance_board', unionId: UNION });
    assert.equal(denied.code, 403);
});

test('the new invoice surfaces are wired in, have no em dashes or emoji, and the readers stay read-only', () => {
    for (const file of ['../src/components/messenger/BalanceBoard.js', '../src/components/messenger/PaidHistory.js', '../src/components/messenger/InvoicesFolder.js',
        '../src/lib/invoiceDisplay.mjs', '../src/components/messenger/OutstandingInvoices.js', '../supabase/migrations/20261203005106_union_balance_board_and_paid_history.sql']) {
        const source = fs.readFileSync(new URL(file, import.meta.url), 'utf8');
        assert.doesNotMatch(source, /—/, `${file} has no em dash`);
        assert.doesNotMatch(source, /\p{Extended_Pictographic}/u, `${file} has no emoji`);
    }
    const page = fs.readFileSync(new URL('../pages/hub/messenger.js', import.meta.url), 'utf8');
    assert.match(page, /(?:import InvoicesFolder from|const InvoicesFolder = dynamic\(\(\) => import\()\s*'\.\.\/\.\.\/src\/components\/messenger\/InvoicesFolder'/);
    const sql = fs.readFileSync(new URL('../supabase/migrations/20261203005106_union_balance_board_and_paid_history.sql', import.meta.url), 'utf8');
    const body = sql.split('\nCOMMIT;')[0];
    assert.doesNotMatch(body, /\b(INSERT INTO|UPDATE public\.|DELETE FROM|TRUNCATE|CREATE TABLE|ALTER TABLE)\b/i, 'no writes and no table DDL');
    assert.equal((body.match(/LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public','pg_temp'/g) || []).length, 3);
    assert.equal((body.match(/GRANT EXECUTE ON FUNCTION .* TO service_role;/g) || []).length, 3);
    assert.equal((body.match(/REVOKE ALL ON FUNCTION .* FROM PUBLIC,anon,authenticated;/g) || []).length, 3);
});
