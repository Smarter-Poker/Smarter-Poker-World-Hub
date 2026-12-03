/**
 * Wave 3 Anti-Regression Law Suite:
 * Locks synthetic test-club filtering, canonical slug resolution, commander_only
 * home-game inclusion, Club Arena seat handle fallback + PII redaction, High-Hand
 * & Tournament Overlay ticker math, Wall-TV display (/display/[slug]), incremental
 * Realtime delta patching, interest signal + chip pre-order + self-exclusion 403,
 * player club rewards API, live canary script, and zero tildes/em-dashes/banned hues.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  isSyntheticTestClub,
  computeTournamentOverlay,
  buildHighHandTicker,
  resolveCanonicalClubSlug,
  resolveSocialPageBySlugOrId,
} from '../src/lib/social/clubLiveSnapshot.mjs';
import { applyRealtimeFloorDelta } from '../src/lib/social/realtimeFloorPatch.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('isSyntheticTestClub flags synthetic QA/cert clubs and keeps real clubs', () => {
  assert.equal(isSyntheticTestClub({ name: 'Poker Club 3f4fcf8f' }), true);
  assert.equal(isSyntheticTestClub({ name: 'Crest Cert 1794950026440-vqxq6' }), true);
  assert.equal(isSyntheticTestClub({ name: 'Test Poker Club Alpha' }), true);
  assert.equal(isSyntheticTestClub({ name: 'Midway Union', metadata: { sandbox: true } }), true);
  assert.equal(isSyntheticTestClub({ name: 'Midway Union', is_test: true }), true);
  assert.equal(isSyntheticTestClub({ name: 'Midway Union' }), false);
  assert.equal(isSyntheticTestClub({ name: 'The Felt Society' }), false);
  assert.equal(isSyntheticTestClub({ name: 'KINGS CLUB' }), false);
});

test('computeTournamentOverlay and buildHighHandTicker compute accurate live promo data', () => {
  const withOverlay = computeTournamentOverlay({
    guaranteed_pool: 10000,
    current_entries: 34,
    buyin_amount: 200,
    actual_prizepool: 0,
  });
  assert.equal(withOverlay.prize_pool, 6800);
  assert.equal(withOverlay.overlay_amount, 3200);

  const metGuarantee = computeTournamentOverlay({
    guaranteed_pool: 5000,
    current_entries: 40,
    buyin_amount: 200,
    actual_prizepool: 8000,
  });
  assert.equal(metGuarantee.prize_pool, 8000);
  assert.equal(metGuarantee.overlay_amount, 0);

  const nowMs = Date.parse('2026-12-03T15:10:00.000Z');
  const ticker = buildHighHandTicker(
    [{ id: 'hh1', player_name: 'Jordan Kovacs', hand_rank: 'Aces Full Of Kings', prize_amount: 500, table_number: 3, status: 'active' }],
    nowMs
  );
  assert.equal(ticker.player_name, 'Jordan K.');
  assert.equal(ticker.prize_amount, 500);
  assert.equal(ticker.table_number, 3);
  assert.equal(ticker.next_payout_at, '2026-12-03T15:30:00.000Z');
});

test('resolveSocialPageBySlugOrId resolves slugless clubs via computed canonical slug', async () => {
  const fakePages = [
    { id: 'ade03c3d-7b02-4146-9bc2-a2f03da87bee', name: 'Midway Union', slug: null, page_type: 'club', is_public: true },
    { id: '1170f414-0c80-43ea-bf06-ce3ec3680b81', name: 'The Felt Society', slug: 'the-felt-society', page_type: 'club', is_public: true },
  ];
  const mockSb = {
    from() {
      const filters = [];
      const q = {
        select() { return q; },
        eq(k, v) { filters.push((r) => r[k] === v); return q; },
        in(k, vals) { filters.push((r) => vals.includes(r[k])); return q; },
        limit() { return Promise.resolve({ data: fakePages.filter((r) => filters.every((f) => f(r))), error: null }); },
        maybeSingle() { return Promise.resolve({ data: fakePages.find((r) => filters.every((f) => f(r))) || null, error: null }); },
      };
      return q;
    },
  };
  assert.equal(resolveCanonicalClubSlug(fakePages[0]), 'midway-union');
  const found = await resolveSocialPageBySlugOrId(mockSb, 'midway-union');
  assert.equal(found?.id, 'ade03c3d-7b02-4146-9bc2-a2f03da87bee');
});

test('applyRealtimeFloorDelta patches tables, sessions, waitlists, and high hands incrementally with PII redaction', () => {
  const initial = {
    show_player_names: true,
    games: [
      {
        id: 't1',
        venue_id: 1996,
        source: 'commander',
        raw_table_number: 4,
        table_number: 'Table 4',
        game_type: 'NLH',
        stakes: '2/5',
        max_seats: 9,
        seated_count: 1,
        open_seats: 8,
        status: 'running',
        seats: [{ id: 's1', seat_number: 1, player_name: 'Alice M.', status: 'reserved' }],
      },
    ],
    waitlists: [],
    high_hands: [],
    summary: { tables_running: 1, total_seated: 1, open_seats: 8, total_waiting: 0 },
  };

  // Session INSERT updates seated count & redacts full last name
  const r1 = applyRealtimeFloorDelta(initial, {
    table: 'commander_table_sessions',
    eventType: 'INSERT',
    new: { id: 's2', table_number: 4, seat_number: 2, player_name: 'Robert Zimmerman', status: 'active' },
  });
  assert.equal(r1.needsFullRefresh, false);
  assert.equal(r1.floor.summary.total_seated, 2);
  assert.equal(r1.floor.summary.open_seats, 7);
  assert.equal(r1.floor.games[0].seats[1].player_name, 'Robert Z.');

  // Waitlist INSERT increments total_waiting with First L. redaction
  const r2 = applyRealtimeFloorDelta(r1.floor, {
    table: 'commander_waitlist',
    eventType: 'INSERT',
    new: { id: 'w1', game_type: 'NLH', stakes: '2/5', player_name: 'Sarah Connor', status: 'waiting', position: 1 },
  });
  assert.equal(r2.needsFullRefresh, false);
  assert.equal(r2.floor.summary.total_waiting, 1);
  assert.equal(r2.floor.waitlists[0].players[0].player_name, 'Sarah C.');

  // High hand INSERT updates high_hand_ticker
  const r3 = applyRealtimeFloorDelta(r2.floor, {
    table: 'commander_high_hands',
    eventType: 'INSERT',
    new: { id: 'hh9', player_name: 'Daniel Negreanu', hand_rank: 'Quad Jacks', prize_amount: 750, table_number: 4, status: 'active' },
  });
  assert.equal(r3.needsFullRefresh, false);
  assert.equal(r3.floor.high_hand_ticker.player_name, 'Daniel N.');
  assert.equal(r3.floor.high_hand_ticker.prize_amount, 750);
});

test('Wave 3 APIs, Wall-TV display, rewards, canary, and UI wiring invariants hold', () => {
  const liveClubsApi = read('pages/api/social/live-clubs.js');
  assert.match(liveClubsApi, /isSyntheticTestClub/);
  assert.match(liveClubsApi, /canonical_slug/);

  const pagesApi = read('pages/api/social/pages/index.js');
  assert.match(pagesApi, /isSyntheticTestClub/);

  const gamesApi = read('pages/api/social/pages/games.js');
  assert.match(gamesApi, /resolveSocialPageBySlugOrId/);
  assert.match(gamesApi, /SELF_EXCLUDED/);
  assert.match(gamesApi, /action === 'signal_interest'/);
  assert.match(gamesApi, /action === 'preorder_chips'/);

  const venuesApi = read('pages/api/poker/venues.js');
  assert.match(venuesApi, /active_only/);
  assert.match(venuesApi, /commander_only === 'true'[\s\S]*homeGroups/);

  const rewardsApi = read('pages/api/social/player-club-rewards.js');
  assert.match(rewardsApi, /private, no-store, max-age=0/);
  assert.match(rewardsApi, /requireAuth/);
  assert.match(rewardsApi, /freeroll_progress_pct/);

  const tvPage = read('pages/display/[slug].js');
  assert.match(tvPage, /applyRealtimeFloorDelta/);
  assert.match(tvPage, /speechSynthesis/);
  assert.match(tvPage, /highContrast/);
  assert.match(tvPage, /LivePromoTickerBar/);

  const floorPanel = read('src/components/social/LiveClubFloorPanel.jsx');
  assert.match(floorPanel, /applyRealtimeFloorDelta/);
  assert.match(floorPanel, /LivePromoTickerBar/);
  assert.match(floorPanel, /signal_interest/);
  assert.match(floorPanel, /Wall TV Board/);

  const strip = read('src/components/social/LiveClubsFeedStrip.jsx');
  assert.match(strip, /Show Offline Clubs/);
  assert.match(strip, /LivePromoTickerBar/);

  const passport = read('src/components/social/PlayerPassportCard.jsx');
  assert.match(passport, /\/api\/social\/player-club-rewards/);
  assert.match(passport, /Freeroll Qualification/);

  const pill = read('src/components/social/ActiveWaitlistPill.jsx');
  assert.match(pill, /Share My Table/);
  assert.match(pill, /preorder_chips/);

  const canary = read('scripts/verify-live-triangle.mjs');
  assert.match(canary, /isSyntheticTestClub/);
  assert.match(canary, /\/display\/the-felt-society/);

  const e2e = read('tests/e2e/pnm-social-live-triangle.spec.mjs');
  assert.match(e2e, /mobile-390/);
  assert.match(e2e, /\/display\/the-felt-society/);
});

test('Wave 3 UI components have zero tildes, zero em-dashes, and zero prohibited palette hues', () => {
  const uiFiles = [
    'src/components/social/LivePromoTickerBar.jsx',
    'pages/display/[slug].js',
    'src/components/social/LiveClubsFeedStrip.jsx',
    'src/components/social/PlayerPassportCard.jsx',
    'src/components/social/ActiveWaitlistPill.jsx',
  ];
  const bannedHues = /#(?:eab308|f59e0b|fbbf24|fde047|a855f7|8b5cf6|c084fc|ec4899|f472b6|d946ef|ff00ff)/i;
  for (const f of uiFiles) {
    const src = read(f);
    assert.doesNotMatch(src, bannedHues, `${f} must not use prohibited yellow/gold/amber/purple/pink hues`);
    assert.doesNotMatch(src, /\u2014/, `${f} must not contain em-dashes`);
    assert.doesNotMatch(src, /~\{?\d/, `${f} must not contain tilde (~) approximation copy`);
  }
});
