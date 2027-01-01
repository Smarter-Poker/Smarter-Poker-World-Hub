import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { learnedScale, learnedScales } from '../src/lib/poker-near-me/learnedTables.mjs';
import { usualTablesByGame } from '../src/lib/poker-near-me/usualTables.mjs';

const night = '2027-01-09T02:00:00Z';
const room = { id: 7, timezone: 'America/Chicago', hours: '24/7', venue_type: 'casino', poker_tables: 20 };
const games = [{ game_name: '1/3 No Limit Holdem', runs_schedule: 'Always' }, { game_name: '2/5 No Limit Holdem', runs_schedule: 'Always' }];
const report = (user_id, table_count, over = {}) => ({ venue_id: 7, user_id, stakes: '1/3', game_type: 'No Limit Holdem', table_count, created_at: night, ...over });

test('five reports from three players move a room, never past double, and a hopeless guess shows no number', () => {
  assert.equal(learnedScale(['a', 'a', 'b', 'b', 'c'].map((user) => report(user, 2)), games, room).scale, 2);
  assert.equal(learnedScale(['a', 'a', 'b', 'b', 'c'].map((user) => report(user, 3)), games, room).scale, 2);
  assert.equal(learnedScale(['a', 'a', 'b', 'b', 'c'].map((user) => report(user, 9)), games, room).scale, 0);
  assert.equal(learnedScale(['a', 'a', 'b', 'b', 'c'].map((user) => report(user, 1)), games, room).scale, 1);
  const before = usualTablesByGame(games, room, Date.parse(night)).reduce((a, b) => a + b, 0);
  const after = usualTablesByGame(games.map((game) => ({ ...game, runs_schedule: 'One or two tables' })), { ...room, usual_scale: 1 }, Date.parse(night)).reduce((a, b) => a + b, 0);
  assert.ok(before <= after);
  assert.ok(usualTablesByGame(games, { ...room, usual_scale: 0.5 }, Date.parse(night)).reduce((a, b) => a + (b || 0), 0) < before);
});

test('one player, or a game the room does not list, moves nothing', () => {
  assert.equal(learnedScale(Array.from({ length: 30 }, () => report('a', 9)), games, room), null);
  assert.equal(learnedScale(['a', 'b'].flatMap((user) => Array.from({ length: 9 }, () => report(user, 9))), games, room), null);
  assert.equal(learnedScale(['a', 'b', 'c', 'd', 'e'].map((user) => report(user, 9, { stakes: '100/200' })), games, room), null);
  assert.deepEqual(learnedScales([], games.map((game) => ({ ...game, bravo_slug: 'x' })), () => room), {});
});

test('the feed uses it, and a failed read leaves the plain estimate', () => {
  const route = fs.readFileSync(new URL('../pages/api/poker/live-tables.js', import.meta.url), 'utf8');
  assert.equal((route.match(/recentPlayerReports\(supabase, \w+\)\.catch\(\(\) => \[\]\)/g) || []).length, 2);
  assert.doesNotMatch(route, /res\.[^\n]*playerReports/, 'who reported never leaves the server');
});

test('a room that closed since the last release shows no tables', async () => {
  const route = fs.readFileSync(new URL('../pages/api/poker/live-tables.js', import.meta.url), 'utf8');
  assert.match(route, /from\('poker_venues'\)\.select\('id, hours'\)/);
  assert.match(route, /shutRooms\.has\(id\) && \{ hours: shutRooms\.get\(id\) \}/);
  const { usualTablesByGame } = await import('../src/lib/poker-near-me/usualTables.mjs');
  const always = [{ runs: 'Always' }];
  const open = { timezone: 'America/New_York', hours: '24/7' };
  const evening = Date.parse('2027-01-02T01:00:00Z');
  assert.deepEqual(usualTablesByGame(always, open, evening), [1]);
  for (const hours of ['Listed as temporarily closed (call before you go)', 'Reported closed until further notice (call before you go)']) {
    assert.deepEqual(usualTablesByGame(always, { ...open, hours }, evening), [null]);
  }
});
