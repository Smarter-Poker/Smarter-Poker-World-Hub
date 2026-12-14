/**
 * Phase 15: World Hub Edge Caching Precision, Wide-Column SELECT * Slimming,
 * and Background-Tab Polling / Immutable Storage Regression Guard
 *
 * Verifies:
 *  1. `vercel.json` is valid JSON with zero duplicate header sources:
 *     - `/api/ai/venues`, `/api/ai/venues/:id`, and `/api/ai/series` sit AFTER
 *       `/api/ai/:path*` (and `/api/(.*)`) with 1-hour edge caching
 *       (`public, s-maxage=3600, stale-while-revalidate=86400`) and cleared
 *       `Pragma` and `Expires` headers.
 *     - `/api/poker/events-calendar` sits AFTER `/api/(.*)` and carries
 *       `missing: [{ type: 'query', key: '_rt' }]` so real-time cache-bust
 *       requests never get overridden to public cache.
 *     - `/api/calendar/daily-tournaments.ics` and `/api/calendar/series-2027.ics`
 *       sit AFTER `/api/(.*)` with public CDN caching and cleared `Pragma`/`Expires`.
 *     - Auth, club-arena, commerce, account, and `/api/poker/venue-predictions-batch`
 *       are never publicly cached in `vercel.json`.
 *  2. `pages/api/poker/tour-schedule.js` removes `.select('*')` on both
 *     `tour_stop_events` and `tour_event_details` with live-schema-verified
 *     explicit projections preserving every downstream and provenance column.
 *  3. `pages/api/poker/series.js` removes `.select('*')` on `tournament_series`,
 *     `poker_series`, and `poker_events` while preserving all enrichment, PDF,
 *     freshness, and provenance fields.
 *  4. `pages/api/geeves/ask.js` removes `.select('*')` on `geeves_knowledge_cache`
 *     in favor of explicit `id, answer, times_served, avg_rating` lookup and
 *     `id`-only insert projection (matching `pages/api/geeves/chat.js`).
 *  5. Already-landed background-tab polling guards and immutable-path
 *     `cacheControl: '31536000'` storage uploads remain intact without regression.
 *
 * Zero node_modules dependencies so CHECK 8 runs this suite without npm ci.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractArrayConstant(src, constName) {
  const re = new RegExp(`const\\s+${constName}\\s*=\\s*\\[([\\s\\S]*?)\\]\\.join\\(\\s*['"],\\s*['"]\\s*\\)`);
  const match = src.match(re);
  assert.ok(match, `Expected array-joined constant ${constName}`);
  return [...match[1].matchAll(/['"]([a-z0-9_]+)['"]/gi)].map((m) => m[1]);
}

test('vercel.json adds Phase 15 AI/ICS edge cache overrides and _rt guard safely', () => {
  const vercel = JSON.parse(read('vercel.json'));
  const headers = vercel.headers || [];
  assert.ok(Array.isArray(headers) && headers.length > 0, 'vercel.json must define headers array');

  // Zero duplicate header sources
  const seen = new Set();
  const duplicates = [];
  for (const entry of headers) {
    if (seen.has(entry.source)) duplicates.push(entry.source);
    seen.add(entry.source);
  }
  assert.deepEqual(duplicates, [], `vercel.json has duplicate header source(s): ${duplicates.join(', ')}`);

  const cacheOf = (entry) => (entry?.headers || []).find((h) => h.key === 'Cache-Control')?.value || '';
  const hasBlank = (entry, key) => (entry?.headers || []).some((h) => h.key === key && h.value === '');

  const apiBlanketIdx = headers.findIndex((e) => e.source === '/api/(.*)');
  assert.ok(apiBlanketIdx >= 0, 'vercel.json must retain /api/(.*) blanket no-store rule');

  // /api/ai/venues, /api/ai/venues/:id, /api/ai/series, and /api/ai/series/us-calendar must sit AFTER /api/ai/:path*
  const aiWildcardIdx = headers.findIndex((e) => e.source === '/api/ai/:path*');
  assert.ok(aiWildcardIdx > apiBlanketIdx, '/api/ai/:path* must sit AFTER /api/(.*)');

  for (const source of ['/api/ai/venues', '/api/ai/venues/:id', '/api/ai/series']) {
    const idx = headers.findIndex((e) => e.source === source);
    assert.ok(idx > aiWildcardIdx, `${source} must sit AFTER /api/ai/:path* so 1h TTL is not clobbered to 5m`);
    assert.equal(
      cacheOf(headers[idx]),
      'public, s-maxage=3600, stale-while-revalidate=86400',
      `${source} must set 1h s-maxage and 24h stale-while-revalidate`,
    );
    assert.ok(hasBlank(headers[idx], 'Pragma'), `${source} must clear Pragma`);
    assert.ok(hasBlank(headers[idx], 'Expires'), `${source} must clear Expires`);
  }

  const aiUsCalendarIdx = headers.findIndex((e) => e.source === '/api/ai/series/us-calendar');
  assert.ok(
    aiUsCalendarIdx > aiWildcardIdx,
    '/api/ai/series/us-calendar must sit AFTER /api/ai/:path* so its 1h TTL is not clobbered to 5m',
  );
  assert.equal(
    cacheOf(headers[aiUsCalendarIdx]),
    'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400',
    '/api/ai/series/us-calendar must match handler Cache-Control (10m browser, 1h s-maxage, 24h SWR)',
  );
  assert.ok(hasBlank(headers[aiUsCalendarIdx], 'Pragma'), '/api/ai/series/us-calendar must clear Pragma');
  assert.ok(hasBlank(headers[aiUsCalendarIdx], 'Expires'), '/api/ai/series/us-calendar must clear Expires');
  assert.match(
    read('pages/api/ai/series/us-calendar.js'),
    /res\.setHeader\('Cache-Control',\s*'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400'\)/,
    'pages/api/ai/series/us-calendar.js must remain in sync with vercel.json Cache-Control',
  );

  // /api/poker/events-calendar must bypass public CDN cache when ?_rt is present
  const eventsCalIdx = headers.findIndex((e) => e.source === '/api/poker/events-calendar');
  assert.ok(eventsCalIdx > apiBlanketIdx, '/api/poker/events-calendar must sit AFTER /api/(.*)');
  assert.deepEqual(
    headers[eventsCalIdx].missing,
    [{ type: 'query', key: '_rt' }],
    '/api/poker/events-calendar must carry missing _rt query guard',
  );
  assert.match(cacheOf(headers[eventsCalIdx]), /^public,\s.*s-maxage=300/);
  assert.ok(hasBlank(headers[eventsCalIdx], 'Pragma'));
  assert.ok(hasBlank(headers[eventsCalIdx], 'Expires'));

  // /api/poker/activity must bypass public CDN cache when ?feed, Authorization, or x-admin-secret is present
  const activityIdx = headers.findIndex((e) => e.source === '/api/poker/activity');
  assert.ok(activityIdx > apiBlanketIdx, '/api/poker/activity must sit AFTER /api/(.*)');
  assert.deepEqual(
    headers[activityIdx].missing,
    [
      { type: 'query', key: 'feed' },
      { type: 'header', key: 'authorization' },
      { type: 'header', key: 'x-admin-secret' },
    ],
    '/api/poker/activity must carry missing guards for query:feed, header:authorization, and header:x-admin-secret',
  );
  assert.equal(
    cacheOf(headers[activityIdx]),
    'public, s-maxage=60, stale-while-revalidate=300',
    '/api/poker/activity must preserve public CDN caching for anonymous public page activity reads',
  );
  assert.ok(hasBlank(headers[activityIdx], 'Pragma'));
  assert.ok(hasBlank(headers[activityIdx], 'Expires'));

  // Newly added public GET-only .ics calendar feeds must be un-clobbered after /api/(.*)
  const expectedIcs = {
    '/api/calendar/daily-tournaments.ics': 'public, max-age=1800, s-maxage=3600, stale-while-revalidate=86400',
    '/api/calendar/series-2027.ics': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
  };
  for (const [source, expectedCc] of Object.entries(expectedIcs)) {
    const idx = headers.findIndex((e) => e.source === source);
    assert.ok(idx > apiBlanketIdx, `${source} must sit AFTER /api/(.*)`);
    assert.equal(cacheOf(headers[idx]), expectedCc, `${source} must match handler Cache-Control`);
    assert.ok(hasBlank(headers[idx], 'Pragma'), `${source} must clear Pragma`);
    assert.ok(hasBlank(headers[idx], 'Expires'), `${source} must clear Expires`);
  }

  // Forbidden routes stay uncached in vercel.json
  const forbidden = /\/api\/auth\/|order-ledger|checkout|cart|diamond|vip|club-arena|fulfillment|wishlist|user\/|venue-predictions-batch/;
  for (const entry of headers) {
    if (!String(entry.source).startsWith('/api/')) continue;
    if (!cacheOf(entry).startsWith('public')) continue;
    assert.doesNotMatch(entry.source, forbidden, `${entry.source} must never be publicly cached in vercel.json`);
  }
});

test('pages/api/poker/tour-schedule.js eliminates select("*") on tour_stop_events and tour_event_details', () => {
  const src = read('pages/api/poker/tour-schedule.js');
  assert.doesNotMatch(src, /\.select\(\s*['"`]\*['"`]\s*\)/, 'tour-schedule.js must not use .select("*")');

  const stopCols = extractArrayConstant(src, 'TOUR_STOP_EVENTS_SELECT');
  for (const col of [
    'id',
    'tour_code',
    'stop_name',
    'stop_venue',
    'stop_city',
    'stop_state',
    'stop_start_date',
    'stop_end_date',
    'event_number',
    'event_name',
    'game_type',
    'buy_in',
    'entry_fee',
    'guarantee',
    'starting_chips',
    'blind_levels_min',
    'late_reg_levels',
    'start_date',
    'start_time',
    'is_main_event',
    'is_multi_day',
    're_entry',
    'is_high_roller',
    'is_ladies_event',
    'is_seniors_event',
    'day_1_flights',
    'notes',
    'source_url',
    'scrape_url',
    'scrape_html_hash',
    'scrape_timestamp',
    'scrape_script',
    'data_quality',
  ]) {
    assert.ok(stopCols.includes(col), `TOUR_STOP_EVENTS_SELECT must include "${col}"`);
  }
  for (const excluded of ['scrape_byte_count', 'created_at', 'updated_at', 'late_registration']) {
    assert.ok(!stopCols.includes(excluded), `TOUR_STOP_EVENTS_SELECT must not include "${excluded}"`);
  }

  const detailCols = extractArrayConstant(src, 'TOUR_EVENT_DETAILS_SELECT');
  for (const col of [
    'id',
    'tour_code',
    'series_name',
    'event_number',
    'event_number_raw',
    'event_name',
    'game_type',
    'event_type',
    'buy_in',
    'guaranteed',
    'start_date',
    'event_date',
    'start_time',
    'reg_open_time',
    'starting_chips',
    'starting_stack',
    'levels',
    'pdf_source_url',
    'source_url',
    'scrape_html_hash',
    'scrape_timestamp',
    'scraped_at',
    'data_quality',
  ]) {
    assert.ok(detailCols.includes(col), `TOUR_EVENT_DETAILS_SELECT must include "${col}"`);
  }
  assert.ok(!detailCols.includes('flags'), 'TOUR_EVENT_DETAILS_SELECT must omit unused JSONB flags column');

  assert.match(src, /\.from\('tour_stop_events'\)\s*\.select\(TOUR_STOP_EVENTS_SELECT\)/);
  assert.match(src, /\.from\('tour_event_details'\)\s*\.select\(TOUR_EVENT_DETAILS_SELECT\)/);
  assert.match(src, /res\.setHeader\('Cache-Control',\s*'public, s-maxage=300, stale-while-revalidate=600'\)/);
});

test('pages/api/poker/series.js eliminates select("*") on tournament_series, poker_series, and poker_events', () => {
  const src = read('pages/api/poker/series.js');
  assert.doesNotMatch(src, /\.select\(\s*['"`]\*['"`]\s*\)/, 'series.js must not use .select("*")');
  assert.doesNotMatch(src, /includeEvents\s*\?\s*['"`]\*['"`]/, 'series.js must not use wildcard select for poker_events');

  const tsCols = extractArrayConstant(src, 'TOURNAMENT_SERIES_SELECT');
  for (const col of [
    'id',
    'name',
    'short_name',
    'location',
    'start_date',
    'end_date',
    'main_event_buyin',
    'main_event_guaranteed',
    'total_events',
    'series_type',
    'is_featured',
    'venue_name',
    'website',
    'scrape_url',
    'last_scraped',
    'events_count',
    'series_uid',
    'tour_code',
    'venue',
    'city',
    'state',
    'source_url',
    'last_scraped_at',
    'data_quality',
    'scrape_html_hash',
    'scrape_timestamp',
    'scrape_confidence',
    'scrape_batch_id',
    'is_suppressed',
  ]) {
    assert.ok(tsCols.includes(col), `TOURNAMENT_SERIES_SELECT must include "${col}"`);
  }
  assert.ok(!tsCols.includes('scrape_status'), 'TOURNAMENT_SERIES_SELECT must omit scrape_status');

  const psCols = extractArrayConstant(src, 'POKER_SERIES_SELECT');
  for (const col of [
    'id',
    'series_uid',
    'series_name',
    'short_name',
    'tour',
    'tour_code',
    'tier',
    'series_type',
    'venue_name',
    'venue_id',
    'city',
    'state',
    'start_date',
    'end_date',
    'total_events',
    'events_count',
    'event_count',
    'buy_in_min',
    'buy_in_max',
    'total_guaranteed',
    'main_event_buyin',
    'main_event_guaranteed',
    'source_url',
    'scrape_url',
    'website',
    'schedule_pdf_url',
    'structure_pdf_url',
    'is_featured',
    'logo_url',
    'last_scraped',
    'scrape_timestamp',
    'updated_at',
    'data_quality',
    'scrape_html_hash',
    'scrape_confidence',
    'scrape_batch_id',
    'is_suppressed',
  ]) {
    assert.ok(psCols.includes(col), `POKER_SERIES_SELECT must include "${col}"`);
  }
  for (const excluded of ['scrape_status', 'events_scraped', 'created_at', 'name', 'venue']) {
    assert.ok(!psCols.includes(excluded), `POKER_SERIES_SELECT must not include "${excluded}"`);
  }

  const evtCols = extractArrayConstant(src, 'POKER_EVENTS_FULL_SELECT');
  for (const col of [
    'id',
    'series_uid',
    'event_name',
    'event_number',
    'buy_in',
    'guarantee',
    'start_date',
    'start_time',
    'game_type',
    'starting_stack',
    'blind_levels',
    'level_duration_minutes',
    'late_reg_levels',
    'structure_sheet_url',
    'bounty_amount',
    'rebuy_addon',
    'venue_name',
  ]) {
    assert.ok(evtCols.includes(col), `POKER_EVENTS_FULL_SELECT must include "${col}"`);
  }
  for (const excluded of ['flags', 'scrape_html_hash', 'scrape_completeness_score', 'best_scrape_url', 'parent_tournament_id']) {
    assert.ok(!evtCols.includes(excluded), `POKER_EVENTS_FULL_SELECT must omit internal column "${excluded}"`);
  }

  assert.equal((src.match(/\.select\(TOURNAMENT_SERIES_SELECT\)/g) || []).length, 2);
  assert.equal((src.match(/\.select\(POKER_SERIES_SELECT\)/g) || []).length, 3);
  assert.match(src, /\.select\(includeEvents \? POKER_EVENTS_FULL_SELECT : 'id, series_uid, event_name, venue_name, start_date'\)/);
});

test('pages/api/geeves/ask.js uses explicit projection on geeves_knowledge_cache', () => {
  const src = read('pages/api/geeves/ask.js');
  assert.doesNotMatch(src, /\.select\(\s*['"`]\*['"`]\s*\)/, 'geeves/ask.js must not use .select("*")');
  assert.match(
    src,
    /const GEEVES_CACHE_SELECT = 'id, answer, times_served, avg_rating'/,
    'geeves/ask.js must define explicit GEEVES_CACHE_SELECT matching geeves/chat.js',
  );
  assert.match(
    src,
    /\.from\('geeves_knowledge_cache'\)\s*\.select\(GEEVES_CACHE_SELECT\)/,
    'checkExactCache must use GEEVES_CACHE_SELECT',
  );
  assert.match(
    src,
    /\.select\('id'\)\s*\.maybeSingle\(\)/,
    'saveToCache must project only id on insert',
  );
});

test('pages/api/poker/activity.js gates Cache-Control on feed/authorization/x-admin-secret and eliminates select("*")', () => {
  const src = read('pages/api/poker/activity.js');
  assert.doesNotMatch(
    src,
    /if\s*\(\s*req\.method === 'GET'\s*\)\s*\{\s*res\.setHeader\('Cache-Control',\s*'public,/,
    'activity.js must not unconditionally set public Cache-Control on every GET request',
  );
  assert.match(
    src,
    /if\s*\(req\.method === 'GET' && !hasFeedParam && !req\.headers\?\.authorization && !req\.headers\?\.\['x-admin-secret'\]\)\s*\{\s*res\.setHeader\('Cache-Control',\s*'public, s-maxage=60, stale-while-revalidate=300'\);\s*\}\s*else\s*\{\s*res\.setHeader\('Cache-Control',\s*'private, no-store'\);\s*\}/,
    'activity.js must gate public Cache-Control on !hasFeedParam && !req.headers?.authorization && !req.headers?.["x-admin-secret"] and emit private, no-store otherwise',
  );
  assert.match(
    src,
    /const hasFeedParam = Boolean\(req\.query\?\.feed\) \|\| Boolean\(req\.query && Object\.prototype\.hasOwnProperty\.call\(req\.query, 'feed'\)\)/,
    'activity.js must treat any feed query param presence as personalized / non-public',
  );

  assert.doesNotMatch(src, /\.select\(\s*['"`]\*['"`]\s*\)/, 'activity.js must not use .select("*")');
  assert.doesNotMatch(src, /\.select\(\s*\)/, 'activity.js must not use bare .select() wildcard projection');

  const cols = extractArrayConstant(src, 'PAGE_ACTIVITY_SELECT');
  assert.deepEqual(
    cols,
    ['id', 'page_type', 'page_id', 'user_id', 'content', 'activity_type', 'created_at', 'likes_count'],
    'PAGE_ACTIVITY_SELECT must enumerate the exact 8 verified columns of public.page_activity',
  );
  assert.equal(
    (src.match(/\.select\(PAGE_ACTIVITY_SELECT\)/g) || []).length,
    3,
    'activity.js must use PAGE_ACTIVITY_SELECT on all 3 page_activity queries (POST insert, GET feed, GET page activity)',
  );
});

test('verified client pollers and immutable storage uploads remain guarded on main', () => {
  const guardedPollers = [
    'pages/hub/messenger.js',
    'src/components/social/PublicGameBoard.jsx',
    'src/components/social/ClubPageDashboard.jsx',
    'src/components/poker/BBJTicker.jsx',
    'pages/club/[id].js',
  ];
  for (const rel of guardedPollers) {
    const src = read(rel);
    assert.match(src, /document\.visibilityState === 'hidden'|document\.hidden/, `${rel} must retain background-tab polling guard`);
    assert.match(src, /visibilitychange/, `${rel} must retain visibilitychange listener`);
  }

  const immutableUploads = [
    'pages/api/social/upload.js',
    'pages/api/trivia/render-gto-panel.js',
    'src/components/social/LiveStreamViewer.jsx',
    'src/components/social/MediaLibrary.js',
    'src/components/social/GoLiveModal.jsx',
    'src/components/social/ScheduleLiveModal.jsx',
    'src/components/sandbox/SandboxComponents.jsx',
    'src/lib/bankroll/receiptStorage.js',
  ];
  for (const rel of immutableUploads) {
    const src = read(rel);
    assert.match(src, /cacheControl:\s*'31536000'/, `${rel} must retain cacheControl: '31536000' on immutable upload`);
  }
});
