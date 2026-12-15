/**
 * Club Commander Poker Leagues Phase 3 Ecosystem & Growth Suite Tests
 *
 * Covers:
 *   1. Schema.org EventSeries / CollectionPage / ItemList JSON-LD & XSS-safe `<` escaping
 *   2. Dynamic 1200x630 OpenGraph SVG card (`/api/og/league/[id]`), XML entity escaping,
 *      UUID validation, Cache-Control headers, and #SMARTERDESIGN palette compliance
 *   3. `commanderLeagueDisplay.js` Phase 3 fields (`leader_bounty_bonus`, `best_flight_per_day`,
 *      `max_cash_hours_per_day`, `semi_final_enabled`, `parent_league_id`), sponsor resolution,
 *      1-Click Share payload, and English / Espanol (`EN` / `ES`) translations
 *   4. Public Profile `<LeagueTrophyCase />` & `sanitizePublicLeagueTrophyEntries` badge
 *      derivation with strict zero-earnings / zero-member_id privacy enforcement
 *   5. Poker Near Me & Venue Detail `<VenueActiveLeagues />` discovery (`venue-offerings`
 *      `leagues` + `/api/commander/leagues/active?venue_id=<id>` fallback) & rendering
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import * as commanderLeagueDisplay from '../src/lib/commanderLeagueDisplay.js';
import * as leagueTrophyModel from '../src/lib/profile/leagueTrophyModel.js';
import * as leagueOgSvgMod from '../src/lib/og/leagueOgSvg.js';
import * as commanderPublicReads from '../src/lib/commanderPublicReads.js';
import * as venueOfferingsMod from '../src/lib/poker-near-me/venueOfferings.mjs';

const {
  parseScoringConfig,
  normalizeSponsor,
  resolveLeagueSponsor,
  buildCircuitAndAdvancedRules,
  serializeSafeJsonLd,
  buildLeaguesDirectorySchemas,
  buildLeagueDetailJsonLd,
  buildLeagueSharePayload,
  translateLeagueUi,
} = commanderLeagueDisplay;
const {
  publicVenueLeaguesUrl,
  normalizePublicVenueLeague,
} = commanderPublicReads;
const {
  normalizeVenueOfferings,
  fetchVenueActiveLeagues,
  __resetVenueOfferingsCache,
} = venueOfferingsMod;
const {
  isPubliclyVisibleLeague,
  sanitizePublicLeagueTrophyEntries,
} = leagueTrophyModel;
const {
  escapeSvgXml,
  wrapSvgTitleLines,
  redactPublicDisplayName,
  renderLeagueOgSvg,
} = leagueOgSvgMod;
import {
  absoluteShareImage,
  shareImageMetadata,
} from '../src/lib/seo/shareImageMetadata.mjs';
import { prohibitedHue } from './hub-commander-smarterdesign.law.test.mjs';
import { loadSurface } from './social-poker-card-harness.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function assertNoProhibitedPaletteHues(sourceText, label) {
  const offenders = [];
  for (const m of sourceText.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})(?![0-9a-fA-F\w])/g)) {
    const why = prohibitedHue(m[0]);
    if (why) offenders.push(`${label}: ${m[0]} (${why})`);
  }
  assert.deepEqual(offenders, [], `${label} must contain zero prohibited hues`);
}

// ---------------------------------------------------------------------------
// 1. JSON-LD Generation & XSS-Safe `<` Escaping
// ---------------------------------------------------------------------------
test('EventSeries, CollectionPage, and ItemList JSON-LD build valid schemas and escape </script> breakouts', () => {
  const leagueId = '11111111-2222-4333-8444-555555555555';
  const xssLeague = {
    id: leagueId,
    name: 'Texas Championship </script><script>alert("xss")</script>',
    season: 'Winter 2026 <!-- breakout -->',
    description: 'Weekly Deep Stack Series </script>',
    season_start: '2026-10-01',
    season_end: '2026-12-20',
    venue_name: 'Texas Card House',
  };
  const standings = [
    { rank: 1, player_name: 'Alice </script>', points: 1450 },
    { rank: 2, player_name: 'Bob & Co', points: 1210 },
  ];
  const events = [
    { name: 'Week 1 Opener </script>', date: '2026-10-05' },
  ];
  const sponsor = normalizeSponsor({
    name: 'Prime Chips <svg onload=alert(1)>',
    url: 'https://primechips.example.com',
  });

  const nodes = buildLeagueDetailJsonLd({
    id: leagueId,
    league: xssLeague,
    standings,
    events,
    sponsor,
  });

  assert.equal(nodes.length, 2);
  const [seriesNode, listNode] = nodes;
  assert.equal(seriesNode['@type'], 'EventSeries');
  assert.equal(seriesNode.url, `https://smarter.poker/hub/commander/leagues/${leagueId}`);
  assert.equal(seriesNode.image, `https://smarter.poker/api/og/league/${leagueId}`);
  assert.equal(seriesNode.startDate, '2026-10-01');
  assert.equal(seriesNode.endDate, '2026-12-20');
  assert.equal(seriesNode.sponsor.url, 'https://primechips.example.com/');
  assert.equal(seriesNode.subEvent.length, 1);

  assert.equal(listNode['@type'], 'ItemList');
  assert.equal(listNode.numberOfItems, 2);
  assert.match(listNode.itemListElement[0].name, /#1 Alice/);
  assert.match(listNode.itemListElement[0].name, /1,450 Pts/);

  const serialized = serializeSafeJsonLd({ '@context': 'https://schema.org', '@graph': nodes });
  assert.ok(!serialized.includes('<'), 'serialized JSON-LD must never contain raw <');
  assert.ok(!serialized.includes('>'), 'serialized JSON-LD must never contain raw >');
  assert.ok(!serialized.toLowerCase().includes('</script'), 'serialized JSON-LD must never allow </script>');

  const roundTripped = JSON.parse(serialized);
  assert.equal(roundTripped['@graph'][0]['@type'], 'EventSeries');
  assert.ok(roundTripped['@graph'][0].name.includes('</script>'), 'JSON.parse restores exact characters cleanly');

  const dirSchemas = buildLeaguesDirectorySchemas([
    { id: leagueId, name: 'Austin Tuesday League' },
    { id: 'bad id with spaces', name: 'Ignored Invalid ID' },
  ]);
  assert.equal(dirSchemas[0]['@type'], 'CollectionPage');
  assert.equal(dirSchemas[1]['@type'], 'ItemList');
  assert.equal(dirSchemas[1].numberOfItems, 1);
  assert.equal(dirSchemas[1].itemListElement[0].url, `https://smarter.poker/hub/commander/leagues/${leagueId}`);
});

// ---------------------------------------------------------------------------
// 2. Dynamic OpenGraph SVG Rendering, XML Escaping & Route Handler Contract
// ---------------------------------------------------------------------------
test('renderLeagueOgSvg renders 1200x630 #SMARTERDESIGN SVG, escapes XML entities, and handles populated + empty states', () => {
  const populatedSvg = renderLeagueOgSvg({
    league: {
      name: 'Lone Star <Championship> & "Bounty" \'Series\'',
      season: 'Fall 2026',
      prize_pool: 10000,
      accrued_prize_pool: 6450,
      scoring_system: { formula_type: 'logarithmic_gpi' },
    },
    standings: [
      { rank: 1, player_name: 'Dana <script>alert(1)</script>', points: 1840 },
      { rank: 2, player_name: 'Marcus & Co', points: 1620 },
      { rank: 3, player_name: 'Elena R.', points: 1495 },
    ],
    sponsor: {
      name: 'Monster Energy & Poker',
      tagline: 'Official Tour Partner',
      url: 'https://monster.example.com',
    },
  });

  assert.match(populatedSvg, /width="1200" height="630" viewBox="0 0 1200 630"/);
  assert.match(populatedSvg, /Smarter\.Poker \| Club Commander/);
  assert.match(populatedSvg, /Fall 2026/);
  assert.match(populatedSvg, /\$6,450 Accrued/);
  assert.match(populatedSvg, /\$10,000 GTD/);
  assert.match(populatedSvg, /GPI \/ POY Formula/);
  assert.match(populatedSvg, /1,840 Pts/);
  assert.match(populatedSvg, /Presented By Monster Energy &amp; Poker/);
  assert.ok(!populatedSvg.includes('<script>'), 'untrusted <script> must be XML-escaped');
  assert.ok(!populatedSvg.includes('<Championship>'), 'untrusted angle brackets must be XML-escaped');
  assert.match(populatedSvg, /&lt;Championship&gt;/);
  assertNoProhibitedPaletteHues(populatedSvg, 'renderLeagueOgSvg populated');

  const emptySvg = renderLeagueOgSvg({
    league: {
      name: 'New Room Weekly Points Race',
      season: 'Spring 2027',
      prize_pool: 2500,
      scoring_system: 'placement_table',
    },
    standings: [],
  });
  assert.match(emptySvg, /Open Enrollment - Join This Season/);
  assertNoProhibitedPaletteHues(emptySvg, 'renderLeagueOgSvg empty');

  assert.equal(escapeSvgXml('<svg onload="x">&\'test\''), '&lt;svg onload=&quot;x&quot;&gt;&amp;&#39;test&#39;');
  assert.equal(wrapSvgTitleLines('Super Long Regional Poker Championship Circuit Series Finale', 22, 2).length, 2);
  assert.equal(redactPublicDisplayName({ full_name: 'Daniel Negreanu' }), 'Daniel N.');
  assert.equal(redactPublicDisplayName({ display_name: 'KidPoker', full_name: 'Daniel Negreanu' }), 'KidPoker');

  const ogUrl = absoluteShareImage('/api/og/league/11111111-2222-4333-8444-555555555555');
  assert.equal(ogUrl, 'https://smarter.poker/api/og/league/11111111-2222-4333-8444-555555555555');
  assert.deepEqual(shareImageMetadata(ogUrl), { type: 'image/png', width: 1200, height: 630 });
  assert.deepEqual(shareImageMetadata(`${ogUrl}?format=svg`), { type: 'image/svg+xml', width: 1200, height: 630 });
});

test('/api/og/league/[id] enforces GET/HEAD, validates UUID, sets PNG/SVG Content-Type & Cache-Control, and detail page wires ogImage', async () => {
  const prevKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';

  const leagueUuid = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const playerUuid = '33333333-4444-4555-8666-777777777777';
  const mockSupabase = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        in() { return Promise.resolve({ data: [{ id: playerUuid, display_name: 'TopGrinder' }], error: null }); },
        order() { return this; },
        limit() {
          if (table === 'commander_league_standings') {
            return Promise.resolve({
              data: [{ player_id: playerUuid, rank: 1, points: 980 }],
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
                name: 'Dallas Championship League',
                season: 'Season 5',
                status: 'active',
                prize_pool: 8000,
                scoring_system: { formula_type: 'bounty_ko', sponsor_name: 'CardProtector Co' },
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
    const { module } = loadSurface('pages/api/og/league/[id].js', {
      mocks: {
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

    const postRes = makeRes();
    await handler({ method: 'POST', query: { id: leagueUuid } }, postRes);
    assert.equal(postRes.statusCode, 405);

    const badIdRes = makeRes();
    await handler({ method: 'GET', query: { id: 'not-a-uuid' } }, badIdRes);
    assert.equal(badIdRes.statusCode, 400);

    const okPngRes = makeRes();
    await handler({ method: 'GET', query: { id: leagueUuid } }, okPngRes);
    assert.equal(okPngRes.statusCode, 200);
    assert.equal(okPngRes.headers['cache-control'], 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600');
    assert.ok(
      okPngRes.headers['content-type'] === 'image/png' || /^image\/svg\+xml/.test(okPngRes.headers['content-type']),
      'default response must be PNG or graceful SVG fallback'
    );

    const okRes = makeRes();
    await handler({ method: 'GET', query: { id: leagueUuid, format: 'svg' } }, okRes);
    assert.equal(okRes.statusCode, 200);
    assert.match(okRes.headers['content-type'], /^image\/svg\+xml/);
    assert.equal(okRes.headers['cache-control'], 'public, max-age=300, s-maxage=900, stale-while-revalidate=3600');
    assert.match(okRes.body, /Dallas Championship League/);
    assert.match(okRes.body, /TopGrinder/);
    assert.match(okRes.body, /980 Pts/);
    assert.match(okRes.body, /Presented By CardProtector Co/);
  } finally {
    if (prevKey === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    else process.env.SUPABASE_SERVICE_ROLE_KEY = prevKey;
  }

  const detailSrc = read('pages/hub/commander/leagues/[id].js');
  assert.match(detailSrc, /\/api\/og\/league\/\$\{encodeURIComponent\(safeId\)\}/);
  assert.match(detailSrc, /buildLeagueDetailJsonLd\(/);
});

// ---------------------------------------------------------------------------
// 3. commanderLeagueDisplay Phase 3 Fields, Sponsor, Share & Bilingual ES
// ---------------------------------------------------------------------------
test('parseScoringConfig, buildCircuitAndAdvancedRules, resolveLeagueSponsor, share payload, and ES translations work end to end', () => {
  const parentUuid = '99999999-8888-4777-8666-555555555555';
  const cfg = parseScoringConfig({
    formula_type: 'bounty_ko',
    leader_bounty_bonus: 50,
    best_flight_per_day: true,
    max_cash_hours_per_day: 6,
    semi_final_enabled: true,
    semi_final_name: 'Regional Semi-Final',
    semi_final_qualify_count: 36,
    semi_final_advance_count: 9,
    parent_league_id: parentUuid,
    parent_league_name: 'Texas State Poker Circuit',
    sponsor_name: 'Lone Star Felt',
    sponsor_url: 'https://lonestarfelt.example.com',
    sponsor_logo_url: 'http://insecure.example.com/logo.png',
  });

  assert.equal(cfg.leader_bounty_bonus, 50);
  assert.equal(cfg.best_flight_per_day, true);
  assert.equal(cfg.max_cash_hours_per_day, 6);
  assert.equal(cfg.semi_final_enabled, true);
  assert.equal(cfg.semi_final_qualify_count, 36);
  assert.equal(cfg.semi_final_advance_count, 9);
  assert.equal(cfg.parent_league_id, parentUuid);
  assert.equal(cfg.parent_league_name, 'Texas State Poker Circuit');

  const legacyCfg = parseScoringConfig('points');
  assert.equal(legacyCfg.leader_bounty_bonus, 0);
  assert.equal(legacyCfg.best_flight_per_day, false);
  assert.equal(legacyCfg.max_cash_hours_per_day, 0);
  assert.equal(legacyCfg.semi_final_enabled, false);
  assert.equal(legacyCfg.parent_league_id, null);
  assert.equal(buildCircuitAndAdvancedRules(legacyCfg).hasAdvancedRules, false);

  const rules = buildCircuitAndAdvancedRules(cfg);
  assert.equal(rules.hasAdvancedRules, true);
  assert.equal(rules.parentLeagueHref, `/hub/commander/leagues/${parentUuid}`);
  assert.equal(rules.items.length, 5);
  assert.ok(rules.items.some((i) => i.key === 'leader_bounty_bonus' && i.value === '+50 Bonus Pts'));
  assert.ok(rules.items.some((i) => i.key === 'best_flight_per_day' && i.value === 'Best Flight Per Day Counts'));
  assert.ok(rules.items.some((i) => i.key === 'max_cash_hours_per_day' && i.value === 'Max 6 Hours / Day'));
  assert.ok(rules.items.some((i) => i.key === 'semi_final' && i.value.includes('Top 36 Enter Regional Semi-Final, Top 9 Advance To Final')));

  const resolvedSponsor = resolveLeagueSponsor({
    scoring_system: {
      sponsor_name: 'Lone Star Felt',
      sponsor_url: 'https://lonestarfelt.example.com',
      sponsor_logo_url: 'http://insecure.example.com/logo.png',
    },
  });
  assert.equal(resolvedSponsor.name, 'Lone Star Felt');
  assert.equal(resolvedSponsor.url, 'https://lonestarfelt.example.com/');
  assert.equal(resolvedSponsor.logo_url, null, 'non-https sponsor logo URL must be stripped');

  const enShare = buildLeagueSharePayload({
    id: parentUuid,
    league: { name: 'Friday Bounty League', season: 'Q4 2026' },
    standings: [{ rank: 1, player_name: 'Alex', points: 400 }],
    lang: 'en',
  });
  assert.match(enShare.text, /Live Standings For Friday Bounty League - Q4 2026: #1 Alex \(400 Pts\)/);
  assert.equal(enShare.url, `https://smarter.poker/hub/commander/leagues/${parentUuid}`);

  const esShare = buildLeagueSharePayload({
    id: parentUuid,
    league: { name: 'Friday Bounty League', season: 'Q4 2026' },
    standings: [{ rank: 1, player_name: 'Alex', points: 400 }],
    lang: 'es',
  });
  assert.match(esShare.text, /Clasificacion en vivo de Friday Bounty League - Q4 2026/);

  assert.equal(translateLeagueUi('Standings', 'en'), 'Standings');
  assert.equal(translateLeagueUi('Standings', 'es'), 'Clasificacion');
  assert.equal(translateLeagueUi('Share Standings', 'es'), 'Compartir Clasificacion');
  assert.equal(translateLeagueUi('Regional Circuit & Multi-Stage Rules', 'es'), 'Circuito Regional Y Reglas De Etapas');
});

// ---------------------------------------------------------------------------
// 4. <LeagueTrophyCase /> & Zero-Earnings / Zero-PII Sanitizer
// ---------------------------------------------------------------------------
test('sanitizePublicLeagueTrophyEntries derives all 5 trophy badges and leaks zero earnings or member_id', async () => {
  const heroId = '12121212-3434-4545-8686-787878787878';
  const leagueCompletedId = 'c1111111-2222-4333-8444-555555555555';
  const leagueActiveId = 'a1111111-2222-4333-8444-555555555555';
  const leaguePrivateId = 'b1111111-2222-4333-8444-555555555555';
  const leaguePracticeId = 'd1111111-2222-4333-8444-555555555555';

  const leagues = [
    {
      id: leagueCompletedId,
      name: 'Houston Masters League',
      season: 'Summer 2026',
      status: 'completed',
      scoring_system: { championship_enabled: true, championship_qualify_count: 9 },
    },
    {
      id: leagueActiveId,
      name: 'Austin Knockout Race',
      season: 'Fall 2026',
      status: 'active',
      scoring_system: { formula_type: 'bounty_ko', championship_enabled: true, championship_qualify_count: 18 },
    },
    {
      id: leaguePrivateId,
      name: 'Private Club Internal',
      status: 'active',
      public_standings: false,
    },
    {
      id: leaguePracticeId,
      name: 'Staff Practice Sandbox',
      status: 'active',
      is_practice: true,
    },
  ];

  assert.equal(isPubliclyVisibleLeague(leagues[0]), true);
  assert.equal(isPubliclyVisibleLeague(leagues[2]), false);
  assert.equal(isPubliclyVisibleLeague(leagues[3]), false);

  const playerStandings = [
    {
      league_id: leagueCompletedId,
      player_id: heroId,
      member_id: 'SECRET-MEMBER-999',
      earnings: 14750.5,
      email: 'secret@example.com',
      phone: '555-0199',
      rank: 1,
      points: 2150,
      events_played: 12,
      knockouts: 8,
      clinched: true,
      qualified: true,
    },
    {
      league_id: leagueActiveId,
      player_id: heroId,
      member_id: 'SECRET-MEMBER-888',
      earnings: 4200,
      rank: 2,
      points: 890,
      events_played: 9,
      knockouts: 19,
      clinched: false,
      qualified: true,
    },
    {
      league_id: leaguePrivateId,
      player_id: heroId,
      rank: 1,
      points: 500,
      earnings: 999,
    },
  ];

  const allStandingsForLeagues = [
    ...playerStandings,
    { league_id: leagueCompletedId, player_id: 'other-1', rank: 2, points: 1900, events_played: 10, knockouts: 11 },
    { league_id: leagueActiveId, player_id: 'other-2', rank: 1, points: 920, events_played: 8, knockouts: 12 },
  ];

  const { trophies, summary } = sanitizePublicLeagueTrophyEntries({
    playerId: heroId,
    playerStandings,
    leagues,
    allStandingsForLeagues,
  });

  assert.equal(trophies.length, 2, 'private and practice leagues must be excluded');
  assert.equal(summary.titles, 1);
  assert.equal(summary.podiums, 2);

  const champEntry = trophies.find((t) => t.league_id === leagueCompletedId);
  assert.deepEqual(
    Object.keys(champEntry).sort(),
    ['badges', 'clinched', 'league_id', 'league_name', 'points', 'qualified', 'rank', 'season', 'titles']
  );
  assert.ok(champEntry.badges.includes('Season Champion'));
  assert.ok(champEntry.badges.includes('Clinched Finalist'));
  assert.ok(champEntry.badges.includes('Top 3 Podium'));
  assert.ok(champEntry.badges.includes('Iron Man'));

  const bountyEntry = trophies.find((t) => t.league_id === leagueActiveId);
  assert.ok(bountyEntry.badges.includes('Top 3 Podium'));
  assert.ok(bountyEntry.badges.includes('Bounty Leader'));
  assert.ok(bountyEntry.badges.includes('Iron Man'));

  const jsonPayload = JSON.stringify({ trophies, summary });
  assert.ok(!jsonPayload.includes('14750'), 'dollar earnings must never leak');
  assert.ok(!jsonPayload.includes('4200'), 'dollar earnings must never leak');
  assert.ok(!jsonPayload.includes('$'), 'currency amounts must never leak');
  assert.ok(!jsonPayload.includes('SECRET-MEMBER'), 'member_id must never leak');
  assert.ok(!jsonPayload.includes(heroId), 'player_id must never be emitted in trophy rows');
  assert.ok(!jsonPayload.includes('secret@example.com'), 'email must never leak');

  const MockLink = ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children);
  MockLink.default = MockLink;
  MockLink.__esModule = true;
  const { module: trophyMod } = loadSurface('src/components/profile/LeagueTrophyCase.jsx', {
    mocks: {
      'next/link': MockLink,
    },
  });
  const LeagueTrophyCase = trophyMod.default;
  const html = renderToStaticMarkup(
    React.createElement(LeagueTrophyCase, {
      userId: heroId,
      initialData: { trophies, summary },
    })
  );
  assert.match(html, /Club Commander League Trophies/);
  assert.match(html, /Season Champion/);
  assert.match(html, /Clinched Finalist/);
  assert.match(html, /Top 3 Podium/);
  assert.match(html, /Bounty Leader/);
  assert.match(html, /Iron Man/);
  assert.ok(html.includes(`/hub/commander/leagues/${leagueCompletedId}`));
  assert.ok(html.includes(`/hub/commander/leagues/${leagueActiveId}`));
  assertNoProhibitedPaletteHues(read('src/components/profile/LeagueTrophyCase.jsx'), 'LeagueTrophyCase.jsx');
});

// ---------------------------------------------------------------------------
// 5. Poker Near Me & Venue Detail Active Poker Leagues Discovery
// ---------------------------------------------------------------------------
test('fetchVenueActiveLeagues uses venue-offerings leagues when published, falls back to /api/commander/leagues/active, and renders VenueActiveLeagues', async () => {
  __resetVenueOfferingsCache();
  assert.equal(publicVenueLeaguesUrl(3109), '/api/commander/leagues/active?venue_id=3109');

  const leagueUuid = 'f1111111-2222-4333-8444-555555555555';
  const normalized = normalizePublicVenueLeague({
    id: leagueUuid,
    name: 'Tuesday Deepstack League',
    season: 'Winter 2026',
    status: 'active',
    prize_pool: 5000,
    accrued_prize_pool: 3200,
    player_count: 64,
    events_count: 8,
    scoring_label: 'GPI / POY Formula',
  });
  assert.equal(normalized.href, `/hub/commander/leagues/${leagueUuid}`);
  assert.equal(normalized.prizeText, '$3,200 Accrued');
  assert.equal(normalized.prizeDetailText, '$5,000 GTD');

  // Case A: venue-offerings includes `leagues` directly -> zero fallback request needed
  let offeringsCalls = 0;
  let fallbackCalls = 0;
  const fetchFromOfferings = async (url) => {
    if (url.includes('/venue-offerings')) {
      offeringsCalls += 1;
      return {
        ok: true,
        json: async () => ({
          success: true,
          data: {
            leagues: [
              {
                id: leagueUuid,
                name: 'Embedded Venue League',
                season: 'Season 2',
                status: 'active',
                prize_pool: 4000,
                scoring_system: { formula_type: 'field_linear' },
                player_count: 48,
                events_count: 6,
              },
            ],
          },
        }),
      };
    }
    fallbackCalls += 1;
    return { ok: true, json: async () => ({ success: true, data: { leagues: [] } }) };
  };

  const directLeagues = await fetchVenueActiveLeagues(101, fetchFromOfferings);
  assert.equal(directLeagues.length, 1);
  assert.equal(directLeagues[0].name, 'Embedded Venue League');
  assert.equal(directLeagues[0].scoringLabel, 'Field Linear');
  assert.equal(offeringsCalls, 1);
  assert.equal(fallbackCalls, 0);

  // Case B: venue-offerings has no leagues -> falls back to /api/commander/leagues/active?venue_id=202
  __resetVenueOfferingsCache();
  let seenFallbackUrl = '';
  const fetchWithFallback = async (url) => {
    if (url.includes('/venue-offerings')) {
      return { ok: true, json: async () => ({ success: true, data: {} }) };
    }
    seenFallbackUrl = url;
    return {
      ok: true,
      json: async () => ({
        success: true,
        data: {
          leagues: [
            {
              id: leagueUuid,
              name: 'Fallback Room League',
              season: 'Spring 2027',
              status: 'upcoming',
              prize_pool: 7500,
              scoring_system: 'bounty',
              player_count: 31,
              events_count: 10,
              venue_id: 202,
            },
            {
              id: 'e2222222-2222-4333-8444-555555555555',
              name: 'Different Venue League',
              status: 'active',
              venue_id: 999,
            },
          ],
        },
      }),
    };
  };

  const fallbackLeagues = await fetchVenueActiveLeagues(202, fetchWithFallback);
  assert.equal(seenFallbackUrl, '/api/commander/leagues/active?venue_id=202');
  assert.equal(fallbackLeagues.length, 1, 'must scope leagues to the requested venue');
  assert.equal(fallbackLeagues[0].name, 'Fallback Room League');
  assert.equal(fallbackLeagues[0].scoringLabel, 'Bounty / KO');

  // Verify normalizeVenueOfferings still returns null when nothing at all is published
  assert.equal(normalizeVenueOfferings({ success: true, data: {} }), null);

  // Render <VenueActiveLeagues /> directly and verify all required showcase elements
  const MockLink = ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children);
  MockLink.default = MockLink;
  MockLink.__esModule = true;
  const { module: venueLeaguesMod } = loadSurface('src/components/poker-near-me/VenueActiveLeagues.jsx', {
    mocks: {
      'next/link': MockLink,
      'src/lib/poker-near-me/venueOfferings.mjs': venueOfferingsMod,
      'src/lib/commanderPublicReads.js': commanderPublicReads,
      'src/lib/commanderLeagueDisplay.js': commanderLeagueDisplay,
    },
  });
  const VenueActiveLeagues = venueLeaguesMod.default;
  const cardHtml = renderToStaticMarkup(
    React.createElement(VenueActiveLeagues, {
      venueId: 202,
      initialLeagues: fallbackLeagues,
    })
  );
  assert.match(cardHtml, /Active Poker Leagues/);
  assert.match(cardHtml, /Fallback Room League/);
  assert.match(cardHtml, /Spring 2027/);
  assert.match(cardHtml, /\$7,500 GTD/);
  assert.match(cardHtml, /Bounty \/ KO/);
  assert.match(cardHtml, /31 Players/);
  assert.match(cardHtml, /10 Events/);
  assert.match(cardHtml, /View Standings &amp; Rules/);
  assert.ok(cardHtml.includes(`/hub/commander/leagues/${leagueUuid}`));

  assertNoProhibitedPaletteHues(read('src/components/poker-near-me/VenueActiveLeagues.jsx'), 'VenueActiveLeagues.jsx');
  assert.match(read('pages/hub/venues/[id].js'), /<VenueActiveLeagues venueId=\{venue\.id\}/);
  assert.match(read('src/components/social/LiveClubFloorPanel.jsx'), /<VenueActiveLeagues venueId=\{resolvedVenueId\}/);
  assert.match(read('pages/hub/commander/venues/[id].js'), /<VenueActiveLeagues venueId=\{venue\.id\}/);
});

test('/api/profile/league-trophies validates user_id, returns only non-PII trophy badges, and strips earnings & member_id', async () => {
  const userUuid = '55555555-6666-4777-8888-999999999999';
  const leagueUuid = '10101010-2020-4303-8404-505050505050';

  const mockSupabase = {
    from(table) {
      return {
        select() { return this; },
        eq() { return this; },
        maybeSingle() {
          if (table === 'profiles') {
            return Promise.resolve({ data: { id: userUuid }, error: null });
          }
          return Promise.resolve({ data: null, error: null });
        },
        in() {
          if (table === 'commander_leagues') {
            return Promise.resolve({
              data: [
                {
                  id: leagueUuid,
                  name: 'San Antonio Points Championship',
                  season: 'Fall 2026',
                  status: 'completed',
                  scoring_system: { championship_enabled: true, championship_qualify_count: 9 },
                },
              ],
              error: null,
            });
          }
          return this;
        },
        limit() {
          return Promise.resolve({
            data: [
              {
                league_id: leagueUuid,
                player_id: userUuid,
                member_id: 'PRIVATE-CARD-777',
                earnings: 9500.75,
                rank: 1,
                points: 1650,
                events_played: 10,
                knockouts: 14,
                clinched: true,
                qualified: true,
              },
            ],
            error: null,
          });
        },
      };
    },
  };

  const { module } = loadSurface('pages/api/profile/league-trophies.js', {
    mocks: {
      'src/lib/server/serviceRoleKey.js': {
        requireServiceRoleKey: () => 'test-service-key',
        sendServiceKeyMissing: () => false,
      },
      'src/lib/supabaseServerClient.js': { createClient: () => mockSupabase },
      'src/lib/apiRateLimit.js': { applyRateLimit: () => true, LIMITS: { read: {} } },
      'src/lib/apiErrorHandler.js': { reportApiError: () => {} },
      'src/lib/profile/leagueTrophyModel.js': leagueTrophyModel,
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
  });

  const badMethod = makeRes();
  await handler({ method: 'POST', query: { user_id: userUuid } }, badMethod);
  assert.equal(badMethod.statusCode, 405);

  const badId = makeRes();
  await handler({ method: 'GET', query: { user_id: 'invalid' } }, badId);
  assert.equal(badId.statusCode, 400);

  const ok = makeRes();
  await handler({ method: 'GET', query: { user_id: userUuid } }, ok);
  assert.equal(ok.statusCode, 200);
  assert.equal(ok.body.success, true);
  assert.equal(ok.body.trophies.length, 1);
  assert.equal(ok.body.trophies[0].league_name, 'San Antonio Points Championship');
  assert.ok(ok.body.trophies[0].badges.includes('Season Champion'));
  assert.ok(!JSON.stringify(ok.body).includes('9500'));
  assert.ok(!JSON.stringify(ok.body).includes('PRIVATE-CARD-777'));
});
