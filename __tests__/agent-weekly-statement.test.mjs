// The weekly agent statement reads at a glance on a phone: who, which club,
// which week, each player's rake and rakeback, the totals, and one bottom line
// that matches the Monday invoice. Display only; nothing is recomputed.
import { withInvoiceParts } from './helpers/invoiceParts.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import * as display from '../src/lib/statementDisplay.mjs';
import * as invoiceDisplay from '../src/lib/invoiceDisplay.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const theme = { card: '#242526', text: '#e4e6eb', textSec: '#b0b3b8', border: '#3e4042', blue: '#0084ff' };
const CLUB = '11111111-1111-4111-8111-111111111111';
const AGENT = '22222222-2222-4222-8222-222222222222';
const statement = (extra = {}) => ({
    success: true, available: true, version: 1,
    agent: { user_id: AGENT, name: 'BlackB' }, club: { id: CLUB, name: 'KINGS CLUB' },
    week: { period_start: '2026-11-23T08:00:00+00:00', period_end: '2026-11-30T08:00:00+00:00', timezone: 'America/Chicago' },
    lines: [
        { user_id: AGENT, name: 'BlackB', kind: 'self', people: 1, rake: 30, rakeback: 0, hands: 10, tournaments: 0 },
        { user_id: 'p1', name: 'Pat', kind: 'player', people: 1, rake: 200, rakeback: 12, hands: 80, tournaments: 2 },
        { user_id: 's1', name: 'Sub', kind: 'sub_agent', people: 2, rake: 100, rakeback: 10, hands: 35, tournaments: 1 },
    ],
    totals: { total_rake: 330, rakeback_earned: 0, passed_to_sub_agents: 0, players_rakeback_paid: 12, net_kept: -12, rate: 0.4 },
    bottom_line: { direction: 'agent_owes_club', amount: 1000, counterparty: 'KINGS CLUB', document: 'invoice', number: 'CA-2026-00033354',
        numbers: ['CA-2026-00033354'], status: 'unpaid', paid: 0, remaining: 1000 },
    ...extra,
});

function compile(path, resolve) {
    const code = ts.transpileModule(fs.readFileSync(new URL(path, import.meta.url), 'utf8'), {
        fileName: 'fixture.jsx', compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
    }).outputText;
    const module = { exports: {} };
    new Function('require', 'module', 'exports', code)(withInvoiceParts(resolve), module, module.exports);
    return module.exports;
}
const card = () => compile('../src/components/messenger/AgentStatementCard.js', name => name === 'react' ? React
    : name === '../../lib/statementDisplay.mjs' ? display : name === '../../lib/invoiceDisplay.mjs' ? invoiceDisplay
    : name === '../../lib/authUtils' ? { authedFetch: async () => { throw new Error('no network in tests'); }, getAccessToken: () => 'token' } : require(name));

test('the bottom line says who owes whom in plain words', () => {
    assert.equal(display.statementHeadline(statement()), 'You Owe KINGS CLUB 1,000.00');
    assert.equal(display.statementHeadline(statement({ bottom_line: { direction: 'club_owes_agent', amount: 3072.98, counterparty: 'KINGS CLUB', document: 'receipt', number: 'CA-2026-00033370', numbers: ['CA-2026-00033370'], status: 'paid' } })),
        'KINGS CLUB Paid You 3,072.98');
    assert.equal(display.statementHeadline(statement({ bottom_line: { direction: 'upline_owes_agent', amount: 5, counterparty: 'BigDog', document: 'receipt', number: 'R1', status: 'paid' } })), 'BigDog Paid You 5.00');
    assert.equal(display.statementHeadline(statement({ bottom_line: { direction: 'none', amount: 0, counterparty: 'KINGS CLUB' } })), 'Nothing Owed This Week');
    const invoice = statement().bottom_line;
    assert.equal(display.statementHeadline({ bottom_line: { ...invoice, remaining: 2.25 } }), 'You Owe KINGS CLUB 2.25');
    assert.equal(display.statementHeadline({ bottom_line: { ...invoice, remaining: 0, status: 'paid' } }), 'Nothing Owed This Week');
    assert.equal(display.statementHeadline({}), 'Statement Unavailable');
    assert.equal(display.statementDocumentLine(statement()), 'Invoice CA-2026-00033354 · Unpaid');
    assert.equal(display.statementDocumentLine(statement({ bottom_line: { direction: 'agent_owes_club', amount: 1000, counterparty: 'KINGS CLUB', document: 'invoice', number: 'CA-1', status: 'overdue' } })), 'Invoice CA-1 · Overdue');
    assert.equal(display.statementDocumentLine(statement({ bottom_line: { direction: 'club_owes_agent', amount: 9, counterparty: 'KINGS CLUB', document: 'receipt', number: 'CA-7', numbers: ['CA-7', 'CA-8'], status: 'paid' } })),
        'Receipts CA-7, CA-8 · Paid To Your Wallet');
    assert.equal(display.statementStatusDisplay(statement({ bottom_line: { ...statement().bottom_line, status: 'paid' } })).label, 'Paid');
    assert.equal(display.statementTone(statement()), 'warning');
});

test('week, close time and rows read in Chicago time and Title Case', () => {
    assert.equal(display.statementWeekLabel(statement()), 'Mon Nov 23 To Sun Nov 29, 2026');
    assert.equal(display.statementClosedLabel(statement()), 'Closed Mon Nov 30, 2:00 AM CST');
    const rows = display.statementRows(statement());
    assert.deepEqual(rows.map(r => r.name), ['BlackB (Your Play)', 'Pat', 'Sub']);
    assert.equal(rows[1].detail, '80 Hands · 2 Tournaments');
    assert.equal(rows[2].detail, 'Sub Agent · 2 Players · 35 Hands · 1 Tournament');
    assert.deepEqual(rows[1].rake + '|' + rows[1].rakeback, '200.00|12.00');
    const totals = display.statementTotals(statement());
    assert.deepEqual(totals.map(t => t.label), ['Total Rake', 'Your Rakeback Earned', 'Players Rakeback Paid', 'Net You Keep']);
    assert.equal(totals.at(-1).value, '-12.00');
    assert.equal(display.statementRateLabel(statement()), 'Rakeback Rate 40%');
});

test('requests and week navigation are validated', () => {
    assert.equal(display.validStatementRequest({ clubId: CLUB, agentId: AGENT, weekStart: '2026-11-23T08:00:00Z' }), true);
    assert.equal(display.validStatementRequest({ clubId: 'x', agentId: AGENT, weekStart: '2026-11-23T08:00:00Z' }), false);
    assert.equal(display.validStatementRequest({ clubId: CLUB, agentId: AGENT, weekStart: 'soon' }), false);
    assert.equal(display.validStatementRequest({ clubId: CLUB, agentId: AGENT, weekStart: '2019-01-01T00:00:00Z' }), false);
    assert.equal(display.shiftStatementWeek('2026-11-23T08:00:00Z', -1), '2026-11-16T20:00:00.000Z');
    assert.equal(display.shiftStatementWeek('2026-11-23T08:00:00Z', 1), '2026-11-30T20:00:00.000Z');
    assert.equal(display.canShowLaterWeek(statement(), Date.parse('2026-12-03T00:00:00Z')), false);
    assert.equal(display.canShowLaterWeek(statement(), Date.parse('2026-12-08T00:00:00Z')), true);
    assert.equal(display.isAgentStatementMeta({ kind: 'agent_weekly_statement', club_id: CLUB, agent_user_id: AGENT, period_start: '2026-11-23T08:00:00Z' }), true);
    assert.equal(display.isAgentStatementMeta({ kind: 'agent_weekly_statement', club_id: CLUB }), false);
});

test('the card shows header, players table, totals and the invoice bottom line', () => {
    const { AgentStatementView } = card();
    const html = renderToStaticMarkup(React.createElement(AgentStatementView, { statement: statement(), theme, onEarlier: () => {}, onLater: () => {} }));
    for (const part of ['WEEKLY STATEMENT', 'Agent', 'BlackB', 'Club', 'KINGS CLUB', 'Week', 'Mon Nov 23 To Sun Nov 29, 2026', 'Closed Mon Nov 30, 2:00 AM CST',
        'Player', 'Rake', 'Rakeback', 'Pat', '200.00', '12.00', 'Sub Agent · 2 Players', 'Total Rake', '330.00', 'Players Rakeback Paid', 'Net You Keep',
        'You Owe KINGS CLUB 1,000.00', 'Invoice CA-2026-00033354 · Unpaid', 'Earlier Week', 'Later Week']) assert.ok(html.includes(part), part);
    assert.doesNotMatch(html, /undefined|NaN|null|—|Pacific/);
    // Mobile first: nothing wider than the 375px screen.
    assert.match(html, /width:min\(420px, 82vw\)/);
    assert.match(html, /max-width:100%/);
});

test('a week without a stored statement says so and invents nothing', () => {
    const { AgentStatementView } = card();
    const html = renderToStaticMarkup(React.createElement(AgentStatementView, { theme, statement: { success: true, available: false, status: 'not_ready',
        agent: { name: 'BlackB' }, club: { name: 'KINGS CLUB' }, week: { period_start: '2026-11-30T08:00:00Z', period_end: '2026-12-07T08:00:00Z' } } }));
    assert.ok(html.includes('The Weekly Close Has Not Finished For This Week Yet.'));
    assert.doesNotMatch(html, /You Owe|Owes You|Total Rake|—/);
});

test('the messenger renders the statement card and the API is read-only and authorized server-side', () => {
    const bubble = fs.readFileSync(new URL('../src/components/messenger/MessageBubble.js', import.meta.url), 'utf8');
    assert.match(bubble, /import AgentStatementCard from '\.\/AgentStatementCard'/);
    assert.match(bubble, /meta\?\.kind === 'agent_weekly_statement'[\s\S]{0,80}<AgentStatementCard meta=\{meta\}/);
    assert.match(bubble, /\['weekly_agent_transaction_summary', 'agent_weekly_statement'\]\.includes/);
    const api = fs.readFileSync(new URL('../pages/api/messenger/agent-statement.js', import.meta.url), 'utf8');
    assert.match(api, /rpc\('fn_agent_weekly_statement', \{\s*p_user: user\.id/);
    assert.doesNotMatch(api, /\.(insert|update|delete|upsert)\(/);
    assert.match(fs.readFileSync(new URL('../src/lib/push/push-prefs.js', import.meta.url), 'utf8'), /agent_weekly_statement: 'cashier'/);
    const migration = fs.readFileSync(new URL('../supabase/migrations/20261203005629_agent_weekly_statement_card_and_monday_delivery.sql', import.meta.url), 'utf8');
    assert.match(migration, /cron\.schedule\('agent-weekly-statements','15 11-18 \* \* 1'/);
    assert.doesNotMatch(migration, /accounting_received_payments\s*\(|INSERT INTO public\.(credit_invoices|settlement_invoices)/);
    for (const file of ['../src/components/messenger/AgentStatementCard.js', '../src/lib/statementDisplay.mjs', '../pages/api/messenger/agent-statement.js'])
        assert.doesNotMatch(fs.readFileSync(new URL(file, import.meta.url), 'utf8'), /—/, file);
});
