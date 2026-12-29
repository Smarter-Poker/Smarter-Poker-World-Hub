/**
 * Phase-6 World Hub Commander Discovery & Live Alert Trigger Law Tests (LAW-RC71 through LAW-RC72)
 *
 *   LAW-RC71 (P6-25): Active Published Tournament Series on `/clubs/[slug]` & `/sitemap-venues.xml`
 *   LAW-RC72 (P6-26): Live Event Trigger Evaluator for `commander_game_start_alerts` + Strict RG Suppression
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

import {
  DEFAULT_ALERT_COOLDOWN_MS,
  evaluateGameStartAlerts,
} from '../src/lib/commander/gameAlertEvaluator.mjs';
import { buildClubSeriesSitemapUrls } from '../src/lib/seo/buildClubMicrositeUrls.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const readSrc = (rel) => readFileSync(join(ROOT, rel), 'utf8');

// ---------------------------------------------------------------------------
// LAW-RC71 — P6-25: Active Published Tournament Series on `/clubs/[slug]` & `/sitemap-venues.xml`
// ---------------------------------------------------------------------------
test('LAW-RC71: buildClubSeriesSitemapUrls emits /clubs/<slug>/series/<id> only for published series at eligible venues', async () => {
  const entries = await buildClubSeriesSitemapUrls({
    series: [
      {
        id: '11111111-2222-4333-8444-555555555555',
        venue_id: 1828,
        slug: 'spring-festival-2026',
        is_published: true,
        updated_at: '2026-12-28T12:00:00Z',
        metadata: { status: 'published' },
      },
      {
        id: '22222222-3333-4444-8555-666666666666',
        venue_id: 1828,
        slug: 'draft-series',
        is_published: false,
        metadata: { status: 'draft' },
      },
      {
        id: '33333333-4444-4555-8666-777777777777',
        venue_id: 1828,
        slug: 'cancelled-series',
        is_published: true,
        metadata: { status: 'cancelled' },
      },
      {
        id: '44444444-5555-4666-8777-888888888888',
        venue_id: 9999,
        slug: 'suppressed-venue-series',
        is_published: true,
        metadata: { status: 'published' },
      },
    ],
    venues: [
      {
        id: 1828,
        name: 'The Lodge Card Club',
        slug: 'lodge-card-club',
        city: 'Round Rock',
        state: 'TX',
        venue_type: 'poker_club',
        is_active: true,
        is_sandbox: false,
        is_suppressed: false,
        canonical_venue_id: null,
      },
      {
        id: 9999,
        name: 'Suppressed Room',
        slug: 'suppressed-room',
        venue_type: 'poker_club',
        is_active: true,
        is_suppressed: true,
      },
    ],
  });

  assert.equal(entries.length, 1);
  assert.equal(
    entries[0].path,
    '/clubs/1828-lodge-card-club/series/11111111-2222-4333-8444-555555555555'
  );
  assert.equal(entries[0].lastmod, '2026-12-28T12:00:00Z');
  assert.equal(entries[0].changefreq, 'daily');
});

test('LAW-RC71: /clubs/[slug] wires Featured Tournament Series card strip and /sitemap-venues.xml indexes published series', () => {
  const clubPageSrc = readSrc('pages/clubs/[slug].js');
  const sitemapSrc = readSrc('pages/sitemap-venues.xml.js');
  const builderSrc = readSrc('src/lib/seo/buildClubMicrositeUrls.mjs');

  // /clubs/[slug] fetches active published series bounded to 6 and renders card strip
  assert.ok(clubPageSrc.includes("from('commander_tournament_series')"));
  assert.ok(clubPageSrc.includes(".eq('is_published', true)"));
  assert.ok(clubPageSrc.includes(".gte('end_date', todayIsoDate)"));
  assert.ok(clubPageSrc.includes('.limit(6)'));
  assert.ok(clubPageSrc.includes('Featured Tournament Series'));
  assert.ok(clubPageSrc.includes('/series/${encodeURIComponent(String(series.id))}'));
  assert.ok(clubPageSrc.includes('usePrefersReducedMotion'));
  assert.doesNotMatch(clubPageSrc, /window\.matchMedia/);

  // /sitemap-venues.xml wires buildClubSeriesSitemapUrls and X-Content-Type-Options: nosniff
  assert.ok(sitemapSrc.includes('buildClubSeriesSitemapUrls'));
  assert.ok(sitemapSrc.includes("X-Content-Type-Options', 'nosniff'"));
  assert.ok(builderSrc.includes("from('commander_tournament_series')"));
  assert.ok(builderSrc.includes('in-list: bounded'));
});

// ---------------------------------------------------------------------------
// LAW-RC72 — P6-26: Live Event Trigger Evaluator + Strict RG Suppression & 6h Cooldown
// ---------------------------------------------------------------------------
test('LAW-RC72: evaluateGameStartAlerts matches game_start threshold, mutual_friend_seated, RG suppression, and 6h cooldown', () => {
  const nowMs = Date.parse('2026-12-29T00:00:00Z');
  const twoHoursAgoIso = new Date(nowMs - 2 * 3600 * 1000).toISOString();
  const sevenHoursAgoIso = new Date(nowMs - 7 * 3600 * 1000).toISOString();

  assert.equal(DEFAULT_ALERT_COOLDOWN_MS, 6 * 3600 * 1000);

  const result = evaluateGameStartAlerts({
    nowMs,
    cooldownMs: DEFAULT_ALERT_COOLDOWN_MS,
    excludedUserIds: new Set(['user-rg-blocked']),
    excludedVenuesByUser: new Map([['user-venue-rg', new Set(['1828'])]]),
    liveGames: [
      {
        id: 'game-1',
        venue_id: 1828,
        game_type: 'NLH',
        stakes: '$2/$5',
        status: 'running',
        current_players: 6,
      },
      {
        id: 'game-2',
        venue_id: 1828,
        game_type: 'PLO',
        stakes: '$5/$10',
        status: 'running',
        current_players: 2,
      },
      {
        id: 'game-3',
        venue_id: 1828,
        game_type: 'NLH',
        stakes: '$1/$3',
        status: 'closed',
        current_players: 9,
      },
    ],
    seatedFriendsByVenue: {
      '1828': new Set(['friend-seated-1']),
    },
    alerts: [
      // 1. Eligible game_start meeting min_players=5 (6 seated, normalized stakes '2/5' == '$2/$5')
      {
        id: 'alert-game-ok',
        user_id: 'user-1',
        venue_id: 1828,
        alert_kind: 'game_start',
        game_type: 'nlh',
        stakes: '2/5',
        min_players: 5,
        is_active: true,
        last_triggered_at: sevenHoursAgoIso,
      },
      // 2. Below min_players threshold (2 < 4) -> must NOT trigger
      {
        id: 'alert-game-below-min',
        user_id: 'user-2',
        venue_id: 1828,
        alert_kind: 'game_start',
        game_type: 'PLO',
        stakes: '5/10',
        min_players: 4,
        is_active: true,
        last_triggered_at: null,
      },
      // 3. Closed game -> must NOT trigger
      {
        id: 'alert-game-closed',
        user_id: 'user-3',
        venue_id: 1828,
        alert_kind: 'game_start',
        game_type: 'NLH',
        stakes: '1/3',
        min_players: 3,
        is_active: true,
        last_triggered_at: null,
      },
      // 4. Within 6h cooldown (2h ago) -> must NOT trigger
      {
        id: 'alert-cooldown',
        user_id: 'user-4',
        venue_id: 1828,
        alert_kind: 'game_start',
        game_type: 'NLH',
        stakes: '2/5',
        min_players: 4,
        is_active: true,
        last_triggered_at: twoHoursAgoIso,
      },
      // 5. Globally RG self-excluded -> strictly suppressed
      {
        id: 'alert-rg-global',
        user_id: 'user-rg-blocked',
        venue_id: 1828,
        alert_kind: 'game_start',
        game_type: 'NLH',
        stakes: '2/5',
        min_players: 4,
        is_active: true,
        last_triggered_at: null,
      },
      // 6. Venue RG self-excluded -> strictly suppressed
      {
        id: 'alert-rg-venue',
        user_id: 'user-venue-rg',
        venue_id: 1828,
        alert_kind: 'mutual_friend_seated',
        friend_user_id: 'friend-seated-1',
        is_active: true,
        last_triggered_at: null,
      },
      // 7. Eligible mutual_friend_seated -> triggers
      {
        id: 'alert-friend-ok',
        user_id: 'user-5',
        venue_id: 1828,
        alert_kind: 'mutual_friend_seated',
        friend_user_id: 'friend-seated-1',
        is_active: true,
        last_triggered_at: null,
      },
      // 8. Mutual friend NOT seated -> must NOT trigger
      {
        id: 'alert-friend-absent',
        user_id: 'user-6',
        venue_id: 1828,
        alert_kind: 'mutual_friend_seated',
        friend_user_id: 'friend-not-seated',
        is_active: true,
        last_triggered_at: null,
      },
    ],
  });

  assert.deepEqual(
    result.triggered.map((t) => t.alert_id),
    ['alert-game-ok', 'alert-friend-ok']
  );
  assert.equal(result.triggered[0].alert_kind, 'game_start');
  assert.equal(result.triggered[0].seated_count, 6);
  assert.equal(result.triggered[1].alert_kind, 'mutual_friend_seated');
  assert.equal(result.triggered[1].friend_user_id, 'friend-seated-1');
  assert.equal(result.stats.suppressedRgCount, 2);
  assert.equal(result.stats.skippedCooldownCount, 1);
  assert.equal(result.stats.triggeredCount, 2);
});

test('LAW-RC72: /api/internal/commander-evaluate-game-alerts enforces POST, auth, private no-store, rate-limit sizing, and zero PII', () => {
  const apiSrc = readSrc('pages/api/internal/commander-evaluate-game-alerts.js');
  const limitSizing = JSON.parse(readSrc('docs/rate-limits/limit-sizing.json'));

  assert.ok(apiSrc.includes("Cache-Control', 'private, no-store'"));
  assert.ok(apiSrc.includes("req.method !== 'POST'"));
  assert.ok(apiSrc.includes('validateCronAuth'));
  assert.ok(apiSrc.includes('verifyProbeTicket'));
  assert.ok(apiSrc.includes("x-probe-ticket"));
  assert.ok(apiSrc.includes('SUPABASE_JWT_SECRET'));
  assert.ok(apiSrc.includes('applyRateLimit(req, res, LIMITS.write)'));
  assert.ok(apiSrc.includes("from('commander_game_start_alerts')"));
  assert.ok(apiSrc.includes("from('commander_games')"));
  assert.ok(apiSrc.includes("from('commander_self_exclusions')"));
  assert.ok(apiSrc.includes('evaluateGameStartAlerts'));
  assert.ok(apiSrc.includes('.limit(500)'));
  assert.ok(apiSrc.includes('in-list: bounded'));
  assert.doesNotMatch(apiSrc, /\bfull_name\b|\bemail\b|\bphone\b/);

  const sizingEntry = limitSizing.sites?.['pages/api/internal/commander-evaluate-game-alerts.js']?.['LIMITS.write'];
  assert.ok(
    typeof sizingEntry === 'string' && sizingEntry.startsWith('Sized for '),
    'commander-evaluate-game-alerts.js must have a "Sized for ..." entry in docs/rate-limits/limit-sizing.json'
  );
});
