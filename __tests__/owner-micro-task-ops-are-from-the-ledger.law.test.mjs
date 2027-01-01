/**
 * LAW: owner Micro Task operations read the live ledger, never a made-up count,
 * and payment rules stay $1 = 100 Diamonds, 5,000 Diamond 7-day hold, and
 * 500 consolation Diamonds a day.
 *
 * Why the gap existed: /admin/micro-task-health showed lifetime partner profit
 * and catalog sync health. It never compared postbacks with that partner's own
 * rate, never matched a month against a partner statement, and never broke
 * revenue down by offer. A silent partner or an unpaid start could sit until
 * someone opened the page and added the rows by hand.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { DIAMONDS_PER_USD, DEFAULT_SCREENOUT_CONSOLATION_CAP } from '../src/lib/offerwall/money.mjs';
import { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS } from '../src/lib/offerwall/holdPolicy.mjs';
import { sumLedgerRows } from '../src/lib/offerwall/ledgerTotals.mjs';
import { buildPostbackHealth } from '../src/lib/offerwall/postbackHealth.mjs';
import { buildMonthlyReconciliation, parseStatementInput } from '../src/lib/offerwall/monthlyReconciliation.mjs';
import { buildOwnerRevenueDashboard } from '../src/lib/offerwall/ownerRevenueDashboard.mjs';
import { recordPostbackHealthAlerts } from '../src/lib/offerwall/postbackHealthAlerts.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const NOW = Date.parse('2026-12-27T18:00:00.000Z');
const USER = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';

test('payment rules are unchanged', () => {
  assert.equal(DIAMONDS_PER_USD, 100);
  assert.equal(HOLD_THRESHOLD_DIAMONDS, 5000);
  assert.equal(HOLD_DAYS, 7);
  assert.equal(DEFAULT_SCREENOUT_CONSOLATION_CAP, 500);
});

test('a taken-back payment is counted once', () => {
  const sums = sumLedgerRows([
    { provider: 'offery', transaction_id: 'a', reference_id: 'a', kind: 'credit', status: 'reversed', payout_usd: 5, diamonds: 500 },
    { provider: 'offery', transaction_id: 'r', reference_id: 'a', kind: 'reversal', status: 'reversed', payout_usd: 5, diamonds: -500, unrecovered_diamonds: 0 },
  ]);
  assert.equal(sums.reversals, 1);
  assert.equal(sums.paidUsd, 5);
  assert.equal(sums.takenBackUsd, 5);
  assert.equal(sums.netUsd, 0);
});

test('silence needs a baseline, and a start is never a payment', () => {
  const ledgerRows = [];
  for (let day = 2; day <= 11; day += 1) {
    for (let n = 0; n < 4; n += 1) {
      ledgerRows.push({
        provider: 'offerwallgg',
        transaction_id: `d${day}-${n}`,
        kind: 'credit',
        created_at: new Date(NOW - day * 24 * 3_600_000 - n * 1000).toISOString(),
      });
    }
  }
  const silent = buildPostbackHealth({
    ledgerRows,
    inboxRows: [],
    activityRows: [{
      user_id: USER, provider: 'offerwallgg', offer_id: '206', event: 'start',
      created_at: new Date(NOW - 8 * 24 * 3_600_000).toISOString(),
    }],
    providers: [{ id: 'offerwallgg' }, { id: 'admantum' }],
    now: NOW,
  });
  const gg = silent.byProvider.find((row) => row.provider === 'offerwallgg');
  const ad = silent.byProvider.find((row) => row.provider === 'admantum');
  assert.equal(gg.status, 'silent');
  assert.equal(gg.overdueStarts, 1);
  assert.equal(ad.status, 'no_baseline');
});

test('a partner with no history is not called silent', () => {
  const health = buildPostbackHealth({
    ledgerRows: [], inboxRows: [], activityRows: [],
    providers: [{ id: 'offery' }], now: NOW,
  });
  assert.equal(health.byProvider[0].status, 'no_baseline');
  assert.deepEqual(health.silent, []);
});

test('monthly reconciliation flags a statement that does not match the ledger', () => {
  const report = buildMonthlyReconciliation({
    month: '2026-12',
    ledgerRows: [{
      provider: 'offerwallgg', transaction_id: 't1', reference_id: 't1', kind: 'credit',
      status: 'credited', payout_usd: 1.05, diamonds: 105, created_at: '2026-12-15T18:00:00.000Z',
    }],
    statements: [{
      provider: 'offerwallgg', month: '2026-12-01', reported_revenue_usd: 9.99,
    }],
  });
  const row = report.byProvider.find((item) => item.provider === 'offerwallgg');
  assert.equal(row.revenueUsd, 1.05);
  assert.equal(row.flagged, true);
  assert.equal(row.revenueDiscrepancy.theirs, 9.99);
});

test('a statement entry never names a ledger rewrite', () => {
  const parsed = parseStatementInput({
    provider: 'OfferwallGG', month: '2026-12', reportedRevenueUsd: '1.05',
  });
  assert.equal(parsed.provider, 'offerwallgg');
  assert.equal(parsed.month, '2026-12-01');
  assert.equal(parsed.reported_revenue_usd, 1.05);
  const src = read('pages/api/admin/micro-task-reconciliation.js');
  assert.match(src, /offerwall_partner_statements/);
  assert.doesNotMatch(src, /offerwall_ledger'\)\s*\.(insert|update|upsert|delete)/);
});

test('the dashboard joins the ledger to the offer and uses real active players', () => {
  const dash = buildOwnerRevenueDashboard({
    ledgerRows: [{
      provider: 'offerwallgg', transaction_id: 'tx1', reference_id: 'tx1', kind: 'credit',
      status: 'credited', payout_usd: 2, diamonds: 200, user_id: USER, created_at: '2026-12-20T12:00:00.000Z',
      raw_payload: { query: { offerId: '206' } },
    }],
    activityRows: [
      { user_id: USER, provider: 'offerwallgg', offer_id: '206', event: 'start', transaction_id: null, created_at: '2026-12-19T12:00:00.000Z' },
      { user_id: USER, provider: 'offerwallgg', offer_id: '206', event: 'credit', transaction_id: 'tx1', title: 'OneShot Pool', created_at: '2026-12-20T12:00:00.000Z' },
    ],
    offers: [{ provider: 'offerwallgg', offer_id: '206', title: 'OneShot Pool' }],
  });
  const offer = dash.byOffer.find((row) => row.offerId === '206');
  assert.equal(offer.title, 'OneShot Pool');
  assert.equal(offer.netUsd, 2);
  assert.equal(offer.diamondsPaidOut, 200);
  assert.equal(offer.activePlayers, 1);
  assert.equal(offer.profitPerActivePlayerUsd, 0);
});

test('health alerts fire and resolve through the operational inbox', async () => {
  const recorded = [];
  const health = {
    byProvider: [{
      provider: 'offerwallgg', name: 'Offerwall.GG', status: 'silent',
      last24hCount: 0, baselineMedianDaily: 4, overdueStarts: 0, overdueClaims: 0, unsettledInbox: 0,
    }],
  };
  await recordPostbackHealthAlerts(health, {
    record: async (rows) => { recorded.push(...rows); return rows.map((_, i) => i + 1); },
    openIds: async () => [],
  });
  assert.equal(recorded[0].alertname, 'OfferwallPostbacksSilent');
  assert.equal(recorded[0].payload.problem_key, 'OfferwallPostbacksSilent:offerwallgg');
  assert.equal(recorded[0].source, 'worldhub.offerwall-postback-health');
});

/* Alert 467016, 2027-01-01: one Offery start, seven days old, was reported as an overdue credit. */
test('an unpaid claim is an overdue credit, and a start alone is not', async () => {
  const ago = (days) => new Date(NOW - days * 24 * 3_600_000).toISOString();
  const alertsFor = async (activityRows, open = []) => {
    const recorded = [];
    const health = buildPostbackHealth({ activityRows, providers: [{ id: 'offery' }], now: NOW });
    await recordPostbackHealthAlerts(health, {
      record: async (rows) => { recorded.push(...rows); return rows.map((_, i) => i + 1); },
      openIds: async ({ alertname }) => (alertname === 'OfferwallCreditOverdue' ? open : []),
    });
    return { row: health.byProvider[0], recorded };
  };
  const start = { user_id: USER, provider: 'offery', offer_id: '45119', event: 'start', created_at: ago(8) };
  const claim = { ...start, event: 'missing_claim', created_at: ago(3) };

  const started = await alertsFor([start], [467016]);
  assert.equal(started.row.overdueStarts, 1, 'the admin page still counts the start');
  assert.deepEqual(started.recorded.map((row) => [row.alertname, row.status]), [
    ['OfferwallCreditOverdue', 'resolved'],
  ]);
  assert.deepEqual(started.recorded[0].payload.resolves_event_ids, [467016]);

  const claimed = await alertsFor([start, claim], [467016]);
  assert.deepEqual(claimed.recorded.map((row) => [row.alertname, row.status]), [
    ['OfferwallCreditOverdue', 'firing'],
  ]);
  assert.equal(claimed.recorded[0].payload.overdueClaims, 1);
  assert.equal(claimed.recorded[0].payload.overdueStarts, 1);

  const paid = await alertsFor([start, claim, { ...start, event: 'credit', created_at: ago(1) }]);
  assert.deepEqual(paid.recorded, []);
});

test('owner surfaces stay behind admin auth and read real tables', () => {
  for (const file of [
    'pages/api/admin/micro-task-postback-health.js',
    'pages/api/admin/micro-task-reconciliation.js',
    'pages/api/admin/micro-task-revenue.js',
  ]) {
    const src = read(file);
    assert.match(src, /withAdminSecondFactor/);
    assert.match(src, /applyRateLimit/);
  }
  assert.match(read('pages/api/admin/micro-task-postback-health.js'), /runPostbackHealthCheck/);
  assert.match(read('pages/api/cron/micro-task-sync.js'), /runPostbackHealthCheck/);
  assert.match(read('pages/admin/micro-task-health.js'), /\/admin\/micro-task-revenue/);
  assert.match(read('src/lib/offerwall/runPostbackHealthCheck.mjs'), /offerwall_ledger/);
  assert.match(read('src/lib/offerwall/runPostbackHealthCheck.mjs'), /offerwall_postback_inbox/);
  assert.match(read('src/lib/offerwall/runPostbackHealthCheck.mjs'), /offerwall_user_activity/);
  for (const file of [
    'src/lib/offerwall/postbackHealth.mjs',
    'src/lib/offerwall/monthlyReconciliation.mjs',
    'src/lib/offerwall/ownerRevenueDashboard.mjs',
    'pages/admin/micro-task-revenue.js',
  ]) {
    assert.doesNotMatch(read(file), /fake|placeholder revenue|hard.?coded count/i);
  }
});
