import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseScraperStatusReason } from '../src/lib/poker-near-me/scraperMetrics.js';
import {
  classifyScraperHealth,
  isServableDailyTournamentStartTime,
} from '../src/lib/poker-near-me/dailyTournamentData.mjs';

test('parseScraperStatusReason parses semicolon-delimited coverage and sweep tokens into Title-Cased badges', () => {
  assert.deepEqual(parseScraperStatusReason(null), {
    primaryReason: null,
    quarantinedSlugs: 0,
    refusedSlugs: 0,
    unresolvedRooms: 0,
    fullSweepOverdueHours: 0,
    thirdPartyErrors: 0,
    ownFaults: 0,
    badges: [],
    hasCoverageNotes: false,
  });

  const parsed = parseScraperStatusReason(
    'all_attempted_rows_persisted;listed_slugs_in_identity_quarantine:2;listed_rooms_unresolved:1;listed_slugs_refused:3;third_party_source_errors:4;own_faults:1;full_sweep_overdue_hours:7.2',
  );
  assert.equal(parsed.primaryReason, 'All Attempted Rows Persisted');
  assert.equal(parsed.quarantinedSlugs, 2);
  assert.equal(parsed.unresolvedRooms, 1);
  assert.equal(parsed.refusedSlugs, 3);
  assert.equal(parsed.thirdPartyErrors, 4);
  assert.equal(parsed.ownFaults, 1);
  assert.equal(parsed.fullSweepOverdueHours, 7.2);
  assert.equal(parsed.hasCoverageNotes, true);
  assert.deepEqual(
    parsed.badges.map((b) => [b.key, b.label, b.tone]),
    [
      ['full_sweep_overdue_hours', 'Full Sweep Overdue (7.2h)', 'warn'],
      ['own_faults', '1 Collector Fault', 'danger'],
      ['third_party_source_errors', '4 Source HTTP Errors', 'warn'],
      ['listed_slugs_refused', '3 Refused Slugs', 'warn'],
      ['listed_slugs_in_identity_quarantine', '2 Quarantined Slugs', 'info'],
      ['listed_rooms_unresolved', '1 Unresolved Room', 'info'],
    ],
  );
});

test('classifyScraperHealth keeps quarantined-slug hygiene notes healthy while escalating overdue national sweeps to warning', () => {
  const cleanWithQuarantine = classifyScraperHealth({
    heartbeat: {
      run_status: 'success',
      records_attempted: 681,
      records_saved: 681,
      records_rejected: 0,
      errors: 0,
      status_reason: 'all_attempted_rows_persisted;listed_slugs_in_identity_quarantine:2;listed_rooms_unresolved:1',
    },
    heartbeatStaleMinutes: 8,
    dataStaleMinutes: 8,
    healthyMinutes: 30,
    deadMinutes: 60,
  });
  assert.equal(cleanWithQuarantine.status, 'healthy');
  assert.equal(cleanWithQuarantine.reason, null);

  const overdueSweep = classifyScraperHealth({
    heartbeat: {
      run_status: 'success',
      records_attempted: 85,
      records_saved: 85,
      records_rejected: 0,
      errors: 0,
      status_reason: 'all_attempted_rows_persisted;full_sweep_overdue_hours:7',
    },
    heartbeatStaleMinutes: 5,
    dataStaleMinutes: 5,
    healthyMinutes: 30,
    deadMinutes: 60,
  });
  assert.equal(overdueSweep.status, 'warning');
  assert.match(overdueSweep.reason, /Full National Sweep Overdue \(7h/);
});

test('classifyScraperHealth scores 24h and 72h catalog collectors against their own cadence thresholds', () => {
  const baseHeartbeat = {
    run_status: 'success',
    records_attempted: 420,
    records_saved: 420,
    records_rejected: 0,
    errors: 0,
    status_reason: 'all_attempted_rows_persisted',
  };

  // 24h tournament-schedule-daemon (healthy <= 1800m, dead > 2880m)
  assert.equal(
    classifyScraperHealth({
      heartbeat: baseHeartbeat,
      heartbeatStaleMinutes: 720,
      dataStaleMinutes: 720,
      healthyMinutes: 1800,
      deadMinutes: 2880,
    }).status,
    'healthy',
  );
  assert.equal(
    classifyScraperHealth({
      heartbeat: baseHeartbeat,
      heartbeatStaleMinutes: 2100,
      dataStaleMinutes: 2100,
      healthyMinutes: 1800,
      deadMinutes: 2880,
    }).status,
    'warning',
  );
  assert.equal(
    classifyScraperHealth({
      heartbeat: baseHeartbeat,
      heartbeatStaleMinutes: 3000,
      dataStaleMinutes: 3000,
      healthyMinutes: 1800,
      deadMinutes: 2880,
    }).status,
    'dead',
  );
});

test('morning PokerAtlas daily tournaments from $5 upward are servable when freshly verified', () => {
  const nowMs = Date.parse('2026-12-06T05:00:00.000Z');
  const validTenDollarMorning = {
    venue_name: 'BestBet Jacksonville',
    tournament_name: 'Morning Early Bird NLH',
    data_quality: 'scraped_verified',
    scrape_source: 'pokeratlas',
    scrape_batch_id: '11111111-2222-4333-8444-555555555555',
    start_time: '8:30 AM',
    buy_in: 10,
    source_url: 'https://www.pokeratlas.com/poker-room/best-bet-jacksonville/tournaments',
    scrape_html_hash: 'a'.repeat(64),
    scrape_timestamp: '2026-12-06T01:00:00.000Z',
    last_scraped: '2026-12-06T01:00:00.000Z',
  };
  assert.equal(isServableDailyTournamentStartTime(validTenDollarMorning, nowMs), true);
  assert.equal(
    isServableDailyTournamentStartTime({ ...validTenDollarMorning, buy_in: 5 }, nowMs),
    true,
  );
  assert.equal(
    isServableDailyTournamentStartTime({ ...validTenDollarMorning, buy_in: 4 }, nowMs),
    false,
  );
});

test('API routes and dashboards enforce multi-slice catalog health, per-daemon cadences, 503 error honesty, and live-game dedup', async () => {
  const [
    publicHealthSrc,
    adminHealthSrc,
    metricsSrc,
    liveGamesSrc,
    horsesIndexSrc,
    dashboardSrc,
    scrapersPanelSrc,
    liveFeedSrc,
  ] = await Promise.all([
    readFile(new URL('../pages/api/poker/scraper-health.js', import.meta.url), 'utf8'),
    readFile(new URL('../pages/api/admin/scraper-health.js', import.meta.url), 'utf8'),
    readFile(new URL('../pages/api/poker/scraper-metrics.js', import.meta.url), 'utf8'),
    readFile(new URL('../pages/api/poker/live-games.js', import.meta.url), 'utf8'),
    readFile(new URL('../pages/horses/index.js', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/poker-near-me/ScraperHealthDashboard.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/horses/ScrapersPanel.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/poker-near-me/LiveGamesFeed.jsx', import.meta.url), 'utf8'),
  ]);

  // 1. Public /api/poker/scraper-health evaluates multi-slice catalog completeness on activeCatalogCount
  // and preserves metric status_reason + structured coverage badges.
  assert.match(publicHealthSrc, /const activeCatalogCount = typeof totalRecords === 'number' \? totalRecords : records;/);
  assert.match(publicHealthSrc, /records < 10 && activeCatalogCount < 10/);
  assert.match(publicHealthSrc, /status_reason: classification\.reason \|\| latestMetric\?\.status_reason \|\| null/);
  assert.match(publicHealthSrc, /coverage: parseScraperStatusReason\(latestMetric\?\.status_reason\)/);

  // 2. Admin /api/admin/scraper-health orders its source scan, probes DAEMON_META directly, and scores
  // 24h / 6h / 72h daemons against their own healthyMinutes/deadMinutes and persisted tables.
  assert.match(adminHealthSrc, /\.order\('cycle_start', \{ ascending: false \}\)\s*\.limit\(1000\)/);
  assert.match(adminHealthSrc, /id: 'tournament-schedule-daemon'[\s\S]*healthyMinutes: 1800,\s*deadMinutes: 2880,\s*dataTable: 'venue_daily_tournaments'/);
  assert.match(adminHealthSrc, /id: 'series-scraper'[\s\S]*healthyMinutes: 420,\s*deadMinutes: 900,\s*dataTable: 'poker_series'/);
  assert.match(adminHealthSrc, /id: 'tour-scraper'[\s\S]*healthyMinutes: 4500,\s*deadMinutes: 8640,\s*dataTable: 'tour_source_registry'/);
  assert.match(adminHealthSrc, /healthyMinutes: daemonHealthyMin,\s*deadMinutes: daemonDeadMin/);

  // 3. /horses bootstraps deadScrapers on mount so the nav badge is truthful before visiting Scrapers tab.
  assert.match(horsesIndexSrc, /authFetch\('\/api\/admin\/scraper-health'\)/);
  assert.match(horsesIndexSrc, /deadScrapers: Number\(scraperSummary\.deadCount \|\| 0\)/);

  // 4. /api/poker/scraper-metrics returns HTTP 503 (never 200) on Supabase query error and includes catalog collectors.
  assert.match(metricsSrc, /res\.status\(503\)\.json\(\{ error: 'Metrics unavailable' \}\)/);
  assert.doesNotMatch(metricsSrc, /res\.status\(200\)\.json\(\{\s*error:\s*'Metrics table may not exist/);
  assert.match(metricsSrc, /tournament_schedule: buildScraperMetricBucket/);
  assert.match(metricsSrc, /series_scraper: buildScraperMetricBucket/);
  assert.match(metricsSrc, /tour_scraper: buildScraperMetricBucket/);

  // 5. /api/poker/live-games rate-limits GET and deduplicates ?active=true by (venue_id, game_type, stakes).
  assert.match(liveGamesSrc, /if \(req\.method === 'GET'\)\s*\{\s*if \(!applyRateLimit\(req, res, LIMITS\.read\)\) return;/);
  assert.match(liveGamesSrc, /function liveGameDedupKey\(g\)/);
  assert.doesNotMatch(liveGamesSrc, /seenVenues\.has\(g\.venue_id\)/);

  // 6. Dashboards and LiveGamesFeed surface coverage pills, Directory Hygiene link, Tour registry stats, and sort controls.
  assert.match(dashboardSrc, /data-testid="directory-hygiene-summary"/);
  assert.match(dashboardSrc, /\/admin\/venue-integrity/);
  assert.match(dashboardSrc, /parseScraperStatusReason/);
  assert.match(scrapersPanelSrc, /parseScraperStatusReason/);
  assert.match(liveFeedSrc, /data-testid="live-games-sort-bar"/);
});
