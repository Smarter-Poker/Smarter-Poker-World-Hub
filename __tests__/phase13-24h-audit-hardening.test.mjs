/**
 * Phase 13: World Hub 24-Hour Forensic Audit Bug Fixes & Hardening
 *
 * Regression guards for all 8 confirmed bugs & hardening gaps:
 *  1. `pages/api/poker/venues.js` selects full tournament structure columns on BOTH
 *     `venue_daily_tournaments` charity queries and mirrors the 10-item cap,
 *     `next_tournaments_count`, and full structure fields onto `v.next_tournaments`.
 *  2. `pages/hub/events-calendar.js` safely formats comma/string `starting_stack` &
 *     `bounty_amount` (never rendering `NaN`), formats bare numeric `late_registration`
 *     as `Lvl N` while preserving descriptive strings, and validates `hasStructurePdf` /
 *     `hasSchedulePdf` BEFORE deciding to render the outer `<div className="ev-meta">`.
 *  3. `src/components/poker-near-me/RichTourCard.jsx` avoids permanent `<TourCardSkeleton>`
 *     lock when `prefetchedTour` is provided without `venue.tour_card_data`.
 *  4. `vercel.json` un-stomps `/api/poker/completeness-health` and
 *     `/api/poker/venue-predictions-batch` AFTER `/api/(.*)` with public s-maxage=300
 *     and clears `Pragma` and `Expires` with zero duplicate header sources.
 *  5. `pages/api/poker/events-calendar.js` marks `sourceDegraded.series = true` on
 *     `tournament_series` failure/truncation, falls back to `s.main_event_buyin` during
 *     buy-in range filtering, and falls back `logo_url` to `venueInfo?.logo_url`.
 *  6. `scripts/tournament-schedule-daemon.py` saves one event page to every date of that event
 *     and to no other event.
 *  7. `pages/api/poker/completeness-health.js` excludes `is_suppressed = true` rows on
 *     `poker_venues` and `venue_daily_tournaments`, includes `end_date IS NULL AND
 *     start_date >= today` on `poker_series`, and counts `tournament_series`.
 *  8. `lobby.js`, `[pnmTab].js`, and `PokerNearMeLocationPage.jsx` attach and clean up
 *     `visibilitychange` foreground catch-up listeners alongside their `document.hidden`
 *     guarded `setInterval` pollers.
 *
 * Zero node_modules dependencies so CHECK 8 runs this suite without npm ci.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { applyListedRoomFilter } from '../src/lib/poker-near-me/listedRooms.mjs';
import { SERVABLE_TOUR_EVENT_QUALITIES } from '../src/lib/poker-near-me/tourScheduleData.mjs';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. pages/api/poker/venues.js selects full structure columns on both charity queries and mirrors onto next_tournaments', () => {
  const src = read('pages/api/poker/venues.js');
  const requiredCols = [
    'guaranteed',
    'game_type',
    'format',
    'level_duration_minutes',
    'late_registration',
    'rebuy_addon',
    'bounty_amount',
    'structure_sheet_url',
    'source_url',
  ];

  // Extract the charity enrichment block
  const startIdx = src.indexOf('const charityVenues = venues.filter');
  const endIdx = src.indexOf('const regularTournamentVenues = venues.filter');
  assert.ok(startIdx > 0 && endIdx > startIdx, 'venues.js must contain charity enrichment block');
  const block = src.slice(startIdx, endIdx);

  const selects = [...block.matchAll(/\.select\('([^']+)'\)/g)].map((m) => m[1]);
  assert.equal(selects.length, 2, 'charity block must have both ID-based and name-based venue_daily_tournaments selects');
  for (const sel of selects) {
    const cols = sel.split(',').map((c) => c.trim());
    for (const reqCol of requiredCols) {
      assert.ok(cols.includes(reqCol), `charity select must include ${reqCol}`);
    }
  }

  assert.match(block, /v\.next_tournaments_count = nextDayTours\.length;/);
  assert.match(block, /v\.next_tournaments = nextDayTours\.slice\(0, 10\)\.map\(/);
  const nextIdx = block.indexOf('v.next_tournaments = nextDayTours.slice(0, 10)');
  const nextEndIdx = block.indexOf('}));', nextIdx);
  const nextSlice = block.slice(nextIdx, nextEndIdx > nextIdx ? nextEndIdx : nextIdx + 1400);
  for (const reqCol of requiredCols) {
    assert.ok(nextSlice.includes(`${reqCol}:`), `v.next_tournaments mapping must include ${reqCol}`);
  }
});

test('2. pages/hub/events-calendar.js safely formats stack/bounty/late_registration and validates PDF URLs before rendering ev-meta', () => {
  const src = read('pages/hub/events-calendar.js');

  // Extract and execute the pure formatting helpers directly in a sandbox
  const fnMatch = src.match(/(function formatChipStack[\s\S]*?function formatLateRegistration[\s\S]*?\n\})/);
  assert.ok(fnMatch, 'events-calendar.js must define formatChipStack, formatBountyAmount, and formatLateRegistration');
  const sandbox = {};
  vm.runInNewContext(`${fnMatch[1]}; this.formatChipStack = formatChipStack; this.formatBountyAmount = formatBountyAmount; this.formatLateRegistration = formatLateRegistration;`, sandbox);

  assert.equal(sandbox.formatChipStack('25,000'), '25,000');
  assert.equal(sandbox.formatChipStack(30000), '30,000');
  assert.equal(sandbox.formatChipStack('20K'), '20K');
  assert.equal(sandbox.formatChipStack('  15k  '), '15k');
  assert.equal(sandbox.formatChipStack(0), null);
  assert.equal(sandbox.formatChipStack(''), null);
  assert.ok(!String(sandbox.formatChipStack('20K')).includes('NaN'));

  assert.equal(sandbox.formatBountyAmount(100), '$100');
  assert.equal(sandbox.formatBountyAmount('1,000'), '$1,000');
  assert.equal(sandbox.formatBountyAmount('$2,500'), '$2,500');
  assert.equal(sandbox.formatBountyAmount('500K'), '$500K');
  assert.equal(sandbox.formatBountyAmount(0), null);
  assert.equal(sandbox.formatBountyAmount('0'), null);
  assert.equal(sandbox.formatBountyAmount(null), null);

  assert.equal(sandbox.formatLateRegistration(8), 'Lvl 8');
  assert.equal(sandbox.formatLateRegistration('8'), 'Lvl 8');
  assert.equal(sandbox.formatLateRegistration('  12 '), 'Lvl 12');
  assert.equal(sandbox.formatLateRegistration('Until 9:00 PM'), 'Until 9:00 PM');
  assert.equal(sandbox.formatLateRegistration('Through Level 6'), 'Through Level 6');
  assert.equal(sandbox.formatLateRegistration(''), null);

  // Outer ev-meta must be gated on hasStructureMeta (which checks hasStructurePdf & hasSchedulePdf)
  assert.match(src, /const hasStructurePdf = \/\^https\?:\\\/\\\/\/i\.test\(structurePdfUrl\);/);
  assert.match(src, /const hasSchedulePdf = \/\^https\?:\\\/\\\/\/i\.test\(event\.schedule_pdf_url \|\| ''\);/);
  assert.match(src, /const hasStructureMeta = Boolean\([\s\S]*hasStructurePdf[\s\S]*hasSchedulePdf[\s\S]*\);/);
  assert.match(src, /\{hasStructureMeta && \(\s*<div className="ev-meta"/);
});

test('3. RichTourCard.jsx does not trap prefetchedTour cards on TourCardSkeleton when tour_card_data is absent', () => {
  const src = read('src/components/poker-near-me/RichTourCard.jsx');
  assert.match(
    src,
    /const isLoadingLiveData = !!tourCode\s*&& !hasRegistryFallback\s*&& \(\(!hasBatchedTour && swrData === undefined\) \|\| scheduleData === undefined\);/,
    'isLoadingLiveData must guard swrData === undefined with !hasBatchedTour',
  );
});

test('4. vercel.json un-stomps completeness-health after /api/(.*) while keeping venue-predictions-batch dynamic', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const headers = vercel.headers || [];
  const apiBlanketIdx = headers.findIndex((e) => e.source === '/api/(.*)');
  assert.ok(apiBlanketIdx >= 0, 'vercel.json must retain /api/(.*) blanket rule');

  const seen = new Set();
  for (const entry of headers) {
    assert.ok(!seen.has(entry.source), `duplicate header source in vercel.json: ${entry.source}`);
    seen.add(entry.source);
  }

  const idx = headers.findIndex((e) => e.source === '/api/poker/completeness-health');
  assert.ok(idx > apiBlanketIdx, '/api/poker/completeness-health must appear AFTER /api/(.*)');
  const entry = headers[idx];
  const cc = (entry.headers || []).find((h) => h.key === 'Cache-Control')?.value;
  assert.equal(cc, 'public, s-maxage=300, stale-while-revalidate=600');
  assert.ok((entry.headers || []).some((h) => h.key === 'Pragma' && h.value === ''), '/api/poker/completeness-health must clear Pragma');
  assert.ok((entry.headers || []).some((h) => h.key === 'Expires' && h.value === ''), '/api/poker/completeness-health must clear Expires');

  // venue-predictions-batch dynamically sets 'private, no-store' on anyChunkFailed, so vercel.json must NOT statically override it
  assert.equal(
    headers.find((e) => e.source === '/api/poker/venue-predictions-batch'),
    undefined,
    'vercel.json must NOT statically cache /api/poker/venue-predictions-batch',
  );
});

test('5. pages/api/poker/events-calendar.js marks degraded tournament_series, falls back buy-in to main_event_buyin, and uses only the host venue logo', () => {
  const src = read('pages/api/poker/events-calendar.js');
  assert.match(
    src,
    /if \(prefetchedTournamentSeriesResult\.__threw \|\| prefetchedTournamentSeriesResult\.error \|\| prefetchedTournamentSeriesResult\.truncated\)\s*\{\s*sourceDegraded\.series = true;\s*console\.warn\(/,
    'events-calendar.js must set sourceDegraded.series = true and warn when tournament_series fails or truncates',
  );
  assert.match(
    src,
    /const resolvedMax = s\.buy_in_max \?\? s\.buy_in_min \?\? s\.main_event_buyin \?\? null;/,
    'resolvedMax must fall back to s.main_event_buyin',
  );
  assert.match(
    src,
    /const resolvedMin = s\.buy_in_min \?\? s\.buy_in_max \?\? s\.main_event_buyin \?\? null;/,
    'resolvedMin must fall back to s.main_event_buyin',
  );
  const seriesEvent = src.match(/const seriesEventObj = \{([\s\S]*?)\n\s*\};/)?.[1];
  assert.ok(seriesEvent, 'series calendar event exists');
  assert.match(seriesEvent, /logo_url: venueInfo\?\.logo_url \|\| null,/);
  assert.doesNotMatch(seriesEvent, /\bs\.logo_url/, 'series branding cannot stand in for the host venue');
});

test('6. scripts/tournament-schedule-daemon.py saves one event page to every date of that event', () => {
  const src = read('scripts/tournament-schedule-daemon.py');
  // One event page answers for every saved date of that event, by event number,
  // and for nothing else (2026-12-30; the name-matched family pass saved 0 rows).
  assert.match(src, /slot = \(\*key, _clock_minutes\(row\.get\("start_time"\)\), row\.get\("buy_in"\)\)/);
  assert.match(src, /for row in group:\s+if row\.get\("late_registration"\) != facts\["late_registration"\]:\s+save\(row\["id"\], facts\["late_registration"\]\)/);
  assert.match(src, /sb_patch_exact_row\("venue_daily_tournaments", row_id, \{"late_registration": value\}\)/);
});

test('7. pages/api/poker/completeness-health.js excludes suppressed venues/dailies, handles null end_date series, and counts tournament_series', () => {
  const src = read('pages/api/poker/completeness-health.js');
  // Every poker_venues and venue_daily_tournaments query must exclude is_suppressed = true
  const venueQueries = src.split('\n').filter(line => line.includes("supabase.from('poker_venues')"));
  assert.equal(venueQueries.length, 2);
  for (const q of venueQueries) {
    assert.ok(q.includes("applyListedRoomFilter(supabase.from('poker_venues')"), q);
  }

  const dailyQueries = src.match(/supabase\.from\('venue_daily_tournaments'\)[^\n]+/g) || [];
  assert.ok(dailyQueries.length >= 4, 'completeness-health must query venue_daily_tournaments');
  for (const q of dailyQueries) {
    assert.ok(q.includes(".or('is_suppressed.is.null,is_suppressed.eq.false')"), `venue_daily_tournaments query must exclude suppressed rows: ${q}`);
  }

  assert.match(src, /supabase\.from\('poker_series'\)[^\n]+\.is\('end_date', null\)\.gte\('start_date', today\)/);
  assert.match(src, /supabase\.from\('tournament_series'\)[^\n]+\.gte\('end_date', today\)/);
  assert.match(src, /supabase\.from\('tournament_series'\)[^\n]+\.is\('end_date', null\)\.gte\('start_date', today\)/);
  assert.match(src, /upcoming_or_active_tournament_series:/);
});

test('scorecard issues only listed-room and publishable schedule counts', async () => {
  const queries = [];
  const database = {
    from(table) {
      const calls = [];
      queries.push({ table, calls });
      return new Proxy({ count: 1 }, {
        get(target, key, query) {
          if (key === 'then' || key === 'error' || key === 'count') return target[key];
          return (...args) => { calls.push([key, ...args]); return query; };
        },
      });
    },
  };
  const source = read('pages/api/poker/completeness-health.js')
    .replace(/^import .*;$/gm, '').replace('export default async function handler', 'async function handler');
  const handler = vm.runInNewContext(source + '\nhandler', {
    applyListedRoomFilter, SERVABLE_TOUR_EVENT_QUALITIES, tourRegistry: { tours: {} },
    getTodayCST: () => '2026-12-29', applyRateLimit: () => true, LIMITS: {},
    createClient: () => database, process: { env: {} }, requireServiceRoleKey: () => 'fixture',
    sendServiceKeyMissing: () => false, reportApiError: assert.fail,
  });
  const res = { setHeader() {}, status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await handler({ method: 'GET' }, res);
  assert.equal(res.code, 200);
  assert.equal(queries.length, 13);
  for (const { table, calls } of queries) {
    assert.equal(calls[0][2].head, true);
    if (table === 'poker_venues') {
      assert.ok(calls.some(([op, column, value]) => op === 'eq' && column === 'is_suppressed' && value === false));
      assert.ok(calls.some(([op, column, value]) => op === 'is' && column === 'canonical_venue_id' && value === null));
      assert.ok(calls.some(([op, column, condition, list]) =>
        op === 'not' && column === 'venue_type' && condition === 'in' && list === '(series,tour,home_game)'));
    } else if (table !== 'tour_source_registry') {
      const quality = calls.find(([op, key]) => op === 'in' && key === 'data_quality');
      assert.deepEqual(Array.from(quality[2]).sort(), ['manual_research', 'scraped_inferred', 'scraped_verified'], table);
      if (table === 'poker_events') {
        assert.ok(calls.some(([op, rule]) => op === 'or' && rule.includes('html_fallback') && rule.includes('human_verified.eq.true')));
      }
    }
  }
});

test('8. Long-interval Poker Near Me pollers register and clean up visibilitychange foreground catch-up listeners', () => {
  for (const rel of [
    'pages/hub/poker-near-me/lobby.js',
    'pages/hub/poker-near-me/[pnmTab].js',
    'src/components/poker-near-me/PokerNearMeLocationPage.jsx',
  ]) {
    const src = read(rel);
    const addCount = (src.match(/document\.addEventListener\('visibilitychange',/g) || []).length;
    const removeCount = (src.match(/document\.removeEventListener\('visibilitychange',/g) || []).length;
    const expectedMin = rel.endsWith('lobby.js') ? 2 : 1;
    assert.ok(addCount >= expectedMin, `${rel} must add at least ${expectedMin} visibilitychange listener(s)`);
    assert.equal(addCount, removeCount, `${rel} must remove every visibilitychange listener on unmount`);
  }
});
