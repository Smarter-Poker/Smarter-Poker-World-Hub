/** Owner order 2027-01-02: one quiet source must not empty every table count, and only phones in the room are paid. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENOUGH, keepListings, listingRows, withSavedListings } from '../src/lib/poker-near-me/listingsBackup.mjs';
import { agreeingReport, isAtRoom, rewardAgreement } from '../src/lib/poker-near-me/tableReportReward.mjs';
import { withUsualTables } from '../src/lib/poker-near-me/usualTables.mjs';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const listing = (room, game = 0) => ({ bravo_slug: `room-${room}`, venue_name: `Room ${room}`, game_name: `1/${game + 2} No Limit Holdem`, buyin_range: null, runs_schedule: 'Always', source: 'pokeratlas', observation_kind: 'catalog' });
const day = Array.from({ length: 300 }, (_, room) => [0, 1, 2, 3].map((game) => listing(room, game))).flat();
const savedAt = '2027-01-02T12:12:00.000Z';
const copy = JSON.stringify({ saved_at: savedAt, rows: day.map((row) => [row.bravo_slug, row.venue_name, row.game_name, row.buyin_range, row.runs_schedule, row.source]) });

function db({ rows = [], value = null, count = 0 }) {
  const wrote = [];
  return { wrote, from: (table) => {
    const query = { select: (_, options) => { query.head = options?.head; return query; }, eq: () => query, gte: () => query, order: () => query,
      range: async (from, to) => ({ data: rows.slice(from, to + 1), error: null }),
      maybeSingle: async () => ({ data: value ? { value, updated_at: savedAt } : null, error: null }),
      upsert: async (row) => { wrote.push([table, row]); return { error: null }; },
      then: (ok, no) => Promise.resolve({ count, error: null }).then(ok, no) };
    return query;
  } };
}

test('the copy is taken once a day, and a thin read never replaces a good one', async () => {
  const at = Date.parse(savedAt);
  const full = db({ rows: day });
  assert.deepEqual(await keepListings(full, { nowMs: at }), { kept: 1200 });
  assert.equal(full.wrote[0][1].key, 'pnm_listings_backup');
  assert.equal(listingRows(full.wrote[0][1].value, at + 1000).length, 1200);
  const thin = db({ rows: day.slice(0, ENOUGH.games - 1) });
  assert.equal((await keepListings(thin, { nowMs: at })).kept, 0);
  assert.equal(thin.wrote.length, 0);
  // An hour later today's copy is there; the next day's run, or the first hour after a missed one, takes another.
  assert.deepEqual(await keepListings(db({ rows: day, value: copy }), { nowMs: at + 3600_000 }), { skipped: true });
  assert.deepEqual(await keepListings(db({ rows: day, value: copy }), { nowMs: at + 24 * 3600_000 }), { kept: 1200 });
  assert.deepEqual(await keepListings(db({ rows: day, value: copy }), { nowMs: at + 29 * 3600_000 }), { kept: 1200 });
  assert.deepEqual(await keepListings(null, { nowMs: at + 10 * 60_000 }), { skipped: true });
});

test('a quiet source keeps every room estimated, and a live one is never mixed with old rows', async () => {
  const nowMs = Date.parse('2027-01-05T02:00:00Z');
  const alive = await withSavedListings(db({ value: copy }), day, { nowMs });
  assert.equal(alive.saved, false);
  assert.equal(alive.rows, day);
  const quiet = await withSavedListings(db({ value: copy }), [listing(1)], { nowMs });
  assert.equal(quiet.saved, true);
  assert.equal(new Set(quiet.rows.map((row) => row.bravo_slug)).size, 300);
  assert.equal(quiet.rows.filter((row) => row.bravo_slug === 'room-1').length, 1, 'a room still being read keeps its fresh rows');
  const estimated = withUsualTables(quiet.rows, () => ({ id: 1, timezone: 'America/Chicago', hours: 'Open 24 Hours' }), nowMs);
  assert.ok(estimated.filter((row) => row.observation_kind === 'modeled').length > 300);
});

test('one missing room is not a quiet source, and a copy over a month old is not used', async () => {
  const nowMs = Date.parse('2027-01-05T03:00:00Z');
  const only = (row) => row.bravo_slug === 'room-9';
  assert.deepEqual((await withSavedListings(db({ value: copy, count: 3000 }), [], { nowMs, only })).rows, []);
  assert.equal((await withSavedListings(db({ value: copy, count: 0 }), [], { nowMs, only })).rows.length, 4);
  assert.deepEqual(listingRows(copy, Date.parse('2027-02-03T12:13:00Z')), []);
  assert.deepEqual(listingRows('not json'), []);
});

test('the copy never hides that the source went quiet', () => {
  assert.match(read('pages/api/poker/live-tables.js'), /listings_saved: listingsSaved/);
  assert.match(read('src/lib/ops/pokerNearMeWatch.mjs'), /listings_saved !== true/);
  assert.match(read('pages/api/cron/critical-pager.js'), /await keepListings\(sb\)/);
});

const room = { latitude: '41.5700', longitude: '-87.6700' };
test('at the room means within a mile, by a phone that knows where it is', () => {
  assert.equal(isAtRoom(room, { lat: 41.571, lng: -87.671, accuracy: 30 }), true);
  for (const here of [null, {}, { lat: 41.571, lng: -87.671 }, { lat: '41.571', lng: '-87.671', accuracy: 30 }, { lat: 41.60, lng: -87.67, accuracy: 30 }, { lat: 41.571, lng: -87.671, accuracy: 5000 }, { lat: 0, lng: 0, accuracy: 1 }]) assert.equal(isAtRoom(room, here), false, JSON.stringify(here));
  assert.equal(isAtRoom({ latitude: null, longitude: null }, { lat: 41.571, lng: -87.671, accuracy: 30 }), false);
});

test('nobody is paid unless both phones were there, and the game still counts as confirmed', async () => {
  const now = new Date('2027-01-02T20:00:00Z');
  const pay = async (mineThere, otherThere) => {
    const paid = []; let agreed = 0;
    const supabase = { from: (table) => {
      const q = { select: (_, o) => { q.o = o; return q; }, eq: () => q, neq: () => q, gte: () => q, in: () => q, contains: () => q, order: () => q, limit: () => q,
        then: (ok, no) => Promise.resolve(table === 'live_games' ? { data: [{ user_id: 'b', stakes: '1/3', game_type: 'NLH', table_count: 3, at_room: otherThere, created_at: now.toISOString() }], error: null }
          : table === 'profiles' ? { data: [{ id: 'a', created_at: '2026-01-01' }, { id: 'b', created_at: '2026-01-01' }], error: null }
            : table === 'poker_venues' ? { data: [room], error: null } : { count: 0, error: null }).then(ok, no) };
      return q; } };
    await rewardAgreement({ supabase, now, onAgreed: () => { agreed += 1; }, mine: { user_id: 'a', venue_id: 1, stakes: '1/3', game_type: 'NLH', table_count: 3, at_room: mineThere, created_at: now.toISOString() },
      award: async (_, call) => { paid.push(call.p_user_id); return { ok: true, data: { success: true, awarded: 25 } }; } });
    return [paid.length, agreed];
  };
  assert.deepEqual(await pay(true, true), [2, 1]);
  assert.deepEqual(await pay(true, false), [0, 1]);
  assert.deepEqual(await pay(false, true), [0, 1]);
  const mine = { user_id: 'a', stakes: '1/3', game_type: 'NLH', table_count: 3, created_at: now.toISOString() };
  const other = (user_id, at_room, minutes) => ({ ...mine, user_id, at_room, created_at: new Date(now - minutes * 60000).toISOString() });
  assert.equal(agreeingReport(mine, [other('sofa', false, 1), other('there', true, 20)]).user_id, 'there');
});

test('the position is compared once and never stored', () => {
  const route = read('pages/api/poker/live-games.js');
  assert.match(route, /at_room: isAtRoom\(venueRow, req\.body\?\.here\)/);
  assert.equal((route.match(/\.here\b/g) || []).length, 1);
  assert.doesNotMatch(route.match(/PUBLIC_LIVE_GAME_COLUMNS =([\s\S]*?);/)[1], /at_room|user_id/);
  assert.match(read('src/components/poker-near-me/ReportTables.jsx'), /Your Location Is Checked Once And Never Saved/);
});
