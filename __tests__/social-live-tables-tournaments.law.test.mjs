/**
 * Regression & contract suite for World Hub real-time live social table sync:
 *  - Cash tables hydrate real member/profile avatars & club_logo_url (never letter circles)
 *  - Cash tables NEVER display player time remaining / session timers in LivePokerTableOval
 *  - Tournaments hydrate live_tables with seated players, avatars, and chip stacks (never "$" on chips)
 *  - Realtime subscriptions listen to commander_tournaments, commander_tournament_entries, and club_game_seats
 *  - Black-rail, bubble-free ocean-blue felt asset exists and is referenced by LivePokerTableOval
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchLiveClubFloorDetail } from '../src/lib/social/clubLiveSnapshot.mjs';
import { applyRealtimeFloorDelta } from '../src/lib/social/realtimeFloorPatch.mjs';
import { resolveSocialPlayerAvatar, fallbackSocialPlayerAvatar } from '../src/lib/social/playerAvatar.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function makeMockSupabase(tables) {
  function queryFor(tableName) {
    const state = { filters: [], limit: null };
    const api = {
      select() { return api; },
      eq(col, val) { state.filters.push((r) => String(r[col]) === String(val)); return api; },
      neq(col, val) { state.filters.push((r) => String(r[col]) !== String(val)); return api; },
      in(col, vals) {
        const set = new Set((vals || []).map(String));
        state.filters.push((r) => set.has(String(r[col])));
        return api;
      },
      is(col, val) {
        state.filters.push((r) => (val === null ? r[col] == null : r[col] === val));
        return api;
      },
      gte(col, val) {
        state.filters.push((r) => String(r[col] || '') >= String(val));
        return api;
      },
      order() { return api; },
      limit(n) { state.limit = n; return api; },
      then(resolve, reject) {
        try {
          let rows = (tables[tableName] || []).filter((r) => state.filters.every((fn) => fn(r)));
          if (state.limit != null) rows = rows.slice(0, state.limit);
          resolve({ data: rows, error: null });
        } catch (err) {
          reject(err);
        }
      },
    };
    return api;
  }
  return { from: (t) => queryFor(t) };
}

test('fetchLiveClubFloorDetail hydrates Commander cash avatars, club_logo_url, and live tournament tables with chip stacks', async () => {
  const nowMs = Date.parse('2026-12-13T20:00:00Z');
  const fresh = '2026-12-13T19:30:00Z';
  const supabase = makeMockSupabase({
    commander_tables: [
      { id: 't1', venue_id: 77, table_number: 1, table_name: 'Table 1', max_seats: 9, status: 'in_use', mode: 'cash', game_type: 'NLH', stakes: '1/2' },
      { id: 't4', venue_id: 77, table_number: 4, table_name: 'Table 4', max_seats: 9, status: 'in_use', mode: 'tournament', tournament_id: 'tr-1' },
    ],
    commander_table_sessions: [
      { id: 's1', venue_id: 77, table_number: 1, seat_number: 2, player_name: 'Emily Nakamura', member_id: 'm1', started_at: fresh, status: 'active', time_allocated_minutes: 120, time_added_minutes: 0 },
      { id: 's2', venue_id: 77, table_number: 1, seat_number: 5, player_name: 'David Okonkwo', member_id: 'm2', started_at: fresh, status: 'active', time_allocated_minutes: 60, time_added_minutes: 0 },
    ],
    commander_dealer_rotations: [
      { venue_id: 77, table_number: 1, dealer_name: 'Natasha Petrov', started_at: fresh, ended_at: null },
      { venue_id: 77, table_number: 4, dealer_name: 'James Rodriguez', started_at: fresh, ended_at: null },
    ],
    commander_tournaments: [
      { id: 'tr-1', venue_id: 77, name: 'Sunday Deepstack', tournament_type: 'NLH', buyin_amount: 150, status: 'running', broadcast_to_smarter: true, current_entries: 42, players_remaining: 18, current_level: 7 },
    ],
    commander_tournament_entries: [
      { id: 'e1', tournament_id: 'tr-1', player_id: 'u-t1', member_id: 'm3', player_name: 'Sarah Chen', table_number: 4, seat_number: 1, current_chips: 45200, status: 'seated' },
      { id: 'e2', tournament_id: 'tr-1', player_id: null, member_id: null, player_name: 'Marcus Bell', table_number: 4, seat_number: 3, current_chips: null, status: 'active' },
    ],
    commander_members: [
      { id: 'm1', user_id: 'u1', photo_url: 'https://cdn.smarter.poker/photos/emily.jpg' },
      { id: 'm2', user_id: 'u2', photo_url: null },
      { id: 'm3', user_id: 'u-t1', photo_url: null },
    ],
    profiles: [
      { id: 'u2', avatar_url: 'https://cdn.smarter.poker/avatars/david.png' },
      { id: 'u-t1', avatar_url: 'https://cdn.smarter.poker/avatars/sarah.png' },
    ],
    commander_venue_settings: [
      { venue_id: 77, room_open: true, venue_type: 'texas', show_player_names_on_display: true, club_logo_url: 'https://cdn.smarter.poker/clubs/jaqk.png' },
    ],
    commander_games: [
      { id: 'g1', venue_id: 77, table_id: 't1', status: 'running' },
    ],
  });

  const floor = await fetchLiveClubFloorDetail(supabase, { id: 'page-77', linked_venue_id: 77 }, { nowMs });

  assert.equal(floor.club_logo_url, 'https://cdn.smarter.poker/clubs/jaqk.png');
  assert.equal(floor.games.length, 1);
  assert.equal(floor.games[0].seats[0].player_name, 'Emily N.');
  assert.equal(floor.games[0].seats[0].player_id, null);
  assert.equal(floor.games[0].seats[0].avatar_url, 'https://cdn.smarter.poker/photos/emily.jpg');
  assert.equal(floor.games[0].seats[1].player_name, 'David O.');
  assert.equal(floor.games[0].seats[1].avatar_url, 'https://cdn.smarter.poker/avatars/david.png');

  assert.equal(floor.active_tournaments.length, 1);
  const tr = floor.active_tournaments[0];
  assert.equal(tr.live_tables.length, 1);
  assert.equal(tr.live_tables[0].table_number, 'Table 4');
  assert.equal(tr.live_tables[0].dealer_name, 'James R.');
  assert.equal(tr.live_tables[0].seats.length, 2);
  assert.equal(tr.live_tables[0].seats[0].player_name, 'Sarah C.');
  assert.equal(tr.live_tables[0].seats[0].player_id, null);
  assert.equal(tr.live_tables[0].seats[0].avatar_url, 'https://cdn.smarter.poker/avatars/sarah.png');
  assert.equal(tr.live_tables[0].seats[0].current_chips, 45200);
  assert.equal(tr.live_tables[0].seats[1].player_name, 'Marcus B.');
  assert.equal(tr.live_tables[0].seats[1].current_chips, null);
});

test('resolveSocialPlayerAvatar uses real photo when valid and deterministic illustrated avatar otherwise', () => {
  assert.equal(resolveSocialPlayerAvatar('https://example.com/p.jpg', 's1'), 'https://example.com/p.jpg');
  const fallbackA = resolveSocialPlayerAvatar(null, 'Table 1-s1-Emily N.');
  const fallbackB = resolveSocialPlayerAvatar('', 'Table 1-s1-Emily N.');
  assert.equal(fallbackA, fallbackB);
  assert.match(fallbackA, /^\/avatars\/free\/[a-z]+\.webp$/);
  assert.equal(fallbackSocialPlayerAvatar('seed-1'), fallbackSocialPlayerAvatar('seed-1'));
});

test('applyRealtimeFloorDelta triggers refresh for tournament tables and preserves cash seat avatars', () => {
  const prev = {
    show_player_names: true,
    games: [
      {
        id: 't1',
        source: 'commander',
        raw_table_number: 1,
        max_seats: 9,
        seated_count: 1,
        open_seats: 8,
        status: 'running',
        seats: [{ id: 's1', seat_number: 1, player_name: 'Emily N.', avatar_url: 'https://cdn.example/emily.png', status: 'reserved' }],
      },
    ],
    waitlists: [],
    high_hands: [],
    summary: { tables_running: 1, total_seated: 1, open_seats: 8, total_waiting: 0 },
  };

  const tourneyTableChange = applyRealtimeFloorDelta(prev, {
    table: 'commander_tables',
    eventType: 'UPDATE',
    new: { id: 't4', mode: 'tournament', status: 'in_use', table_number: 4 },
  });
  assert.equal(tourneyTableChange.needsFullRefresh, true);

  const seatUpdate = applyRealtimeFloorDelta(prev, {
    table: 'commander_table_sessions',
    eventType: 'UPDATE',
    new: { id: 's1', table_number: 1, seat_number: 1, player_name: 'Emily Nakamura', status: 'meal_break' },
  });
  assert.equal(seatUpdate.floor.games[0].seats[0].avatar_url, 'https://cdn.example/emily.png');
  assert.equal(seatUpdate.needsFullRefresh, false);
});

test('LivePokerTableOval and LiveClubFloorPanel enforce black-rail felt, avatars, chip stacks without $, no cash timers, and tournament realtime sync', () => {
  const ovalPath = path.join(ROOT, 'src/components/social/LivePokerTableOval.jsx');
  const panelPath = path.join(ROOT, 'src/components/social/LiveClubFloorPanel.jsx');
  const feltPath = path.join(ROOT, 'public/images/club-arena-table/ocean-blue-felt-landscape.webp');

  assert.ok(fs.existsSync(feltPath), 'black-rail felt asset must exist in World Hub public/');
  const feltBytes = fs.readFileSync(feltPath);
  assert.equal(feltBytes.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(feltBytes.subarray(8, 12).toString('ascii'), 'WEBP');

  const ovalSrc = fs.readFileSync(ovalPath, 'utf8');
  assert.match(ovalSrc, /ocean-blue-felt-landscape\.webp/);
  assert.match(ovalSrc, /resolveSocialPlayerAvatar/);
  assert.match(ovalSrc, /formatChipStack/);
  assert.doesNotMatch(ovalSrc, /time_remaining|time_allocated_minutes|elapsed_seconds/, 'cash social oval must never display player time remaining');
  assert.doesNotMatch(ovalSrc, /\$\{chipsFormatted\}|\$\$\{/, 'chip stacks must never be prefixed with $');

  const panelSrc = fs.readFileSync(panelPath, 'utf8');
  assert.match(panelSrc, /LivePokerTableOval/);
  assert.match(panelSrc, /commander_tournaments/);
  assert.match(panelSrc, /commander_tournament_entries/);
  assert.match(panelSrc, /club_game_seats/);
  assert.match(panelSrc, /Live Tournament Tables/);
});
