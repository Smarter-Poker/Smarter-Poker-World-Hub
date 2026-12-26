/**
 * LAW: PARTNER PROFIT COUNTS EACH PAYMENT ONCE, AND UNKNOWN INCOME IS UNKNOWN.
 *
 * What broke: when a partner takes a payment back, fn_offerwall_settle marks the
 * credit 'reversed' AND writes a reversal row with status 'reversed'. The old
 * scorecard read every 'reversed' row as a reversal, so one $5 payment taken back
 * showed as -$10 and as two reversals, and the Diamonds a player had been given and
 * kept showed nowhere. Held, capped and below-one-Diamond payments were not read at
 * all, though the partner paid for them. A payment with no dollar amount counted as
 * $0.00. And one request for 10,000 rows is cut at the database's own limit.
 *
 * The rows come from createMemoryLedger, which settles by the same rules as the SQL.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { buildMicroTaskPnlScorecard } from '../src/lib/offerwall/engine/pnlScorecard.mjs';
import { createMemoryLedger } from '../src/lib/offerwall/settle.mjs';
import { fakeReq, fakeRes, loadRoute, withEnv } from './helpers/admin-second-factor-harness.mjs';

const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
const knownUsers = new Set([USER]);

/** Settle events, then read the ledger back in the table's own column names. */
async function profit(events, extra = {}) {
  const ledger = createMemoryLedger();
  for (const [kind, id, payoutUsd, diamonds, more = {}] of events) {
    if (more.spend) ledger.balances.set(USER, Math.max(0, ledger.balances.get(USER) - more.spend));
    await ledger.settle({ provider: 'offery', kind, transactionId: id, payoutUsd, diamonds, userId: USER, day: '2026-12-26', knownUsers, ...more });
  }
  const ledgerRows = [...ledger.rows.values()].map((row) => ({
    provider: row.provider, transaction_id: row.transactionId, reference_id: row.referenceId || row.transactionId, kind: row.kind, status: row.status,
    payout_usd: String(row.payoutUsd), diamonds: row.diamonds, unrecovered_diamonds: row.unrecovered || 0,
    awarded_consolation: row.kind === 'screenout' ? String(row.consolation) : null,
  }));
  const pnl = buildMicroTaskPnlScorecard({ ledgerRows, ...extra });
  return { pnl, offery: pnl.byProvider.find((row) => row.provider === 'offery') };
}
const pick = (row, ...names) => names.map((name) => row[name]);

test('a payment is what came in, less 100 Diamonds a dollar', async () => {
  const { pnl, offery } = await profit([['credit', 'a', 12.5, 1250], ['credit', 'b', 1, 80]]);
  assert.deepEqual(pick(offery, 'payments', 'paidUsd', 'netUsd', 'diamondsGiven', 'profitUsd'), [2, 13.5, 13.5, 1330, 0.2]);
  assert.deepEqual(pick(pnl.totals, 'paidUsd', 'profitUsd'), [13.5, 0.2]);
  assert.deepEqual(pick(pnl.byProvider.find((row) => row.provider === 'ogads'), 'payments', 'profitUsd'), [0, 0]);
});

test('one payment taken back is one reversal, and leaves nothing in or out', async () => {
  const { offery } = await profit([['credit', 'a', 5, 500], ['reversal', 'r', -5, -500, { referenceId: 'a' }]]);
  assert.deepEqual(pick(offery, 'reversals', 'paidUsd', 'takenBackUsd', 'netUsd', 'diamondsGiven', 'diamondsTakenBack', 'profitUsd'), [1, 5, 5, 0, 500, 500, 0]);
});

test('Diamonds spent before the payment was taken back are our loss', async () => {
  const { offery } = await profit([['credit', 'a', 5, 500], ['reversal', 'r', -5, -500, { referenceId: 'a', spend: 300 }]]);
  assert.deepEqual(pick(offery, 'diamondsGiven', 'diamondsTakenBack', 'diamondsNotRecovered', 'netUsd', 'profitUsd'), [500, 200, 300, 0, -3]);
});

test('a held reward is paid for and still owed, and one taken back while held cost nothing', async () => {
  const held = (await profit([['credit', 'a', 100, 9000]])).offery;
  assert.deepEqual(pick(held, 'heldPayments', 'paidUsd', 'diamondsGiven', 'diamondsHeld', 'profitUsd'), [1, 100, 0, 9000, 10]);
  const gone = (await profit([['credit', 'a', 100, 9000], ['reversal', 'r', -100, -9000, { referenceId: 'a' }]])).offery;
  assert.deepEqual(pick(gone, 'heldPayments', 'netUsd', 'diamondsGiven', 'diamondsHeld', 'reversals', 'profitUsd'), [0, 0, 0, 0, 1, 0]);
});

test('money for a payment that gave the player nothing is counted, and so is losing it', async () => {
  assert.deepEqual(pick((await profit([['credit', 'a', 0.5, 0]])).offery, 'paidUsd', 'diamondsGiven', 'profitUsd'), [0.5, 0, 0.5]);
  const twice = await profit([['credit', 'a', 0.5, 0], ['reversal', 'r', -0.5, 0, { referenceId: 'a' }], ['reversal', 'r2', -0.5, 0, { referenceId: 'a' }]]);
  assert.deepEqual(pick(twice.offery, 'takenBackUsd', 'profitUsd'), [0.5, 0]);
});

test('a screen-out separates what the partner paid for from what we gave', async () => {
  const { offery } = await profit([['screenout', 's', 0, 0, { listedDiamonds: 180 }], ['screenout', 't', 0.05, 5, { listedDiamonds: 100 }]]);
  assert.deepEqual(pick(offery, 'screenouts', 'diamondsGiven', 'consolationDiamonds', 'paidUsd', 'unknownPayments', 'profitUsd'), [2, 145, 140, 0.05, 0, -1.4]);
});

test('a payment without a dollar amount makes the profit unknown, never zero', async () => {
  const { pnl, offery } = await profit([['credit', 'a', 1, 100], ['credit', 'b', 0, 200]]);
  assert.deepEqual(pick(offery, 'unknownPayments', 'paidUsd', 'profitUsd'), [1, 1, null]);
  assert.equal(pnl.totals.profitUsd, null);
});

test('our own survey has a cost and no partner, and an unread one is absent', async () => {
  const rows = [{ completed_at: 'x', rewarded_at: 'x', status: 'rewarded' }, { completed_at: 'x', status: 'failed' }];
  const { pnl } = await profit([], { surveyRows: rows, referralChipRows: [{ chips: 10 }, { chips: '10' }] });
  assert.deepEqual(pnl.survey, { completedCount: 2, rewardedCount: 1, diamondsPaid: 1000, costUsd: 10, referralAwardsCount: 2, referralChipsPaid: 20 });
  assert.equal(pnl.totals.diamondsGiven, 0);
  assert.equal((await profit([])).pnl.survey, null);
});

test('the player share shown is the one that pays', async () => {
  const { offery } = await profit([], { env: { OFFERWALL_USER_SHARE: '0.8', OFFERWALL_OFFERY_USER_SHARE: '0.5' } });
  assert.equal(offery.playerShare, 0.5);
});

test('every row is read, however many one answer holds', async () => {
  const ledger = Array.from({ length: 2500 }, (_, i) => ({ provider: 'offery', transaction_id: `t${i}`, reference_id: `t${i}`, kind: 'credit', status: 'credited', payout_usd: 1, diamonds: 100 }));
  const from = (table) => {
    let result = { data: [], error: null };
    const step = new Proxy(() => step, {
      get: (_, key) => {
        if (key === 'then') return (ok, no) => Promise.resolve(result).then(ok, no);
        // The database cuts every answer at 1,000 rows, whatever is asked for.
        if (key === 'range') return (a, b) => { result = { data: table === 'offerwall_ledger' ? ledger.slice(a, Math.min(b + 1, a + 1000)) : [], error: null }; return step; };
        return () => step;
      },
    });
    return step;
  };
  const route = await loadRoute('pages/api/admin/micro-task-health.js', {
    doubles: {
      '../../../src/lib/adminSecondFactor.js': { withAdminSecondFactor: (fn) => fn },
      '../../../src/lib/apiRateLimit': { applyRateLimit: () => true, LIMITS: { read: {} } },
      '../../../src/lib/supabaseServerClient': { createClient: () => ({ from }) },
      '../../../src/lib/offerwall/engine/registry.mjs': { MICRO_TASK_PROVIDERS: [], providerEnabled: () => false },
    },
    real: ['../../../src/lib/offerwall/engine/pnlScorecard.mjs', '../../../src/lib/offerwall/engine/sync.mjs', '../../../src/lib/offerwall/feedIntelligence.mjs'],
  });
  const res = fakeRes();
  await withEnv({ SUPABASE_SERVICE_ROLE_KEY: 'test-service-role-key', NEXT_PUBLIC_SUPABASE_URL: 'https://db.test' }, () => route.default(fakeReq(), res));
  assert.deepEqual([res.body.pnl.totals.payments, res.body.pnl.totals.paidUsd], [2500, 2500]);
});
