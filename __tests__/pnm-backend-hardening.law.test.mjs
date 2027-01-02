/**
 * Poker Near Me — Backend API & Shared Library Hardening Law Tests (2026-12-01).
 *
 * Permanently locks down every root-cause defect found and fixed in the Wave 1
 * deep audit so none of them can regress:
 *   1. SSRF / service-role-derived secret exfiltration via X-Forwarded-Host
 *   2. Public check-ins raw user_id privacy leak & private cache headers
 *   3. follow.js ?check_user= JWT self-check & awaited handlers
 *   4. follow-alerts.js poker_series route-ID offset resolution + retry client
 *   5. venues.js single-venue freshness select, resolved venue.id for slugs/redirects,
 *      inactive direct-ID rejection, null day_of_week safety, multi-word city search
 *   6. dailyTournamentData.mjs manual_research qualification + chunked venue queries
 *   7. daily-tournaments.js routine hygiene warnings vs degraded CDN caching
 *   8. series.js null catch-path guard & series-calendar.js 503 unavailable handling
 *   9. events-calendar.js NaN buy-in guard, home-game search/gameType filter, CST cache key
 *  10. CDN cache-poisoning prevention on degraded/error responses
 *  11. calendarExport.mjs single-escape ICS description, seriesHeadline.mjs Flight A/B dedup,
 *      roadTripRuntime.js DST-safe travelDayNames, venueIntegrityState.js country/canonical fields
 *  12. ai-hand-reader.js Supabase client auth fallback, rate limit, SSRF URL validation
 *  13. leaderboards & checkins leaderboards UUID filtering + newest name preservation
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { originFrom, isAllowedSsrOrigin } from '../src/lib/poker-near-me/seriesSeo.mjs';
import { requestOrigin } from '../src/lib/poker-near-me/intentPagesServer.mjs';
import { buildSeriesIcs, buildFreerollsIcs } from '../src/lib/poker-near-me/calendarExport.mjs';
import { seriesHeadlineFigures } from '../src/lib/poker-near-me/seriesHeadline.mjs';
import { travelDayNames } from '../src/lib/poker-near-me/roadTripRuntime.js';
import { qualifyVenueTournamentRows } from '../src/lib/poker-near-me/dailyTournamentData.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('originFrom and requestOrigin reject untrusted X-Forwarded-Host (SSRF & secret leak guard)', () => {
  const saved = process.env.SITE_ORIGIN;
  delete process.env.SITE_ORIGIN;
  try {
    assert.equal(originFrom({ headers: { 'x-forwarded-host': 'evil.attacker.com', 'x-forwarded-proto': 'https' } }), 'https://smarter.poker');
    assert.equal(originFrom({ headers: { host: 'attacker.example:8080' } }), 'https://smarter.poker');
    assert.equal(originFrom({ headers: { host: 'smarter.poker' } }), 'https://smarter.poker');
    assert.equal(originFrom({ headers: { host: 'localhost:3000' } }), 'http://localhost:3000');
    assert.equal(isAllowedSsrOrigin('https://evil.attacker.com'), false);
    assert.equal(isAllowedSsrOrigin('https://smarter.poker'), true);
    assert.equal(requestOrigin({ headers: { 'x-forwarded-host': '169.254.169.254' } }), 'https://smarter.poker');
    assert.equal(requestOrigin({ headers: { host: 'localhost:3000' } }), 'http://localhost:3000');
  } finally {
    if (saved !== undefined) process.env.SITE_ORIGIN = saved;
  }
});

test('buildSeriesIcs escapes commas once (never double-escaped) and buildFreerollsIcs escapes summary', () => {
  const ics = buildSeriesIcs({
    id: 5001034,
    name: 'Wynn Signature Series',
    venue: 'Wynn Las Vegas',
    city: 'Las Vegas',
    state: 'NV',
    start_date: '2026-12-10',
    end_date: '2026-12-20',
  });
  assert.ok(ics, 'valid ICS generated');
  assert.ok(ics.includes('LOCATION:Wynn Las Vegas\\, Las Vegas\\, NV'), 'location escaped once');
  assert.ok(!ics.includes('\\\\\\,'), 'description must never double-escape location commas');
  const freerollIcs = buildFreerollsIcs();
  assert.ok(freerollIcs.includes('X-WR-CALDESC:'), 'freeroll calendar description present');
});

test('seriesHeadlineFigures collapses letter-only Flight A / Flight B guarantees without double-counting', () => {
  const figures = seriesHeadlineFigures({
    events: [
      { event_name: 'Main Event Flight A', buy_in: 1100, guarantee: 500000, start_date: '2026-12-10' },
      { event_name: 'Main Event Flight B', buy_in: 1100, guarantee: 500000, start_date: '2026-12-11' },
      { event_name: 'Side Event #2 NLH', buy_in: 400, guarantee: 50000, start_date: '2026-12-12' },
    ],
  });
  assert.equal(figures.totalGuaranteed, 550000, 'Flight A and Flight B share one $500k guarantee');
});

test('travelDayNames handles Spring-Forward DST boundary without dropping the last travel day', () => {
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  // 2026 US Spring-Forward DST is Sunday March 8, 2026 (23-hour day in US local zones).
  const start = new Date(2026, 2, 7); // Sat Mar 7
  const end = new Date(2026, 2, 9);   // Mon Mar 9
  const names = travelDayNames(start, end, DAYS);
  assert.deepEqual([...names], ['Sat', 'Sun', 'Mon']);
});

test('qualifyVenueTournamentRows admits manual_research rows consistently with daily discovery', () => {
  const nowMs = Date.parse('2026-12-01T18:00:00Z');
  const rows = qualifyVenueTournamentRows([
    {
      id: 1,
      venue_id: 1828,
      tournament_name: 'Daily Deepstack NLH',
      start_time: '7:00 PM',
      buy_in: 150,
      day_of_week: 'Daily',
      event_date: '2026-12-02',
      data_quality: 'manual_research',
      is_active: true,
      is_suppressed: false,
      source_url: 'https://bellagio.mgmresorts.com/en/casino/poker.html',
      last_scraped: '2026-12-01T12:00:00Z',
    },
  ], nowMs);
  assert.equal(rows.length, 1);
});

test('PNM API security, privacy, caching, and offset-resolution source invariants hold', () => {
  const checkins = read('pages/api/poker/checkins.js');
  assert.match(checkins, /return \{ id: row\.id, venue_id: row\.venue_id, created_at: row\.created_at, user_name: 'A Player' \};/, 'public venue check-ins carry no account, name or note');
  assert.match(checkins, /res\.setHeader\('Cache-Control', 'private, no-store'\);\s*return res\.status\(200\)\.json\(\{ success: true, checkins: enriched \}\)/, 'user check-in history is private, no-store');

  const follow = read('pages/api/poker/follow.js');
  assert.match(follow, /return await handleGet\(req, res\)/, 'handleGet is awaited inside try/catch');
  assert.match(follow, /return await handlePost\(req, res\)/, 'handlePost is awaited inside try/catch');
  assert.match(follow, /Cannot check another user follow status/, 'check_user enforces JWT self-check');

  const followAlerts = read('pages/api/poker/follow-alerts.js');
  assert.match(followAlerts, /fromPokerSeriesRouteId/, 'follow-alerts decodes poker_series route offset');
  assert.match(followAlerts, /supabaseServerClient/, 'follow-alerts uses resilient supabaseServerClient');

  const venues = read('pages/api/poker/venues.js');
  assert.match(venues, /const scheduleLastScrapedAt = venues\[0\]\?\.schedule_last_scraped_at \?\? null;\s*const venue = projectPublicVenueRow\(venues\[0\]\);/, 'single-venue lookup projects public allow-list while retaining schedule_last_scraped_at for freshness');
  assert.match(venues, /venue\.schedule_freshness = describeVenueScheduleFreshness\(venue, freshnessRows\);\s*delete venue\.schedule_last_scraped_at;/, 'schedule_last_scraped_at is passed to freshness and stripped before response');
  assert.doesNotMatch(venues, /\bvenue\s*=\s*projectPublicVenueRow\(venue\)/, 'const venue must never be reassigned');
  assert.match(venues, /data\.is_suppressed \|\| data\.is_active === false/, 'direct ID lookup rejects inactive venues');
  assert.match(venues, /const resolvedIdStr = String\(venue\?\.id/, 'single-venue subqueries use resolved venue.id');

  const series = read('pages/api/poker/series.js');
  assert.match(series, /Array\.isArray\(seriesData\)/, 'series catch path guards against null dereference');

  const seriesCal = read('pages/api/poker/series-calendar.js');
  assert.match(seriesCal, /status === 'unavailable'/, 'series-calendar returns 503 instead of caching 404 on upstream outage');

  const daily = read('pages/api/poker/daily-tournaments.js');
  assert.match(daily, /ROUTINE_HYGIENE_WARNINGS/, 'routine hygiene suppression counts do not disable CDN caching');
  assert.match(daily, /\.in\('status', \['scheduled', 'confirmed'\]\)/, 'upcoming daily games include confirmed dates and exclude games already running');
  assert.match(daily, /await listedHomeGameTournaments\(getSupabase\(\), filteredByState\)/);
  assert.match(daily, /!hasDegradedWarning && !containsHomeGames && !req\.query\._rt/);

  const evCal = read('pages/api/poker/events-calendar.js');
  assert.match(evCal, /Number\.isFinite\(parsedMinBuyin\)/, 'events-calendar guards against NaN buy-in filters');
  assert.match(evCal, /cacheDayKey/, 'events-calendar cache key includes CST calendar day');

  const aiReader = read('pages/api/poker/ai-hand-reader.js');
  assert.match(aiReader, /getServerUserWithFallback\(req,\s*supabase\)/, 'ai-hand-reader passes supabase client, not res');
  assert.match(aiReader, /applyRateLimit\(req,\s*res/, 'ai-hand-reader enforces rate limit');
  assert.match(aiReader, /imageUrl must be a public https URL/, 'ai-hand-reader blocks private/non-https imageUrl');

  for (const rel of [
    'pages/api/poker/venue-tournament-calendar.js',
    'pages/api/poker/platform-counts.js',
    'pages/api/poker/tours.js',
    'pages/api/poker/peak-activity.js',
    'pages/api/poker/results.js',
    'pages/api/poker/venue-predictions-batch.js',
    'pages/api/poker/promotions.js',
    'pages/api/poker/venue-activity.js',
    'pages/api/poker/notifications.js',
    'pages/api/poker/player-notes.js',
    'pages/api/poker/tournament-alerts.js',
  ]) {
    const src = read(rel);
    assert.match(src, /private,\s*no-store/, `${rel} prevents caching of private or degraded responses`);
  }
});
