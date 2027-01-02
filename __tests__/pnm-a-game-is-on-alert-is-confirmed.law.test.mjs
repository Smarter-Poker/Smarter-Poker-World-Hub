/**
 * Owner order 2027-01-01. The room page offered an alert nobody ever sent: the tap saved a
 * preference and nothing read it. It is now sent when two different players confirm a game,
 * and only then. Estimates, schedules and one person's word never send it.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tellPlayersGameIsOn, whoToTell } from '../src/lib/poker-near-me/gameOnAlerts.mjs';
import { rewardAgreement } from '../src/lib/poker-near-me/tableReportReward.mjs';
import { surelyShut } from '../src/lib/poker-near-me/openNow.mjs';
import { usualTablesByGame } from '../src/lib/poker-near-me/usualTables.mjs';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const nowMs = Date.parse('2027-01-09T02:00:00Z');
const ago = (hours) => new Date(nowMs - hours * 3600e3).toISOString();
const table = (rows) => {
  const answer = { data: rows, error: null };
  const query = { maybeSingle: async () => ({ data: rows[0] || null, error: null }), then: (ok) => Promise.resolve(answer).then(ok) };
  for (const name of ['select', 'eq', 'neq', 'in', 'contains', 'gte', 'order', 'limit']) query[name] = () => query;
  return query;
};
const db = (tables) => ({ from: (name) => table(tables[name] || []) });
const report = { venue_id: 7, stakes: '$1/$3', game_type: "No Limit Hold'em", table_count: 3 };

test('everyone who asked is told once, and the two who reported are not', async () => {
  const sent = [];
  const told = await tellPlayersGameIsOn({ nowMs, report, reporters: ['r1', 'r2'], notify: async (_, note) => { sent.push(note); return { ok: true }; },
    supabase: db({ poker_venues: [{ id: 7, name: 'River Room' }], page_followers: [{ user_id: 'a' }, { user_id: 'r1' }], poker_near_me_favorites: [{ user_id: 'a' }, { user_id: 'b' }],
      venue_game_alerts: [{ user_id: 'c', game_type: 'NLH 1/3' }, { user_id: 'd', game_type: 'PLO 1/3' }] }) });
  assert.equal(told, 3);
  assert.deepEqual(sent.map((note) => note.userId).sort(), ['a', 'b', 'c']);
  assert.equal(sent[0].title, 'A Game Is On At River Room');
  assert.match(sent[0].body, /Two Players Just Reported It/);
  assert.equal(sent[0].url, '/hub/venues/7');
});

test('one message per room in twenty hours, and three rooms at most', () => {
  const row = (user_id, venue_id, hours) => ({ user_id, created_at: ago(hours), data: { venue_id } });
  assert.deepEqual(whoToTell(['a', 'b'], [row('a', '7', 5)], 7, [], nowMs), ['b']);
  assert.deepEqual(whoToTell(['a'], [row('a', '7', 21)], 7, [], nowMs), ['a']);
  assert.deepEqual(whoToTell(['a'], [row('a', '1', 1), row('a', '2', 2), row('a', '3', 3)], 7, [], nowMs), []);
});

test('it follows two settled players agreeing, and nothing else', async () => {
  const mine = { ...report, user_id: 'r1', created_at: new Date(nowMs).toISOString() };
  const run = async (others, profiles) => {
    let agreed = null;
    await rewardAgreement({ supabase: db({ live_games: others, profiles }), award: async () => ({ ok: true, data: { success: true, awarded: 10 } }), mine, now: new Date(nowMs), onAgreed: (who) => { agreed = who; } });
    return agreed;
  };
  const other = { ...mine, user_id: 'r2' };
  const old = [{ id: 'r1', created_at: ago(99) }, { id: 'r2', created_at: ago(99) }];
  assert.deepEqual(await run([other], old), ['r1', 'r2']);
  assert.equal(await run([], old), null);
  assert.equal(await run([other], [old[0], { id: 'r2', created_at: ago(1) }]), null);
  assert.match(read('pages/api/poker/live-games.js'), /onAgreed: async \(reporters\) => \{[\s\S]{0,400}return tellPlayersGameIsOn\(/);
  for (const file of ['src/components/poker-near-me/VenueGameAlerts.jsx', 'pages/api/poker/venue-alerts.js', 'pages/hub/venues/[id].js']) {
    assert.doesNotMatch(read(file), /Delivery Is Not Available|Waitlist Alerts For|setStakeAlertEnabled/);
  }
});

test('a room that only gives its opening time shows no tables while it is surely shut', () => {
  const room = (hours) => ({ hours, timezone: 'America/Chicago', venue_type: 'card_room', poker_tables: 8 });
  const noon = Date.parse('2027-01-06T18:00:00Z'); // Wednesday
  const night = Date.parse('2027-01-07T02:00:00Z');
  const small = Date.parse('2027-01-07T08:00:00Z');
  for (const hours of ['Daily opens 7pm (call for closing)', 'Sun-Thu 4pm to close, Fri-Sat 2pm to close', 'Mon-Tue opens 6pm, Wed Closed, Thu-Sun opens 1pm (call for closing)']) {
    assert.equal(surelyShut(room(hours), new Date(noon)), true, hours);
  }
  assert.equal(surelyShut(room('Daily opens 7pm (call for closing)'), new Date(night)), false);
  assert.equal(surelyShut(room('Daily opens 7pm (call for closing)'), new Date(small)), false, 'an unknown closing time is not a closed room');
  for (const hours of ['Event days only (see chapter page for dates)', 'Open daily (call for hours)', 'Tournaments Tue 7pm (confirm dates)', null]) {
    assert.equal(surelyShut(room(hours), new Date(noon)), false, String(hours));
  }
  const games = [{ runs_schedule: 'Always' }];
  assert.deepEqual(usualTablesByGame(games, room('Daily opens 7pm (call for closing)'), noon), [0]);
  assert.ok(usualTablesByGame(games, room('Daily opens 7pm (call for closing)'), night)[0] > 0);
  // Nobody could confirm poker there at all: no number is the honest one.
  assert.deepEqual(usualTablesByGame(games, room('Poker not confirmed (call before you go)'), night), [null]);
});

test('only somebody who may edit the room can confirm it, and it counts as a check', () => {
  const api = read('pages/api/poker/venue-contributions.js');
  const confirm = api.slice(api.indexOf("body.kind === 'confirm'"), api.indexOf('operationId = contributionUuid(body.operation_id)'));
  assert.ok(confirm.indexOf('can_edit_games !== true) return res.status(403)') > 0 && confirm.indexOf('can_edit_games') < confirm.indexOf('.update({ last_verified_at: at })'));
  assert.match(read('pages/hub/venues/[id].js'), /\{canEditVenueGames && <ConfirmRoom /);
});
