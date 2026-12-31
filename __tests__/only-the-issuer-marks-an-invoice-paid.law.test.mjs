// Owner, 2026-12-31: an invoice is marked paid only by the account that issued
// it. The union issues every weekly square-up; the club issues every bill to a
// super agent, agent or sub agent. The database decides (run for real in
// __tests__/sql/issuer-marks-paid.sql); this pins the newest definitions and
// the words and numbers every screen shows.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as invoice from '../src/lib/invoiceDisplay.mjs';
import * as statement from '../src/lib/statementDisplay.mjs';

const dir = new URL('../supabase/migrations/', import.meta.url);
const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
const newest = name => {
    const start = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION public\\.${name}\\s*\\(`, 'i');
    for (const file of [...files].reverse()) {
        const sql = fs.readFileSync(new URL(file, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        const at = sql.search(start);
        if (at >= 0) return sql.slice(at).split(/\n(?:END;?\s*)?\$(?:function)?\$;?/)[0];
    }
    throw new Error(`${name} not found`);
};

test('every door that marks an invoice paid asks who issued it', () => {
    for (const door of ['fn_accounting_record_received_payment', 'ca_union_set_statement_paid', 'ca_union_statement_payment_actions']) {
        const body = newest(door);
        assert.match(body, /fn_accounting_issuer_authority/, door);
        assert.doesNotMatch(body, /fn_accounting_receiving_authority/, door);
    }
    const card = newest('fn_messenger_invoice_row');
    assert.match(card, /v_issuer:=public\.fn_accounting_issuer_authority\(p_user,inv\.id\)/);
    assert.match(card, /'can_mark_paid',v_open AND v_issuer,/);
    assert.match(card, /v_correct:=v_issuer AND /);
    for (const door of ['fn_accounting_correct_received_payment', 'fn_accounting_answer_payment_report']) assert.match(newest(door), /fn_accounting_issuer_authority/, door);
    assert.match(newest('fn_accounting_report_payment'), /fn_accounting_payer_authority/);
    assert.doesNotMatch(newest('fn_accounting_issuer_authority'), /direction|parent_agent_id/);
});

const row = { kind: 'union', status: 'unpaid', payer_name: 'Midway Union', payee_name: 'KINGS CLUB', issuer_name: 'Midway Union', remaining: 1854.38, owed: 1854.38, can_mark_paid: true,
    calculation: { issued_amount: 1854.38,
        weekly_collection: { version: 1, basis: 'player_result_plus_rakeback', player_win_loss: -5643.22, rakeback_credit: 2394.06, union_promo_credit: 5103.54, promo_cash: 3576.11, promo_event: 1434.09, promo_fees: 93.34, net_before_advances: -1854.38, prior_advance_to_union: 0, net_after_advances: -1854.38 },
        weekly_player_results: { version: 1, sign_convention: 'positive_club_owes_union', cash_net_loss: 4714.67, tournament_net_loss: 928.55, total_net_loss: 5643.22, eco_charge: 803.73 },
        weekly_rake: { rake_generated: 2660.08, union_fee_kept: 266.02 },
        eco_components: [{ activity: 'cash', rate: 0.1, base: 6671.52, amount: -667.15 }, { activity: 'tournament', rate: 0.1, base: 1365.76, amount: -136.58 }] } };

test('the issuer confirms what it paid or received, and everyone else waits for the issuer', () => {
    assert.equal(invoice.invoiceConfirmLabel(row), 'Confirm 1,854.38 Chips Paid To KINGS CLUB');
    assert.equal(invoice.invoiceConfirmLabel({ ...row, payer_name: 'KINGS CLUB', payee_name: 'Midway Union' }), 'Confirm 1,854.38 Chips Received From KINGS CLUB');
    assert.equal(invoice.invoiceAwaitingLabel({ ...row, can_mark_paid: false }), 'Awaiting Midway Union To Mark This Paid');
});

test('a union invoice shows every number, and its parts add up', () => {
    const lines = invoice.weeklyInvoiceCalculation(row);
    const at = label => { const found = lines.find(l => l.label === label); assert.ok(found, label); return found.amount; };
    const cents = n => Math.round(n * 100);
    assert.equal(cents(at('Cash Game Players Lost') + at('Tournament Players Lost')), cents(at('Players Lost')));
    assert.equal(cents(at('Rake Generated') - at('Union Fee Kept')), cents(at('Club Rakeback Credit')));
    assert.equal(cents(at('Promo Lost In Cash Games') + at('Promo Lost In Tournaments') + at('Promo Used On Tournament Fees')), cents(at('Union Promo Credit')));
    assert.equal(cents(at('ECO On Cash Games (10% Of 6,671.52)') + at('ECO On Tournaments (10% Of 1,365.76)')), cents(at('ECO Charge To Club (Excluded From Amount Due)')));
    assert.equal(cents(at('Players Lost') - at('Club Rakeback Credit') - at('Union Promo Credit')), -cents(at('Invoice At Issue To Club')));
    assert.equal(new Set(lines.map(l => l.label)).size, lines.length);
});

test('an agent statement names everyone inside a sub agent branch', () => {
    const [branch] = statement.statementRows({ lines: [{ user_id: 's', name: 'Sub', kind: 'sub_agent', people: 2, rake: 100, rakeback: 10, win_loss: -50, cash_rake: 80, tournament_rake: 20, agent_rakeback: 5,
        members: [{ user_id: 's', name: 'Sub', level: 2, rake: 40, rakeback: 0 }, { user_id: 'l', name: 'Leaf', level: 3, rake: 60, rakeback: 10, win_loss: 12 }] }] });
    assert.equal(branch.numbers, 'Lost 50.00 · Cash Rake 80.00 · Tournament Rake 20.00 · Agent Rakeback 5.00');
    assert.deepEqual(branch.members.map(m => [m.name, m.rake, m.numbers, m.level]), [['Sub', '40.00', null, 0], ['Leaf', '60.00', 'Won 12.00', 1]]);
});

test('a release-test identity never decides money in a real club', () => {
    for (const gate of ['fn_accounting_issuer_authority', 'fn_accounting_payer_authority'])
        assert.match(newest(gate), /NOT smarter_private\.test_identity_in_real_club\(p_user,i\.club_id\)/, gate);
});

test('an undo is its own ledger entry: no receipt is edited or removed, and an undone payment can be made again', () => {
    const undo = newest('fn_accounting_correct_received_payment');
    assert.doesNotMatch(undo, /(?:UPDATE|DELETE FROM) public\.accounting_received_payments/);
    assert.match(undo, /INSERT INTO public\.accounting_received_payments/);
    assert.match(newest('fn_accounting_record_received_payment'), /AND x\.amount>0/);
    assert.match(newest('ca_union_set_statement_paid'), /x\.amount>0/);
});

test('a reported payment never changes a balance', () => {
    assert.doesNotMatch(newest('fn_accounting_report_payment'), /UPDATE public\.(?:settlement_invoices|credit_invoices)|INSERT INTO public\.accounting_received_payments/);
});

// 2026-12-31: production refused the combined file, because table DDL in a message that names
// members or clubs could queue every hand behind it. Tables and functions ship apart.
test('invoice migrations keep table changes away from live tables', async () => {
    const { liveNames } = await import('./home-game-migrations-pass-the-live-table-guard.law.test.mjs');
    for (const file of fs.readdirSync('supabase/migrations').filter((f) => /^202612311(93028|94028)_/.test(f))) {
        const r = liveNames(fs.readFileSync(`supabase/migrations/${file}`, 'utf8'));
        assert.ok(!(r.guarded && r.named.length), `${file}: ${r.named.join(', ')}`);
    }
});
