/**
 * LAW: owner Micro Task operations stay wired to the ledger and catalog.
 * A partner kill hides offers without rewriting history. Weekly matching
 * keeps monthly reconciliation. Books exports name PIQ Training Inc.
 * Payment rules stay $1 = 100 Diamonds.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { DIAMONDS_PER_USD, DEFAULT_SCREENOUT_CONSOLATION_CAP } from '../src/lib/offerwall/money.mjs';
import { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS } from '../src/lib/offerwall/holdPolicy.mjs';
import {
  filterOffersByKill,
  killStateFromRows,
  offerHiddenByKill,
  parseKillInput,
  partnerIsKilled,
} from '../src/lib/offerwall/partnerKillSwitch.mjs';
import { previousChicagoWeekStart, weekBounds, chicagoWeekStartYmd } from '../src/lib/offerwall/chicagoWeek.mjs';
import { buildWeeklyPayoutMatch, parseWeeklyReportInput } from '../src/lib/offerwall/weeklyPayoutMatch.mjs';
import { buildWeeklyOwnerSummary, weeklyOwnerSummaryMail, OWNER_SUMMARY_EMAIL } from '../src/lib/offerwall/weeklyOwnerSummary.mjs';
import { BOOKS_COMPANY, BOOKS_ENTITY, booksExportCsv, buildBooksExport } from '../src/lib/offerwall/booksExport.mjs';
import { runLedgerRestoreDrill } from '../src/lib/offerwall/ledgerRestoreDrill.mjs';
import { buildMonthlyReconciliation } from '../src/lib/offerwall/monthlyReconciliation.mjs';
import { refuseOfferLaunch } from '../src/lib/offerwall/offerLaunchGate.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('payment rules are unchanged', () => {
  assert.equal(DIAMONDS_PER_USD, 100);
  assert.equal(HOLD_THRESHOLD_DIAMONDS, 5000);
  assert.equal(HOLD_DAYS, 7);
  assert.equal(DEFAULT_SCREENOUT_CONSOLATION_CAP, 500);
});

test('a killed partner is hidden and the Player Survey is not', () => {
  const state = killStateFromRows([{ provider: 'offerwallgg', killed: true }]);
  assert.equal(offerHiddenByKill({ provider: 'offerwallgg' }, state), true);
  assert.equal(offerHiddenByKill({ provider: 'smarterpoker' }, state), false);
  assert.equal(partnerIsKilled('admantum', state), false);
  const visible = filterOffersByKill([
    { provider: 'offerwallgg', id: 'offerwallgg:1' },
    { provider: 'smarterpoker', id: 'smarterpoker:player-survey' },
  ], state);
  assert.deepEqual(visible.map((row) => row.id), ['smarterpoker:player-survey']);
  assert.equal(parseKillInput({ provider: 'smarterpoker', killed: true, reason: 'x' }).error, 'the Player Survey cannot be killed');
  assert.equal(parseKillInput({ provider: 'offerwallgg', killed: true }).error, 'a kill needs a reason');
});

test('an unreadable kill list hides partner offers and keeps the survey', () => {
  const state = { readable: false, killed: new Set() };
  assert.equal(offerHiddenByKill({ provider: 'offerwallgg' }, state), true);
  assert.equal(offerHiddenByKill({ provider: 'smarterpoker' }, state), false);
});

test('launch refuses a killed partner and does not invent a credit', async () => {
  const supabase = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle: async () => ({ data: table === 'micro_task_offers' ? { id: 'offerwallgg:1', provider: 'offerwallgg', category: 'games' } : null, error: null }),
        then: undefined,
      };
    },
  };
  supabase.from = (table) => {
    const api = {
      select() { return api; },
      eq() { return api; },
      maybeSingle: async () => ({
        data: table === 'micro_task_offers' ? { id: 'offerwallgg:1', provider: 'offerwallgg', category: 'games' } : null,
        error: null,
      }),
    };
    if (table === 'micro_task_partner_kills') {
      return {
        select: async () => ({ data: [{ provider: 'offerwallgg', killed: true }], error: null }),
      };
    }
    return api;
  };
  const blocked = await refuseOfferLaunch(supabase, { headers: {} }, {
    userId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    provider: 'offerwallgg',
    offerId: '1',
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.body.code, 'partner_killed');
});

test('weekly match flags a mismatch and marks a missing source', async () => {
  const weekStart = '2026-12-14';
  assert.ok(weekBounds(weekStart));
  const report = await buildWeeklyPayoutMatch({
    weekStart,
    ledgerRows: [{
      provider: 'offerwallgg', transaction_id: 't1', reference_id: 't1', kind: 'credit',
      status: 'credited', payout_usd: 1.05, diamonds: 105, created_at: '2026-12-16T18:00:00.000Z',
    }],
    weeklyReports: [{
      provider: 'offerwallgg', week_start: weekStart, reported_revenue_usd: 9.99, source: 'owner_entered',
    }],
  });
  const gg = report.byProvider.find((row) => row.provider === 'offerwallgg');
  const ad = report.byProvider.find((row) => row.provider === 'admantum');
  assert.equal(gg.flagged, true);
  assert.equal(gg.status, 'mismatch');
  assert.equal(ad.status, 'manual_source_needed');
  const parsed = parseWeeklyReportInput({
    provider: 'OfferwallGG', weekStart, reportedRevenueUsd: '1.05',
  });
  assert.equal(parsed.provider, 'offerwallgg');
  assert.equal(parsed.week_start, weekStart);
});

test('monthly reconciliation still matches a monthly statement', () => {
  const report = buildMonthlyReconciliation({
    month: '2026-12',
    ledgerRows: [{
      provider: 'offerwallgg', transaction_id: 't1', reference_id: 't1', kind: 'credit',
      status: 'credited', payout_usd: 1.05, diamonds: 105, created_at: '2026-12-15T18:00:00.000Z',
    }],
    statements: [{ provider: 'offerwallgg', month: '2026-12-01', reported_revenue_usd: 1.05 }],
  });
  const row = report.byProvider.find((item) => item.provider === 'offerwallgg');
  assert.equal(row.flagged, false);
});

test('Monday summary uses ledger totals and names partner problems', async () => {
  const match = await buildWeeklyPayoutMatch({
    weekStart: '2026-12-14',
    ledgerRows: [{
      provider: 'offerwallgg', transaction_id: 'tx1', reference_id: 'tx1', kind: 'credit',
      status: 'credited', payout_usd: 2, diamonds: 200, user_id: 'u1', created_at: '2026-12-16T12:00:00.000Z',
      raw_payload: { query: { offerId: '206' } },
    }],
    weeklyReports: [],
  });
  const summary = buildWeeklyOwnerSummary({
    weekStart: '2026-12-14',
    ledgerRows: [{
      provider: 'offerwallgg', transaction_id: 'tx1', reference_id: 'tx1', kind: 'credit',
      status: 'credited', payout_usd: 2, diamonds: 200, user_id: 'u1', created_at: '2026-12-16T12:00:00.000Z',
      raw_payload: { query: { offerId: '206' } },
    }],
    activityRows: [{
      user_id: 'u1', provider: 'offerwallgg', offer_id: '206', event: 'credit', transaction_id: 'tx1',
      title: 'OneShot Pool', created_at: '2026-12-16T12:00:00.000Z',
    }],
    offers: [{
      id: 'offerwallgg:206', provider: 'offerwallgg', offer_id: '206', title: 'OneShot Pool',
      status: 'expired', hidden_reason: 'partner_ended', updated_at: '2026-12-17T12:00:00.000Z',
    }],
    matchReport: match,
    killRows: [{ provider: 'admantum', killed: true }],
  });
  assert.equal(summary.revenueUsd, 2);
  assert.equal(summary.diamondsPaid, 200);
  assert.equal(summary.topOffers[0].offerId, '206');
  assert.equal(summary.pulledOffers[0].offerId, '206');
  assert.ok(summary.partnerProblems.some((row) => row.kind === 'manual_source_needed'));
  assert.ok(summary.partnerProblems.some((row) => row.kind === 'partner_killed'));
  const mail = weeklyOwnerSummaryMail(summary);
  assert.match(mail.subject, /2026-12-14/);
  assert.equal(OWNER_SUMMARY_EMAIL, 'daniel@smarter.poker');
});

test('books export names PIQ Training Inc and totals the ledger', () => {
  const report = buildBooksExport({
    period: 'month',
    month: '2026-12',
    ledgerRows: [{
      provider: 'offerwallgg', transaction_id: 't1', reference_id: 't1', kind: 'credit',
      status: 'credited', payout_usd: 3, diamonds: 300, created_at: '2026-12-15T18:00:00.000Z',
    }],
  });
  assert.equal(report.company, BOOKS_COMPANY);
  assert.equal(report.entity, BOOKS_ENTITY);
  assert.equal(BOOKS_COMPANY, 'PIQ Training Inc');
  const csv = booksExportCsv(report);
  assert.match(csv, /PIQ Training Inc/);
  assert.match(csv, /C Corporation/);
  assert.match(csv, /offerwallgg/);
});

test('restore drill keeps every Diamond and refuses to double on replay', () => {
  const drill = runLedgerRestoreDrill({
    ledgerRows: [
      { provider: 'offerwallgg', transaction_id: 'a', kind: 'credit', user_id: 'u1', diamonds: 100 },
      { provider: 'offerwallgg', transaction_id: 'b', kind: 'credit', user_id: 'u1', diamonds: 50 },
    ],
    activityRows: [{ id: 'act1', user_id: 'u1', provider: 'offerwallgg', offer_id: '1', event: 'credit' }],
    offerRows: [{ id: 'offerwallgg:1', provider: 'offerwallgg', offer_id: '1' }],
  });
  assert.equal(drill.ok, true);
  assert.equal(drill.diamonds.ok, true);
  assert.equal(drill.replayDidNotDouble, true);
});

test('owner surfaces stay behind admin auth and never rewrite the ledger', () => {
  for (const file of [
    'pages/api/admin/micro-task-kill-switch.js',
    'pages/api/admin/micro-task-weekly-match.js',
    'pages/api/admin/micro-task-weekly-summary.js',
    'pages/api/admin/micro-task-books-export.js',
  ]) {
    const src = read(file);
    assert.match(src, /withAdminSecondFactor/);
    assert.match(src, /applyRateLimit/);
    assert.doesNotMatch(src, /offerwall_ledger'\)\s*\.(insert|update|upsert|delete)/);
  }
  assert.match(read('pages/admin/micro-task-owner-ops.js'), /\/api\/admin\/micro-task-kill-switch/);
  assert.match(read('pages/api/offerwall/feed.js'), /loadPartnerKillState/);
  assert.match(read('pages/api/offerwall/feed.js'), /ensureFeaturedOfferOfTheDay\(supabase, \{ catalogRows: visibleCatalogRows/);
  assert.match(read('src/lib/offerwall/offerLaunchGate.mjs'), /partnerIsKilled/);
  assert.match(read('src/lib/offerwall/engine/sync.mjs'), /killedProviders/);
  assert.match(read('pages/api/cron/micro-task-weekly-payout-match.js'), /runWeeklyPayoutMatch/);
  assert.match(read('pages/api/cron/micro-task-weekly-owner-summary.js'), /runWeeklyOwnerSummary/);
  assert.match(read('src/lib/offerwall/runWeeklyOwnerSummary.mjs'), /sendTransactionalEmail/);
  const producers = JSON.parse(read('docs/reliability-controller/worldhub-alert-producers.json'));
  assert.equal(producers.sources['worldhub.offerwall-weekly-payout-match']?.kind, 'twin-event');
  assert.match(read('src/lib/offerwall/runWeeklyPayoutMatch.mjs'), /status: 'resolved'/);
  assert.match(read('src/lib/offerwall/runWeeklyOwnerSummary.mjs'), /OWNER_SUMMARY_EMAIL/);
  assert.match(read('scripts/openclaw-cron-dispatcher.py'), /micro-task-weekly-payout-match/);
  assert.match(read('scripts/openclaw-cron-dispatcher.py'), /micro-task-weekly-owner-summary/);
  assert.match(read('pages/api/admin/micro-task-reconciliation.js'), /offerwall_partner_statements/);
  assert.doesNotMatch(read('pages/admin/micro-task-owner-ops.js'), /push Micro Tasks right after signup/i);
  const tables = read('supabase/migrations/20261227184500_micro_task_owner_ops_kill_weekly_books.sql');
  const killFn = read('supabase/migrations/20261227184501_micro_task_set_partner_kill.sql');
  assert.match(tables, /CREATE TABLE IF NOT EXISTS public\.micro_task_partner_kills/);
  assert.doesNotMatch(tables, /CREATE FUNCTION/);
  assert.doesNotMatch(tables, /ON TABLE/);
  assert.doesNotMatch(tables.replace(/--[^\n]*/g, ' '), /\btables\b/);
  assert.match(killFn, /CREATE FUNCTION public\.fn_micro_task_set_partner_kill/);
  assert.match(killFn, /88e1ad3442e4e35d7484f4a1b5e6f799/);
  assert.doesNotMatch(killFn, /CREATE OR REPLACE FUNCTION/);
});

test('owner operations migrations are recorded only after production install', () => {
  const history = JSON.parse(read('supabase/history/installed-after-baseline.json'));
  const files = [
    'supabase/migrations/20261227184500_micro_task_owner_ops_kill_weekly_books.sql',
    'supabase/migrations/20261227184501_micro_task_set_partner_kill.sql',
  ];
  for (const path of files) {
    const entry = history.files.find((row) => row.path === path);
    assert.ok(entry, `${path} must be recorded in installed-after-baseline.json`);
    assert.match(entry.installedVersion, /^\d{14}$/);
    assert.equal(entry.sha256, createHash('sha256').update(read(path)).digest('hex'));
  }
  assert.equal(
    history.files.find((row) => row.path === files[0]).installedVersion,
    '20261227180350',
  );
  assert.equal(
    history.files.find((row) => row.path === files[1]).installedVersion,
    '20261227180357',
  );
  assert.equal(
    history.files.find((row) => row.path === files[0]).installedName,
    'micro_task_owner_ops_kill_weekly_books',
  );
  assert.equal(
    history.files.find((row) => row.path === files[1]).installedName,
    'micro_task_set_partner_kill',
  );
});

test('Chicago week helpers agree on Monday starts', () => {
  assert.equal(chicagoWeekStartYmd(Date.parse('2026-12-16T18:00:00.000Z')), '2026-12-14');
  assert.equal(previousChicagoWeekStart(Date.parse('2026-12-21T18:00:00.000Z')), '2026-12-14');
});
