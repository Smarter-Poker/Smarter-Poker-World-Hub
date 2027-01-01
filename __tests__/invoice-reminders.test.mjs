// Unpaid invoice reminders: a 48 hour nudge to whoever owes, a 5 day flag to
// the union owner (or the standalone club owner), one message per recipient
// per stage, delivered as a Messenger message plus a pushed notification.
// The database behaviour is proven in __tests__/sql/invoice-reminders.sql.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as display from '../src/lib/invoiceDisplay.mjs';
import { eventToTypeKey } from '../src/lib/push/push-prefs.js';
import { resolveNotificationRoute } from '../src/lib/notificationRoute.js';
import { withInvoiceParts } from './helpers/invoiceParts.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const SYSTEM = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
const CLUB = '11111111-1111-4111-8111-111111111111';
const CONV = '33333333-3333-4333-8333-333333333333';
const theme = { card: '#242526', text: '#e4e6eb', textSec: '#b0b3b8', border: '#3e4042', blue: '#0084ff' };
const item = (extra = {}) => ({
    invoice_id: '22222222-2222-4222-8222-222222222222', number: 'MIDWAY-56', payer_name: 'Club Savage', payee_name: 'Midway Union',
    remaining: 2200.6, status: 'overdue', period_start: '2026-11-23T08:00:00Z', period_end: '2026-11-30T08:00:00Z',
    issued_at: '2026-12-02T01:25:00Z', link_club_id: CLUB, link_conversation_id: null, ...extra,
});
const meta = (extra = {}) => ({ kind: 'invoice_reminder', stage: 'nudge', items: [item()], ...extra });

function compileCard() {
    const code = ts.transpileModule(read('../src/components/messenger/InvoiceReminderCard.js'), {
        fileName: 'card.jsx', compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const module = { exports: {} };
    const resolve = name => (name === 'react' ? React : name.endsWith('invoiceDisplay.mjs') ? display : name.endsWith('invoiceReceivablesClient') ? {} : require(name));
    new Function('require', 'module', 'exports', code)(withInvoiceParts(resolve), module, module.exports);
    return module.exports.ReminderBalances;
}

test('each listed invoice opens its own thread or the workspace Outstanding Invoices, built from ids only', () => {
    assert.equal(display.invoiceReminderHref(item()), `/hub/messenger?clubId=${CLUB}&folder=invoices`);
    assert.equal(display.invoiceReminderHref(item({ link_conversation_id: CONV })), `/hub/messenger?conversation=${CONV}`);
    assert.equal(display.invoiceReminderHref(item({ link_club_id: 'javascript:alert(1)' })), '/hub/messenger');
    assert.equal(display.invoiceReminderHref(item({ link_club_id: `${CLUB}&x=1`, link_conversation_id: 'https://evil.example' })), '/hub/messenger');
});

test('the card is drawn only for the platform sender, never for metadata on an ordinary message', () => {
    assert.equal(display.invoiceReminderMessageMeta({ sender_id: SYSTEM, media_metadata: meta() })?.stage, 'nudge');
    assert.equal(display.invoiceReminderMessageMeta({ sender_id: SYSTEM.toUpperCase(), media_metadata: meta({ stage: 'flag' }) })?.stage, 'flag');
    assert.equal(display.invoiceReminderMessageMeta({ sender_id: CLUB, media_metadata: meta() }), null);
    assert.equal(display.invoiceReminderMessageMeta({ sender_id: SYSTEM, media_metadata: meta({ items: [] }) }), null);
    assert.equal(display.invoiceReminderMessageMeta({ sender_id: SYSTEM, media_metadata: meta({ stage: 'other' }) }), null);
    assert.equal(display.invoiceReminderMessageMeta({ sender_id: SYSTEM, is_deleted: true, media_metadata: meta() }), null);
});

test('the reminder card lists who owes whom, the remaining amount, the week and Chicago time, in Title Case', () => {
    const Card = compileCard();
    const rows = new Map([[item().invoice_id, item()], ['44444444-4444-4444-8444-444444444444', item({ remaining: 0.1 })]]);
    const html = renderToStaticMarkup(React.createElement(Card, { rows, meta: meta({ items: [item(), item({ invoice_id: '44444444-4444-4444-8444-444444444444', number: 'CA-58', payer_name: 'Twin', payee_name: 'Kings Club', remaining: 0.1, link_conversation_id: CONV })] }), theme }));
    assert.match(html, /Invoice Payment Reminder/);
    assert.match(html, /Refresh Balances/);
    assert.match(html, /Invoice <!-- -->MIDWAY-56|Invoice MIDWAY-56/);
    assert.match(html, /Club Savage<!-- --> Owes <!-- -->Midway Union|Club Savage Owes Midway Union/);
    assert.match(html, /2,200\.60 Chips/);
    assert.match(html, /Mon Nov 23 To Sun Nov 29, 2026/);
    assert.match(html, /Tue Dec 1, 7:25 PM CST/);
    assert.match(html, /2,200\.70 Chips/);
    assert.ok(html.includes(`href="/hub/messenger?clubId=${CLUB}&amp;folder=invoices"`));
    assert.ok(html.includes(`href="/hub/messenger?conversation=${CONV}"`));
    assert.doesNotMatch(html, /[–—]/);
    const flag = renderToStaticMarkup(React.createElement(Card, { meta: meta({ stage: 'flag' }), theme }));
    assert.match(flag, /Unpaid Invoices Flagged/);
    assert.match(flag, /Checking/);
});

test('MessageBubble routes platform reminder messages to the card', () => {
    const bubble = read('../src/components/messenger/MessageBubble.js');
    assert.match(bubble, /invoiceReminderMessageMeta\(message\)/);
    assert.match(bubble, /<InvoiceReminderCard meta=\{reminderMeta\}/);
});

test('reminder notifications honour the financial push toggle and open Messenger', () => {
    assert.equal(eventToTypeKey('invoice_reminder'), 'cashier');
    assert.equal(resolveNotificationRoute({ type: 'invoice_reminder', action_url: `/hub/messenger?conversation=${CONV}` }), `/hub/messenger?conversation=${CONV}`);
    assert.equal(resolveNotificationRoute({ type: 'invoice_reminder', data: { club_id: CLUB } }), `/hub/messenger?clubId=${CLUB}&folder=invoices`);
    assert.equal(resolveNotificationRoute({ type: 'invoice_reminder', data: { conversation_id: CONV } }), `/hub/messenger?conversation=${CONV}`);
    assert.equal(resolveNotificationRoute({ type: 'invoice_reminder' }), '/hub/messenger');
});

test('the migration reuses the invoice reader, schedules 10 AM Chicago outside maintenance and grants service role only', () => {
    const tables = read('../supabase/migrations/20261203010000_unpaid_invoice_reminders_tables.sql');
    const functions = read('../supabase/migrations/20261203010100_unpaid_invoice_reminders.sql');
    const sql = tables + functions;
    // The live-table DDL guard scans the whole message on table DDL, so the
    // table file must name no live table and the function file must hold no table DDL.
    const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, ' ');
    assert.doesNotMatch(code(tables), /(^|[^a-z0-9_$."])(public\.)?(clubs|club_members|profiles|unions|wallets|tables)([^a-z0-9_$]|$)/i);
    assert.doesNotMatch(code(functions), /^\s*(CREATE|ALTER|DROP)\s+(TABLE|INDEX|TRIGGER|POLICY)\b/im);
    assert.match(sql, /public\.fn_messenger_invoice_row\(v_sender,c\.id\)/);
    assert.match(sql, /NOT IN\('unpaid','partial','overdue'\)/);
    assert.match(sql, /cron\.schedule\('invoice-unpaid-reminders-daily','0 15,16 \* \* \*'/);
    assert.match(sql, /extract\(hour FROM coalesce\(p_at,now\(\)\) AT TIME ZONE 'America\/Chicago'\)<>10/);
    assert.match(sql, /IF v_hour IN\(4,5\) THEN/);
    assert.match(sql, /PRIMARY KEY\(invoice_id,stage\)/);
    assert.match(sql, /UNIQUE\(run_id,stage,recipient_id\)/);
    assert.match(sql, /'invoice_reminder'/);
    assert.doesNotMatch(sql, /accounting_received_payments\s*\(|INSERT INTO public\.accounting_received_payments|fn_accounting_mark_invoices_paid|fn_accounting_record_received/);
    assert.doesNotMatch(sql, /'accounting_invoice'/, 'reminders must not use the accounting receipt push type');
    assert.doesNotMatch(sql, /[–—]/);
    assert.match(sql, /REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated/);
});

test('the PostgreSQL fixture runs in CI with the other Messenger accounting fixtures', () => {
    const runner = read('../scripts/ci/test-messenger-accounting-postgres.mjs');
    assert.match(runner, /__tests__\/sql\/invoice-reminders\.sql/);
    const fixture = read('./sql/invoice-reminders.sql');
    assert.match(fixture, /\\ir \.\.\/\.\.\/supabase\/migrations\/20261203010000_unpaid_invoice_reminders_tables\.sql/);
    assert.match(fixture, /\\ir \.\.\/\.\.\/supabase\/migrations\/20261203010100_unpaid_invoice_reminders\.sql/);
    for (const proof of ['Maintenance window not respected', 'Not consolidated', 'Backlog not seeded', 'Closed invoice reminded', 'Re-run sent again', 'Reminders moved money or wrote receipts'])
        assert.ok(fixture.includes(proof), proof);
});

test('paid reminders never revive the sent balance and incomplete totals stay unknown', () => {
    const Card = compileCard();
    const items = [item({ remaining: 9438.15 }), item({ invoice_id: CLUB, remaining: 43717.80 })];
    const render = rows => renderToStaticMarkup(React.createElement(Card, { meta: meta({ items }), theme, rows }));
    const paid = { status: 'paid', remaining: 0 };
    const rows = new Map([[item().invoice_id, paid]]);
    for (const html of [render(null), render(rows)]) {
        assert.doesNotMatch(html, /9,438|43,717| Owes |Invoices Settled/);
        assert.match(html, /Checking|Unavailable/);
    }
    rows.set(CLUB, { status: 'partial', remaining: 3.21 });
    assert.match(render(rows), /Total Remaining.*3.21 Chips/);
    rows.set(CLUB, paid);
    assert.match(render(rows), /Invoices Settled.*Paid.*Total Remaining.*0.00 Chips/);
    assert.doesNotMatch(render(rows), /9,438|43,717| Owes /);
});
