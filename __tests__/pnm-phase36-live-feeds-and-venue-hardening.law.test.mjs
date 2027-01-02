import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { fetchLiveClubFloorDetail } from '../src/lib/social/clubLiveSnapshot.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function createMockSupabase(tableResults) {
  const seenFilters = [];
  return {
    seenFilters,
    from(table) {
      const state = { table, filters: [] };
      const q = {
        select: () => q,
        eq: (c, v) => { state.filters.push(['eq', c, v]); return q; },
        in: (c, v) => { state.filters.push(['in', c, v]); return q; },
        is: (c, v) => { state.filters.push(['is', c, v]); return q; },
        or: (e) => { state.filters.push(['or', e]); return q; },
        gte: (c, v) => { state.filters.push(['gte', c, v]); return q; },
        order: () => q,
        limit: () => q,
        maybeSingle: () => {
          seenFilters.push(state);
          return Promise.resolve({ data: tableResults[table]?.[0] ?? null, error: null });
        },
        then: (resolve, reject) => {
          seenFilters.push(state);
          return Promise.resolve({ data: tableResults[table] ?? [], error: null }).then(resolve, reject);
        },
      };
      return q;
    },
  };
}

test('Phase 36: fetchLiveClubFloorDetail excludes >24h stale commander_games, filters broadcast_to_smarter=false & is_test_data tournaments, and drops voided/cancelled/rejected high hands', async () => {
  const nowIso = new Date().toISOString();
  const staleIso = '2026-01-01T00:00:00Z';
  const sb = createMockSupabase({
    commander_tournaments: [
      { id: 't-real', venue_id: 1828, name: 'Daily NLH', status: 'running', buyin_amount: 100, scheduled_start: nowIso, broadcast_to_smarter: null, settings: null },
      { id: 't-private', venue_id: 1828, name: 'Private Event', status: 'running', buyin_amount: 100, scheduled_start: nowIso, broadcast_to_smarter: false, settings: null },
      { id: 't-test', venue_id: 1828, name: 'QA Test', status: 'running', buyin_amount: 100, scheduled_start: nowIso, broadcast_to_smarter: true, settings: { is_test_data: true } },
    ],
    commander_high_hands: [
      { id: 'hh-ok', venue_id: 1828, player_name: 'Alice Smith', hand_rank: 'Quad Aces', prize_amount: 500, status: 'verified', created_at: nowIso },
      { id: 'hh-void', venue_id: 1828, player_name: 'Bob Jones', hand_rank: 'Royal Flush', prize_amount: 1000, status: 'voided', created_at: nowIso },
      { id: 'hh-cancel', venue_id: 1828, player_name: 'Carol Lee', hand_rank: 'Straight Flush', prize_amount: 250, status: 'cancelled', created_at: nowIso },
    ],
    commander_games: [
      { id: 'g-stale', venue_id: 1828, table_id: 'tbl-stale', status: 'running', created_at: staleIso },
      { id: 'g-fresh', venue_id: 1828, table_id: 'tbl-fresh', status: 'running', created_at: nowIso },
    ],
    commander_tables: [
      { id: 'tbl-stale', venue_id: 1828, table_number: 1, max_seats: 9, status: 'in_use', mode: 'cash', game_type: 'NLH', stakes: '1/2' },
      { id: 'tbl-fresh', venue_id: 1828, table_number: 2, max_seats: 9, status: 'in_use', mode: 'cash', game_type: 'NLH', stakes: '2/5' },
    ],
    commander_table_sessions: [],
    commander_waitlist: [],
  });

  const detail = await fetchLiveClubFloorDetail(sb, { id: 'sp-1', linked_venue_id: '1828' });

  // Stale (>24h) commander_games row must NOT keep tbl-stale alive
  assert.deepEqual(detail.games.map((g) => g.id), ['tbl-fresh']);

  // Only verified/active high hands survive; voided/cancelled are stripped
  assert.equal(detail.high_hands.length, 1);
  assert.equal(detail.high_hands[0].id, 'hh-ok');
  assert.equal(detail.summary.high_hands_count, 1);

  // Null broadcast_to_smarter survives; false & is_test_data=true are excluded
  assert.equal(detail.summary.active_tournaments_count, 1);
  assert.deepEqual(detail.active_tournaments.map((t) => t.id), ['t-real']);
});

test('Phase 36: public/venue/[id], embed/daily-tournaments, commander/venues/[id], and daily-tournaments Near-Me-Now hardening', () => {
  const pubVenue = read('pages/api/public/venue/[id].js');
  const broadcastMatches = pubVenue.match(/\.or\('broadcast_to_smarter\.is\.null,broadcast_to_smarter\.eq\.true'\)/g) || [];
  assert.ok(broadcastMatches.length >= 2, 'both social_pages and poker_venues branches must filter broadcast_to_smarter');
  assert.match(pubVenue, /t\.settings\.is_test_data === true/);
  assert.match(pubVenue, /'hand_for_hand'/);

  const embedDaily = read('pages/embed/daily-tournaments.js');
  assert.match(embedDaily, /applyListedRoomFilter/);
  assert.match(embedDaily, /isListedRoom\(v\)/);
  assert.match(embedDaily, /isServableDailyTournamentRow\(r\)/);

  assert.match(embedDaily, /select\('[^']*event_date[^']*flags/);
  // The town page reads no rows of its own since 2027-01-02: the schedule API decides what may be shown.
  const town = read('pages/api/growth/home-city.js');
  assert.match(town, /nextTournamentsAt\(/);
  assert.doesNotMatch(town, /from\('venue_daily_tournaments'\)/);

  const cmdVenuePage = read('pages/hub/commander/venues/[id].js');
  assert.match(cmdVenuePage, /View Club Social Page/);
  assert.match(cmdVenuePage, /isVerifiedOwner/);
  assert.match(cmdVenuePage, /promo\.prize_amount \?\? promo\.prize_value/);
  assert.match(cmdVenuePage, /venue\.total_tables \|\| venue\.poker_tables/);
  assert.match(cmdVenuePage, /Number\.isFinite\(Number\(venue\.rating\)\)/);
  assert.match(cmdVenuePage, /'hand_for_hand'/);

  const dailyApi = read('pages/api/poker/daily-tournaments.js');
  assert.match(dailyApi, /const scheduledMs = ct\.scheduled_start \? Date\.parse\(ct\.scheduled_start\) : NaN/);
  assert.match(dailyApi, /Math\.round\(\(scheduledMs - now\.getTime\(\)\) \/ 60000\)/);
});

test('both Commander venue paths exclude expired registrations before the limit and retain live games', () => {
  const queries = read('pages/api/public/venue/[id].js').split(".from('commander_tournaments')").slice(1);
  assert.equal(queries.length, 2);
  for (const query of queries) {
    const filters = query.split(".order('scheduled_start'")[0];
    assert.ok(filters.includes("broadcast_to_smarter.is.null,broadcast_to_smarter.eq.true"));
    assert.ok(filters.includes('status.in.(running,paused,break,hand_for_hand,final_table),scheduled_start.gte.${new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString()}'));
  }
});
