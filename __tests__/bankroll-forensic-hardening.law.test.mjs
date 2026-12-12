/**
 * BANKROLL FORENSIC HARDENING LAWS (Core API & Library Layer)
 * ═══════════════════════════════════════════════════════════════════════════
 * Permanent regression laws locking every root-cause defect found during the
 * Dec 2, 2026 forensic audit of Bankroll Manager APIs, middleware, and
 * core library modules so none of these defects can ever silently return.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { evaluateRuleViolations } from '../src/lib/bankroll/ruleViolations.mjs';
import { comparePeriods } from '../src/lib/bankroll/analyticsView.mjs';
import { uploadBankrollFile } from '../src/lib/bankroll/receiptStorage.js';
import { summarizeByTrip, summarizeTripEntries } from '../src/lib/bankroll/tripMath.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripComments = (src) => src
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:])\/\/.*$/gm, '$1');

test('releaseDeletedEntryReceipts uses receiptReleaseFromEntry (never undefined RECEIPT_UNASSIGN)', () => {
  const src = stripComments(read('src/lib/bankroll/bankrollSelectors.ts'));
  assert.doesNotMatch(src, /\bRECEIPT_UNASSIGN\b/, 'undefined RECEIPT_UNASSIGN throws ReferenceError at runtime');
  const fnIdx = src.indexOf('export async function releaseDeletedEntryReceipts');
  assert.ok(fnIdx > -1);
  const fnBody = src.slice(fnIdx, fnIdx + 400);
  assert.match(fnBody, /receiptReleaseFromEntry\(entryId\)/);
});

test('trip queries include NULL trip_type rows and exclude soft-deleted trips everywhere', () => {
  const selectors = stripComments(read('src/lib/bankroll/bankrollSelectors.ts'));
  assert.doesNotMatch(selectors, /\.neq\('trip_type',\s*'series'\)/, 'SQL != excludes trip_type IS NULL rows');
  assert.match(selectors, /\.or\('trip_type\.is\.null,trip_type\.neq\.series'\)/);

  const calcs = stripComments(read('src/lib/bankroll/calculations.ts'));
  const latestIdx = calcs.indexOf('async function latestTripNet');
  assert.ok(latestIdx > -1);
  assert.match(calcs.slice(latestIdx, latestIdx + 350), /\.neq\('status',\s*'deleted'\)/);

  const leaks = stripComments(read('src/lib/bankroll/leakDetection.ts'));
  const expIdx = leaks.indexOf('export async function detectExpenseLeaks');
  assert.ok(expIdx > -1);
  assert.match(leaks.slice(expIdx, expIdx + 350), /\.neq\('status',\s*'deleted'\)/);
  assert.match(leaks, /centsToDollars\(totalLeakCents\)/, 'runLeakAnalysis sums all leak types in integer cents');
});

test('updateLedgerEntry strips generated/joined fields and recalculates both old and new segments', () => {
  const src = stripComments(read('src/lib/bankroll/bankrollSelectors.ts'));
  const idx = src.indexOf('export async function updateLedgerEntry');
  assert.ok(idx > -1);
  const body = src.slice(idx, idx + 1500);
  assert.match(body, /net_result/);
  assert.match(body, /location_name/);
  assert.match(body, /bankroll_locations/);
  assert.match(body, /recalculateBankrollBalances\(/);
});

test('staking selectors paginate reads with fetchAllRows and support owner/arrangement scoping', () => {
  const src = stripComments(read('src/lib/bankroll/bankrollSelectors.ts'));
  const fetchIdx = src.indexOf('export async function fetchStakingSessions');
  const linkedIdx = src.indexOf('async function fetchLinkedLedgerIds');
  assert.ok(fetchIdx > -1 && linkedIdx > -1);
  assert.match(src.slice(fetchIdx, fetchIdx + 450), /fetchAllRows\(/);
  assert.match(src.slice(linkedIdx, linkedIdx + 650), /fetchAllRows\(/);
  const updIdx = src.indexOf('export async function updateStakingArrangement');
  assert.match(src.slice(updIdx, updIdx + 650), /\.eq\('user_id',\s*userId\)/);
  const delIdx = src.indexOf('export async function deleteStakingArrangement');
  assert.match(src.slice(delIdx, delIdx + 400), /\.eq\('user_id',\s*userId\)/);
  const hook = stripComments(read('src/components/bankroll/usePendingDeletes.js'));
  assert.match(hook, /deleteStakingArrangement\(id,\s*userId\)/);
  assert.match(hook, /export function clearSettledDelete/);
  assert.match(hook, /export async function flushPendingDelete/);
});

test('venue-summary route passes zero-arg factory to fetchAllRows, orders deterministically, and bounds 32-bit venueId', () => {
  const src = stripComments(read('pages/api/bankroll/venue-summary.js'));
  assert.doesNotMatch(src, /fetchAllRows\(\s*\(\s*\w+\s*,\s*\w+\s*\)/, 'fetchAllRows takes a zero-arg query factory, not (from, to)');
  assert.match(src, /fetchAllRows\(\s*\(\)\s*=>/);
  assert.match(src, /\.order\('id'/);
  assert.match(src, /2147483647/, 'oversized integer venue_id returns 400 instead of Postgres 22003 500');
});

test('ruleViolations sumSessions ignores superseded is_revision rows', () => {
  const violations = evaluateRuleViolations({
    rules: [{ id: 'r1', rule_type: 'stop_loss_day', rule_value: 500, is_active: true }],
    entry: { id: 'e-now', category: 'poker_cash', entry_date: '2026-12-02', gross_in: 300, gross_out: 0 },
    monthEntries: [
      { id: 'e-rev', category: 'poker_cash', entry_date: '2026-12-02', gross_in: 400, gross_out: 0, is_revision: true },
    ],
    bankrollCents: 1000000,
  });
  assert.equal(violations.length, 0, 'superseded revision rows must not trigger stop-loss alerts');
});

test('analyticsView comparePeriods defaults today to localDay() rather than UTC ISO date', () => {
  const src = stripComments(read('src/lib/bankroll/analyticsView.mjs'));
  assert.doesNotMatch(src, /today\s*=\s*new Date\(\)\.toISOString\(\)\.slice\(0,\s*10\)/);
  assert.match(src, /export function comparePeriods\(entries,\s*grouping,\s*today\s*=\s*localDay\(\)\)/);
  const res = comparePeriods([
    { id: '1', category: 'poker_cash', entry_date: '2026-12-01', gross_in: 100, gross_out: 200 },
  ], 'month', '2026-12-02');
  assert.equal(res.current.net, 10000);
});

test('uploadBankrollFile infers PDF/PNG/WEBP MIME from file.name when browser leaves file.type empty', async () => {
  let uploadedContentType = null;
  let uploadedPath = null;
  const mockSupabase = {
    storage: {
      from(bucket) {
        return {
          async upload(objPath, _blob, opts) {
            uploadedPath = objPath;
            uploadedContentType = opts.contentType;
            return { error: null };
          },
          getPublicUrl(objPath) {
            return { data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${objPath}` } };
          },
        };
      },
    },
  };
  await uploadBankrollFile(mockSupabase, 'user-1', { name: 'w2g_2026.pdf', type: '', size: 1024 });
  assert.equal(uploadedContentType, 'application/pdf');
  assert.match(uploadedPath, /\.pdf$/);
});

test('tokeSelectors preserves cash stakes/variant on double down, checks open-row errors, and spans requested analytics range', () => {
  const src = stripComments(read('src/lib/bankroll/tokeSelectors.ts'));
  const ddIdx = src.indexOf('export async function createDoubleDown');
  assert.ok(ddIdx > -1);
  const ddBody = src.slice(ddIdx, ddIdx + 650);
  assert.match(ddBody, /cash_stakes:\s*lastDown\.cash_stakes/);
  assert.match(ddBody, /cash_variant:\s*lastDown\.cash_variant/);
  assert.match(src, /currentSession\?\.access_token/);
  assert.match(src, /encodeURIComponent\(String\(id\)\)/);
  assert.match(src, /if \(openDownsError\) throw openDownsError/);
  assert.match(src, /if \(openDaysError\) throw openDaysError/);
  assert.match(src, /const endYm = parseYm\(endDate\)/);
});

// ═══════════════════════════════════════════════════════════════════════════
// UI & WIRING HARDENING LAWS (PR B)
// ═══════════════════════════════════════════════════════════════════════════

function walkJsFiles(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkJsFiles(full, out);
    else if (/\.(js|jsx|ts|tsx|mjs)$/.test(entry.name)) out.push(full);
  }
  return out;
}

test('no Bankroll file calls a non-existent toast.<method> (prevents toast.show TypeError crashes)', () => {
  const toastStore = stripComments(read('src/stores/toastStore.js'));
  const validMethods = new Set(['success', 'error', 'warning', 'info', 'action', 'dismiss', 'clear', 'subscribe']);
  for (const m of toastStore.matchAll(/\b([a-zA-Z_]\w*)\s*\(/g)) {
    if (['success', 'error', 'warning', 'info', 'action', 'dismiss', 'clear'].includes(m[1])) {
      validMethods.add(m[1]);
    }
  }
  const files = [
    path.join(ROOT, 'pages/hub/bankroll-manager.js'),
    ...walkJsFiles(path.join(ROOT, 'src/components/bankroll')),
    ...walkJsFiles(path.join(ROOT, 'src/lib/bankroll')),
  ];
  const bad = [];
  for (const file of files) {
    const src = stripComments(fs.readFileSync(file, 'utf8'));
    for (const m of src.matchAll(/\btoast\.([a-zA-Z_]\w*)\s*\(/g)) {
      if (!validMethods.has(m[1])) {
        bad.push(`${path.relative(ROOT, file)}: toast.${m[1]}()`);
      }
    }
  }
  assert.deepEqual(bad, [], `Unknown toast methods found: ${bad.join(', ')}`);
});

test('LogEntryModal Cash-Out onFocus only clears zero values and never wipes an existing cash-out', () => {
  const src = stripComments(read('src/components/bankroll/LogEntryModal.jsx'));
  assert.doesNotMatch(
    src,
    /if\s*\([^)]*0\.00[^)]*\)\s*e\.target\.value\s*=\s*''\s*;\s*handleInputChange\('gross_out',\s*''\)/,
    'missing braces around if caused every Cash-Out focus to wipe existing values'
  );
  assert.match(
    src,
    /if\s*\(\s*e\.target\.value\s*===\s*'0'\s*\|\|\s*e\.target\.value\s*===\s*'0\.00'\s*\)\s*\{\s*e\.target\.value\s*=\s*''\s*;\s*handleInputChange\('gross_out',\s*''\)/
  );
});

test('every Bankroll direct bankroll_ledger reader filters out superseded is_revision rows', () => {
  for (const rel of [
    'src/components/bankroll/SavedReceipts.jsx',
    'src/components/bankroll/ImportSessionsPrompt.jsx',
    'src/components/bankroll/PlayerNotes.jsx',
    'src/components/bankroll/LogEntryModal.jsx',
    'src/lib/bankroll/clubArenaSessions.mjs',
  ]) {
    const src = stripComments(read(rel));
    assert.match(src, /\.eq\('is_revision',\s*false\)/, `${rel} must exclude is_revision=true rows`);
  }
});

test('RecentlyDeleted clears settled deletes on restore and Trip/Series trackers flush pending deletes, compute live totals via summarizeTripEntries, and dispatch updates', () => {
  const deleted = stripComments(read('src/components/bankroll/RecentlyDeleted.jsx'));
  assert.match(deleted, /clearSettledDelete\(userId,\s*'ledger',\s*row\.entry_id\)/);

  // Runtime contract: summarizeByTrip returns a plain object (not a Map), while summarizeTripEntries
  // directly summarizes a single trip's entries without .get() lookups.
  const emptyByTrip = summarizeByTrip([]);
  assert.equal(typeof emptyByTrip.get, 'undefined', 'summarizeByTrip returns a plain record, not a Map');
  const emptySummary = summarizeTripEntries([]);
  assert.equal(emptySummary.totalNet, 0);
  assert.equal(emptySummary.sessionCount, 0);
  assert.equal(emptySummary.totalExpenses, 0);
  assert.deepEqual(emptySummary.categoryBreakdown, {});
  const populated = summarizeTripEntries([
    { id: '1', category: 'poker_cash', gross_in: 100, gross_out: 250, is_revision: false },
    { id: '2', category: 'expense', gross_in: 30, gross_out: 0, is_revision: false },
  ]);
  assert.equal(populated.totalNet, 120);
  assert.equal(populated.sessionCount, 1);
  assert.equal(populated.totalExpenses, 30);

  const trip = stripComments(read('src/components/bankroll/TripTracker.jsx'));
  assert.match(trip, /flushPendingDelete\(userId,\s*'trip'/);
  assert.match(trip, /summarizeTripEntries\(/);
  assert.doesNotMatch(trip, /summarizeByTrip\([\s\S]{0,120}\)\.get\(/);
  assert.match(trip, /new CustomEvent\('bankroll-updated'\)/);

  const series = stripComments(read('src/components/bankroll/SeriesTracker.jsx'));
  assert.match(series, /flushPendingDelete\(userId,\s*'series'/);
  assert.match(series, /summarizeTripEntries\(/);
  assert.doesNotMatch(series, /summarizeByTrip\([\s\S]{0,120}\)\.get\(/);
  assert.match(series, /new CustomEvent\('bankroll-updated'\)/);
});

test('TaxReportPanel cleans up orphaned W-2G storage on insert failure and deletes DB row before storage object', () => {
  const src = stripComments(read('src/components/bankroll/TaxReportPanel.jsx'));
  const uploadIdx = src.indexOf('const handleUpload = async');
  const delIdx = src.indexOf('const handleDeleteW2g = async');
  assert.ok(uploadIdx > -1 && delIdx > -1);
  const uploadBody = src.slice(uploadIdx, delIdx);
  assert.match(uploadBody, /if\s*\(publicUrl\)\s*await\s+removeBankrollObject\(supabase,\s*publicUrl\)/);

  const delBody = src.slice(delIdx, delIdx + 900);
  const dbDeletePos = delBody.indexOf(".from('w2g_forms')");
  const storageRemovePos = delBody.indexOf('removeBankrollObject(');
  assert.ok(dbDeletePos > -1 && storageRemovePos > -1);
  assert.ok(dbDeletePos < storageRemovePos, 'w2g_forms DB row must be deleted and verified BEFORE deleting storage object');
  assert.match(delBody, /\.eq\('user_id',\s*userId\)/);
});

test('ReceiptScannerSheet maps real DB categories, VenueSelector has no bare pin emoji, PlayerNotes has no alert(), and TokeTracker awaits deleteGig', () => {
  const sheet = stripComments(read('src/components/bankroll/sections/ReceiptScannerSheet.jsx'));
  assert.match(sheet, /poker_cash:\s*'Cash Game'/);
  assert.match(sheet, /poker_mtt:\s*'Tournament'/);

  const venue = stripComments(read('src/components/bankroll/VenueSelector.jsx'));
  assert.doesNotMatch(venue, /📍/, 'VenueSelector must use Lucide MapPin icon instead of bare emoji');
  assert.match(venue, /setSkippedMap\(true\)/);

  const notes = stripComments(read('src/components/bankroll/PlayerNotes.jsx'));
  assert.doesNotMatch(notes, /\balert\(/, 'PlayerNotes must use non-blocking toast errors instead of alert()');

  const toke = stripComments(read('src/components/bankroll/TokeTracker.jsx'));
  const delGigIdx = toke.indexOf('const handleDeleteGig = async');
  const delGigBody = toke.slice(delGigIdx, delGigIdx + 600);
  assert.ok(delGigBody.indexOf('await deleteGig(') < delGigBody.indexOf('setActiveGig(null)'), 'handleDeleteGig must await DB deletion before clearing activeGig');
  assert.match(toke, /tournament_buyin:\s*downForm\.down_type\s*===\s*'tournament'/);

  for (const rel of [
    'src/components/bankroll/StakeAffordability.jsx',
    'src/components/bankroll/AdvancedTaxReport.jsx',
    'src/components/bankroll/BankrollBadges.jsx',
    'src/components/bankroll/SavedReceipts.jsx',
  ]) {
    assert.match(stripComments(read(rel)), /addEventListener\('bankroll-updated'/, `${rel} must reload on bankroll-updated`);
  }
});
