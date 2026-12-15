/**
 * Club Commander Poker Leagues Phase 6 Growth, Raster PNG OG Cards,
 * Season Wrapped, Path To Clinch, Calendar Subscribe, Notification Prefs,
 * Team Captain Requests, Pagination & Sponsor ROI Beacon Tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as commanderLeagueDisplay from '../src/lib/commanderLeagueDisplay.js';
import * as leagueOgSvgMod from '../src/lib/og/leagueOgSvg.js';
import * as leagueWrappedSvgMod from '../src/lib/og/leagueWrappedSvg.js';
import * as leagueTrophyModel from '../src/lib/profile/leagueTrophyModel.js';
import { prohibitedHue } from './hub-commander-smarterdesign.law.test.mjs';
import { loadSurface } from './social-poker-card-harness.mjs';

const {
  computePathToClinch,
  buildLeagueCalendarUrl,
  formatDivisionLabel,
  formatMilestoneBadges,
  formatDisputeStatus,
  normalizeDisputes,
  parseScoringConfig,
} = commanderLeagueDisplay;
const { renderLeagueWrappedSvg } = leagueWrappedSvgMod;

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function assertNoProhibitedPaletteHues(sourceText, label) {
  const offenders = [];
  for (const m of sourceText.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F\w])/g)) {
    const why = prohibitedHue(m[0]);
    if (why) offenders.push(`${label}: ${m[0]} (${why})`);
  }
  assert.deepEqual(offenders, [], `${label} must contain zero prohibited hues`);
}

// ---------------------------------------------------------------------------
// 1. renderLeagueWrappedSvg (1200x630, XML escaping, #SMARTERDESIGN, zero earnings)
// ---------------------------------------------------------------------------
test('renderLeagueWrappedSvg produces 1200x630 #SMARTERDESIGN SVG, escapes XML, and leaks zero dollar earnings', () => {
  const svg = renderLeagueWrappedSvg({
    leagueName: 'Austin Deepstack <Season> & "Masters"',
    season: 'Fall 2026',
    venueName: 'Texas Card House <Austin>',
    playerName: 'Dana <script>alert(1)</script> $999',
    rank: 2,
    totalPlayers: 84,
    points: 1845,
    eventsPlayed: 11,
    bestFinish: 1,
    wins: 3,
    knockouts: 14,
    streak: 5,
    badges: ['Ironman', 'Bounty Hunter', 'Final Table Machine'],
    qualified: true,
    champion: false,
  });

  assert.match(svg, /width="1200" height="630" viewBox="0 0 1200 630"/);
  assert.match(svg, /Smarter\.Poker \| Season Wrapped/);
  assert.match(svg, /Fall 2026/);
  assert.match(svg, /#2/);
  assert.match(svg, /Of 84 Players/);
  assert.match(svg, /1,845 Pts/);
  assert.match(svg, /1st/);
  assert.match(svg, /5 Wks/);
  assert.match(svg, /Qualified Finalist/);
  assert.match(svg, /Ironman/);
  assert.match(svg, /&lt;Season&gt;/);
  assert.ok(!svg.includes('<script>'), 'raw <script> must be XML-escaped');
  assert.ok(!svg.includes('$'), 'Season Wrapped card must contain zero dollar amounts');
  assert.ok(!svg.includes('\u2014'), 'Season Wrapped SVG must contain zero em dashes');
  assertNoProhibitedPaletteHues(svg, 'renderLeagueWrappedSvg');

  const champSvg = renderLeagueWrappedSvg({
    leagueName: 'Houston Masters',
    playerName: 'Alex Rivera',
    rank: 1,
    totalPlayers: 50,
    points: 2200,
    champion: true,
  });
  assert.match(champSvg, /Season Champion/);
  assertNoProhibitedPaletteHues(champSvg, 'renderLeagueWrappedSvg champion');
});

// ---------------------------------------------------------------------------
// 2. /api/og/league/[id] PNG rendering + ?format=svg fallback + UUID validation
// ---------------------------------------------------------------------------
test('/api/og/league/[id] serves raster 1200x630 PNG by default, supports ?format=svg, and validates UUID', async () => {
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';

  const leagueUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const playerUuid = '33333333-4444-4555-8666-777777777777';
  const mockSupabase = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        in() { return Promise.resolve({ data: [{ id: playerUuid, display_name: 'SharpGrinder' }], error: null }); },
        order() { return this; },
        limit() {
          if (table === 'commander_league_standings') {
            return Promise.resolve({
              data: [{ player_id: playerUuid, rank: 1, points: 1120 }],
              error: null,
            });
          }
          return Promise.resolve({ data: [], error: null });
        },
        maybeSingle() {
          if (table === 'commander_leagues') {
            return Promise.resolve({
              data: {
                id: leagueUuid,
                name: 'Austin Raster PNG League',
                season: 'Season 6',
                status: 'active',
                prize_pool: 12000,
                scoring_system: { formula_type: 'placement_table' },
              },
              error: null,
            });
          }
          return Promise.resolve({ data: null, error: null });
        },
      };
    },
  };

  try {
    const sharpMod = await import('sharp').catch(() => null);
    const { module } = loadSurface('pages/api/og/league/[id].js', {
      mocks: {
        ...(sharpMod ? { 'sharp': { default: sharpMod.default, __esModule: true } } : {}),
        'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
        'src/lib/supabaseServerClient.js': { createClient: () => mockSupabase },
        'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
        'src/lib/commanderLeagueDisplay.js': commanderLeagueDisplay,
        'src/lib/profile/leagueTrophyModel.js': leagueTrophyModel,
        'src/lib/og/leagueOgSvg.js': leagueOgSvgMod,
      },
    });
    const handler = module.default;

    const makeRes = () => ({
      statusCode: 200,
      headers: {},
      body: null,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; return this; },
      send(s) { this.body = s; return this; },
      end() { return this; },
    });

    const badMethod = makeRes();
    await handler({ method: 'DELETE', query: { id: leagueUuid } }, badMethod);
    assert.equal(badMethod.statusCode, 405);

    const badId = makeRes();
    await handler({ method: 'GET', query: { id: 'bad-id' } }, badId);
    assert.equal(badId.statusCode, 400);

    const pngRes = makeRes();
    await handler({ method: 'GET', query: { id: leagueUuid } }, pngRes);
    assert.equal(pngRes.statusCode, 200);
    assert.equal(pngRes.headers['cache-control'], 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600');
    if (sharpMod) {
      assert.equal(pngRes.headers['content-type'], 'image/png');
      assert.ok(Buffer.isBuffer(pngRes.body), 'PNG response body must be a Buffer');
      assert.ok(pngRes.body.subarray(0, 8).equals(PNG_MAGIC), 'PNG buffer must begin with valid PNG signature');
    } else {
      assert.match(pngRes.headers['content-type'], /^image\/svg\+xml/);
    }

    const headRes = makeRes();
    await handler({ method: 'HEAD', query: { id: leagueUuid } }, headRes);
    assert.equal(headRes.statusCode, 200);
    assert.equal(headRes.headers['content-type'], sharpMod ? 'image/png' : 'image/svg+xml; charset=utf-8');

    const svgRes = makeRes();
    await handler({ method: 'GET', query: { id: leagueUuid, format: 'svg' } }, svgRes);
    assert.equal(svgRes.statusCode, 200);
    assert.match(svgRes.headers['content-type'], /^image\/svg\+xml/);
    assert.match(svgRes.body, /Austin Raster PNG League/);
    assert.match(svgRes.body, /SharpGrinder/);
  } finally {
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }
});

// ---------------------------------------------------------------------------
// 3. /api/og/league-wrapped/[id] PNG rendering + ?format=svg + UUID validation
// ---------------------------------------------------------------------------
test('/api/og/league-wrapped/[id] renders 1200x630 PNG & ?format=svg from public-standings and validates UUID', async () => {
  const leagueUuid = '11111111-2222-4333-8444-555555555555';
  const prevFetch = globalThis.fetch;
  let seenFetchUrl = '';

  const mockFetch = async (url) => {
    seenFetchUrl = String(url);
    return {
      ok: true,
      json: async () => ({
        success: true,
        data: {
          league: {
            id: leagueUuid,
            name: 'Lone Star Championship League',
            season: 'Winter 2026',
            venue_name: 'Lodge Card Club',
            status: 'completed',
          },
          summary: { total_players: 62 },
          standings: [
            {
              rank: 1,
              player_name: 'Elena Vargas',
              points: 1940,
              events_played: 10,
              best_finish: 1,
              wins: 3,
              knockouts: 12,
              streak_weeks: 4,
              qualified: true,
              clinched: true,
              earnings: 9500,
            },
          ],
        },
      }),
    };
  };
  globalThis.fetch = mockFetch;

  try {
    const sharpMod = await import('sharp').catch(() => null);
    const { module } = loadSurface('pages/api/og/league-wrapped/[id].js', {
      globals: { fetch: mockFetch },
      mocks: {
        ...(sharpMod ? { 'sharp': { default: sharpMod.default, __esModule: true } } : {}),
        'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
        'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
        'src/lib/commanderLeagueDisplay.js': commanderLeagueDisplay,
        'src/lib/og/leagueWrappedSvg.js': leagueWrappedSvgMod,
      },
    });
    const handler = module.default;

    const makeRes = () => ({
      statusCode: 200,
      headers: {},
      body: null,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; return this; },
      send(s) { this.body = s; return this; },
      end() { return this; },
    });

    const badMethod = makeRes();
    await handler({ method: 'POST', query: { id: leagueUuid } }, badMethod);
    assert.equal(badMethod.statusCode, 405);

    const badUuid = makeRes();
    await handler({ method: 'GET', query: { id: 'not-a-uuid' } }, badUuid);
    assert.equal(badUuid.statusCode, 400);

    const pngRes = makeRes();
    await handler({ method: 'GET', query: { id: leagueUuid, player: 'Elena Vargas' } }, pngRes);
    assert.equal(pngRes.statusCode, 200);
    assert.equal(pngRes.headers['cache-control'], 'public, max-age=300, s-maxage=900');
    if (sharpMod) {
      assert.equal(pngRes.headers['content-type'], 'image/png');
      assert.ok(Buffer.isBuffer(pngRes.body));
      assert.ok(pngRes.body.subarray(0, 8).equals(PNG_MAGIC));
    } else {
      assert.match(pngRes.headers['content-type'], /^image\/svg\+xml/);
    }
    assert.match(seenFetchUrl, new RegExp(`/api/commander/leagues/${leagueUuid}/public-standings`));

    const svgRes = makeRes();
    await handler({ method: 'GET', query: { id: leagueUuid, player: 'Elena Vargas', format: 'svg' } }, svgRes);
    assert.equal(svgRes.statusCode, 200);
    assert.match(svgRes.headers['content-type'], /^image\/svg\+xml/);
    assert.match(svgRes.body, /Elena V\./);
    assert.ok(!svgRes.body.includes('Elena Vargas'), 'full last name must never appear on wrapped card');
    assert.match(svgRes.body, /Lone Star Championship League/);
    assert.match(svgRes.body, /Season Champion/);
    assert.match(svgRes.body, /1,940 Pts/);
    assert.ok(!svgRes.body.includes('9500'), 'earnings must never appear on wrapped card');
    assert.ok(!svgRes.body.includes('$'), 'dollar sign must never appear on wrapped card');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

// ---------------------------------------------------------------------------
// 4. Phase 6 Pure Helpers in commanderLeagueDisplay.js
// ---------------------------------------------------------------------------
test('computePathToClinch, buildLeagueCalendarUrl, formatDivisionLabel, formatMilestoneBadges, and formatDisputeStatus work cleanly', () => {
  const cfg = parseScoringConfig({
    formula_type: 'placement_table',
    participation: 10,
    championship_enabled: true,
    championship_qualify_count: 18,
    min_events_to_qualify: 4,
  });

  const chasing = computePathToClinch(
    { summary: { cut_line_points: 500 }, events_remaining: 3 },
    { points: 458, events_played: 5, qualified: false, clinched: false },
    cfg
  );
  assert.equal(chasing.status, 'chasing');
  assert.equal(chasing.pointsGap, 42);
  assert.equal(chasing.eventsRemaining, 3);
  assert.match(chasing.summary, /Need 42 Pts Across 3 Remaining Events/);
  assert.ok(chasing.scenarios.length >= 1);

  const clinched = computePathToClinch(
    { summary: { cut_line_points: 500 }, events_remaining: 2 },
    { points: 820, events_played: 8, qualified: true, clinched: true },
    cfg
  );
  assert.equal(clinched.status, 'clinched');
  assert.equal(clinched.pointsGap, 0);

  const qualified = computePathToClinch(
    { summary: { cut_line_points: 500 }, events_remaining: 2 },
    { points: 545, events_played: 6, qualified: true, clinched: false },
    cfg
  );
  assert.equal(qualified.status, 'qualified');
  assert.match(qualified.summary, /\+45 Pts Cushion/);

  const openRace = computePathToClinch({ events_remaining: 5 }, null, cfg);
  assert.equal(openRace.status, 'open');

  assert.equal(
    buildLeagueCalendarUrl('11111111-2222-4333-8444-555555555555'),
    '/api/commander/public/league-calendar?league_id=11111111-2222-4333-8444-555555555555'
  );

  assert.equal(formatDivisionLabel('championship', 'en'), 'Championship');
  assert.equal(formatDivisionLabel('championship', 'es'), 'Campeonato');
  assert.equal(formatDivisionLabel('silver', 'en'), 'Silver');
  assert.equal(formatDivisionLabel('silver', 'es'), 'Plata');
  assert.equal(formatDivisionLabel('wildcard', 'en'), 'Wildcard');
  assert.equal(formatDivisionLabel('wildcard', 'es'), 'Comodin');

  const badges = formatMilestoneBadges({
    streak_weeks: 4,
    final_tables: 3,
    knockouts: 7,
    defending_champion: true,
    badges: ['Monthly Winner', '$500 Cash'],
  }, 'en');
  assert.deepEqual(badges, [
    'Defending Champ',
    'Ironman',
    'Final Table Machine',
    'Bounty Hunter',
    'Monthly Winner',
  ]);

  assert.equal(formatDisputeStatus('open', 'en'), 'Open');
  assert.equal(formatDisputeStatus('reviewing', 'en'), 'Reviewing');
  assert.equal(formatDisputeStatus('resolved', 'en'), 'Resolved');
  assert.equal(formatDisputeStatus('dismissed', 'en'), 'Dismissed');
  assert.equal(formatDisputeStatus('reviewing', 'es'), 'En Revision');
  assert.equal(formatDisputeStatus('resolved', 'es'), 'Resuelto');

  const norm = normalizeDisputes([
    { id: 'd1', message: 'Check week 3', status: 'reviewing' },
    { id: 'd2', message: 'Check week 1', status: 'resolved' },
  ]);
  assert.equal(norm.disputes[0].status, 'reviewing');
  assert.equal(norm.hasOpen, true);
});

// ---------------------------------------------------------------------------
// 5. World Hub [id].js & index.js Phase 6 Wiring & #SMARTERDESIGN Compliance
// ---------------------------------------------------------------------------
test('pages/hub/commander/leagues/[id].js and index.js wire all Phase 6 surfaces with zero prohibited hues or em dashes', () => {
  const detailSrc = read('pages/hub/commander/leagues/[id].js');
  const indexSrc = read('pages/hub/commander/leagues/index.js');

  assert.match(detailSrc, /computePathToClinch\(/);
  assert.match(detailSrc, /data-testid="my-path-to-clinch-card"/);
  assert.match(detailSrc, /buildLeagueCalendarUrl\(/);
  assert.match(detailSrc, /data-testid="add-league-calendar-btn"/);
  assert.match(detailSrc, /\/api\/og\/league-wrapped\//);
  assert.match(detailSrc, /data-testid="season-wrapped-share-btn"/);
  assert.match(detailSrc, /\/api\/commander\/leagues\/notification-prefs/);
  assert.match(detailSrc, /data-testid="notification-prefs-panel"/);
  assert.match(detailSrc, /\/api\/commander\/leagues\/roster-request/);
  assert.match(detailSrc, /data-testid="team-roster-request-panel"/);
  assert.match(detailSrc, /data-testid="dispute-status-trail"/);
  assert.match(detailSrc, /formatDisputeStatus\(/);
  assert.match(detailSrc, /data-testid="standings-search-form"/);
  assert.match(detailSrc, /data-testid="standings-pagination"/);
  assert.match(detailSrc, /data-testid="live-as-it-stands-badge"/);
  assert.match(detailSrc, /\/api\/commander\/public\/league-sponsor-track/);
  assert.match(detailSrc, /fireSponsorBeacon\(id, 'impression'\)/);
  assert.match(detailSrc, /fireSponsorBeacon\(id, 'click'\)/);

  assert.match(indexSrc, /formatDivisionLabel\(/);
  assert.match(indexSrc, /buildLeagueCalendarUrl\(/);

  assert.ok(!detailSrc.includes('\u2014'), '[id].js must contain zero em dashes');
  assert.ok(!indexSrc.includes('\u2014'), 'index.js must contain zero em dashes');
  assertNoProhibitedPaletteHues(detailSrc, 'pages/hub/commander/leagues/[id].js');
  assertNoProhibitedPaletteHues(indexSrc, 'pages/hub/commander/leagues/index.js');
});
