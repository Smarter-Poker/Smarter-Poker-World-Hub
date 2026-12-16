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

test('Phase 36: fetchLiveClubFloorDetail bounds commander_games freshness, filters is_test_data tournaments, and drops voided/cancelled/rejected high hands', async () => {
  const nowIso = new Date().toISOString();
  const sb = createMockSupabase({
    commander_tournaments: [
      { id: 't-real', venue_id: 1828, name: 'Daily NLH', status: 'running', buyin_amount: 100, scheduled_start: nowIso, settings: null },
      { id: 't-test', venue_id: 1828, name: 'QA Test', status: 'running', buyin_amount: 100, scheduled_start: nowIso, settings: { is_test_data: true } },
    ],
    commander_high_hands: [
      { id: 'hh-ok', venue_id: 1828, player_name: 'Alice Smith', hand_rank: 'Quad Aces', prize_amount: 500, status: 'verified', created_at: nowIso },
      { id: 'hh-void', venue_id: 1828, player_name: 'Bob Jones', hand_rank: 'Royal Flush', prize_amount: 1000, status: 'voided', created_at: nowIso },
      { id: 'hh-cancel', venue_id: 1828, player_name: 'Carol Lee', hand_rank: 'Straight Flush', prize_amount: 250, status: 'cancelled', created_at: nowIso },
    ],
    commander_games: [],
    commander_tables: [],
    commander_table_sessions: [],
    commander_waitlist: [],
  });

  const detail = await fetchLiveClubFloorDetail(sb, { id: 'sp-1', linked_venue_id: '1828' });

  // commander_games must have a SQL >= created_at freshness filter
  const gamesQuery = sb.seenFilters.find((f) => f.table === 'commander_games');
  assert.ok(gamesQuery, 'commander_games must be queried');
  assert.ok(
    gamesQuery.filters.some(([op, col]) => op === 'gte' && col === 'created_at'),
    'commander_games query must enforce 24h created_at freshness cutoff',
  );

  // commander_tournaments must allow broadcast_to_smarter IS NULL or true
  const tourneyQuery = sb.seenFilters.find((f) => f.table === 'commander_tournaments');
  assert.ok(
    tourneyQuery.filters.some(([op, expr]) => op === 'or' && String(expr).includes('broadcast_to_smarter.is.null')),
    'commander_tournaments must include broadcast_to_smarter IS NULL',
  );

  // Only verified/active high hands survive; voided/cancelled are stripped
  assert.equal(detail.high_hands.length, 1);
  assert.equal(detail.high_hands[0].id, 'hh-ok');
  assert.equal(detail.summary.high_hands_count, 1);

  // Only non-test tournament counts in summary
  assert.equal(detail.summary.active_tournaments_count, 1);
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

  const cmdVenuePage = read('pages/hub/commander/venues/[id].js');
  assert.doesNotMatch(cmdVenuePage, /\/manage`/);
  assert.match(cmdVenuePage, /promo\.prize_amount \?\? promo\.prize_value/);
  assert.match(cmdVenuePage, /venue\.total_tables \|\| venue\.poker_tables/);
  assert.match(cmdVenuePage, /Number\.isFinite\(Number\(venue\.rating\)\)/);
  assert.match(cmdVenuePage, /'hand_for_hand'/);

  const dailyApi = read('pages/api/poker/daily-tournaments.js');
  assert.match(dailyApi, /const scheduledMs = ct\.scheduled_start \? Date\.parse\(ct\.scheduled_start\) : NaN/);
  assert.match(dailyApi, /Math\.round\(\(scheduledMs - now\.getTime\(\)\) \/ 60000\)/);
});
