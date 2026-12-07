/**
 * Live means now. 2026-12-07: a real room's public page showed 96 seated
 * sessions and 19 waitlist names from February 28 as games running right now.
 * The public live view (venue page, venue cards, Poker Near Me) now ignores
 * seats, waitlist names and dealer pushes older than LIVE_FLOOR_FRESH_MS, and
 * shows a cash table only when it has a fresh seat or an open Commander game.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchLiveClubFloorDetail, LIVE_FLOOR_FRESH_MS, liveCashTables } from '../src/lib/social/clubLiveSnapshot.mjs';
import { fetchCommanderLiveBridge } from '../src/lib/poker-near-me/commanderBridge.mjs';

function mock(fixtures) {
  return {
    from(table) {
      const ops = [];
      const run = () => {
        let rows = Array.isArray(fixtures[table]) ? [...fixtures[table]] : [];
        for (const [op, col, val] of ops) {
          if (op === 'eq') rows = rows.filter((r) => String(r[col]) === String(val));
          if (op === 'in') { const set = new Set((val || []).map(String)); rows = rows.filter((r) => set.has(String(r[col]))); }
          if (op === 'is') rows = rows.filter((r) => (val === null ? r[col] == null : r[col] === val));
          if (op === 'gte') rows = rows.filter((r) => r[col] != null && String(r[col]) >= String(val));
        }
        return { data: ops.some(([o]) => o === 'maybeSingle') ? rows[0] || null : rows, error: null };
      };
      const b = new Proxy({}, { get(_, k) { if (k === 'then') return (res) => res(run()); return (...a) => { ops.push([k, ...a]); return b; }; } });
      return b;
    },
  };
}

const NOW = Date.parse('2026-12-07T20:00:00Z');
const fresh = new Date(NOW - 2 * 3600 * 1000).toISOString();
const stale = '2026-02-28T20:33:49.990Z';

const fixtures = () => ({
  commander_tables: [
    { id: 't1', venue_id: 9, table_number: 1, max_seats: 9, status: 'in_use', mode: 'cash', game_type: 'nlh', stakes: '1/2' },
    { id: 't2', venue_id: 9, table_number: 2, max_seats: 9, status: 'in_use', mode: 'cash', game_type: 'nlh', stakes: '2/5' },
    { id: 't3', venue_id: 9, table_number: 3, max_seats: 9, status: 'in_use', mode: 'cash', game_type: 'plo', stakes: '1/2' },
  ],
  commander_table_sessions: [
    { id: 's1', venue_id: 9, table_number: 1, seat_number: 1, player_name: 'Ann Fresh', status: 'active', started_at: fresh },
    { id: 's2', venue_id: 9, table_number: 2, seat_number: 1, player_name: 'Bob Stale', status: 'active', started_at: stale },
  ],
  commander_waitlist: [
    { id: 'w1', venue_id: 9, game_type: 'nlh', stakes: '1/2', player_name: 'Cal New', status: 'waiting', created_at: fresh },
    { id: 'w2', venue_id: 9, game_type: 'plo', stakes: '1/2', player_name: 'Dee Old', status: 'waiting', created_at: stale },
  ],
  commander_games: [{ id: 'g3', table_id: 't3', venue_id: 9, status: 'waiting' }],
  commander_dealer_rotations: [], commander_tournaments: [], commander_high_hands: [], commander_venue_settings: [],
  venue_checkins: [], club_live_games: [], club_game_seats: [], tables: [], commander_progressive_jackpots: [],
  poker_venues: [{ id: 9, name: 'Room', commander_enabled: true, is_active: true, is_suppressed: false }],
  commander_home_games: [], commander_home_groups: [],
});

test('the horizon is one day', () => {
  assert.equal(LIVE_FLOOR_FRESH_MS, 24 * 60 * 60 * 1000);
});

test('a table is live only with a fresh seat or an open game on it', () => {
  const tables = fixtures().commander_tables;
  const freshSessions = [{ table_number: 1 }];
  assert.deepEqual(liveCashTables(tables, freshSessions, new Set(['t3'])).map((t) => t.id), ['t1', 't3']);
  assert.deepEqual(liveCashTables(tables, []).map((t) => t.id), []);
});

test('the public venue view shows today and nothing from February', async () => {
  const out = await fetchLiveClubFloorDetail(mock(fixtures()), { id: 'p1', linked_venue_id: '9' }, { nowMs: NOW });
  const ids = out.games.map((g) => g.id).sort();
  assert.deepEqual(ids, ['t1', 't3'], 'stale-only table 2 is not shown as running');
  const json = JSON.stringify(out);
  assert.ok(!json.includes('Bob'), 'a February seat is never shown');
  assert.ok(!json.includes('Dee'), 'a February waitlist name is never shown');
});

test('Poker Near Me shows only the fresh table', async () => {
  const bridge = await fetchCommanderLiveBridge(mock(fixtures()), { nowMs: NOW });
  const json = JSON.stringify(bridge);
  assert.ok(!json.includes('Bob'));
  assert.ok(!json.includes('Dee'));
  const games = bridge.commanderVenues[0]?.games || [];
  assert.equal(games.reduce((n, g) => n + (g.tables_running || 0), 0), 1);
});
