/**
 * LAW: a usual weekly game is never a confirmed date. It is shown only for a room
 * with nothing confirmed ahead, only from its own published calendar or website,
 * and it is worded as usual. It never enters a dated list, count or reminder.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { qualifyVenueTournamentRows, readUsualWeeklyTournaments, usualWeeklyTournaments } from '../src/lib/poker-near-me/dailyTournamentData.mjs';

const today = '2026-12-31';
const row = (event_date, over = {}) => ({ event_date, start_time: '7:00PM', tournament_name: 'NLH Bounty', buy_in: 60, flags: ['pa_calendar'], ...over });
const tuesdays = (over) => ['2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29'].map((d) => row(d, over));

test('three or more recent published weeks make a usual game', () => {
  assert.deepEqual(usualWeeklyTournaments({ past: tuesdays(), today }), [
    { day: 'Tuesday', start_time: '7:00 PM', name: 'NLH Bounty', buy_in: 60, weeks_seen: 4, checked: null }]);
  assert.equal(usualWeeklyTournaments({ past: tuesdays().slice(2), today }).length, 0, 'two weeks is not a habit');
  assert.equal(usualWeeklyTournaments({ past: ['2026-11-27', '2026-12-04', '2026-12-11'].map((d) => row(d)), today }).length, 0, 'it stopped');
  const mixed = tuesdays(); mixed[3] = row('2026-12-29', { buy_in: 100, tournament_name: 'Special' });
  const [game] = usualWeeklyTournaments({ past: mixed, today });
  assert.deepEqual([game.name, game.buy_in], ['Tournament', null], 'a changing name or price is not stated');
});

test('projected, suppressed, future and unproven rows never count', () => {
  for (const over of [{ flags: ['pa_calendar', 'pnm_recurring_projection'] }, { flags: [] }, { flags: null }, { is_suppressed: true }, { start_time: 'TBD' }]) {
    assert.deepEqual(usualWeeklyTournaments({ past: tuesdays(over), today }), []);
  }
  assert.deepEqual(usualWeeklyTournaments({ past: ['2027-01-05', '2027-01-12', '2027-01-19'].map((d) => row(d)), today }), []);
});

test('a stated schedule needs the room source and expires', () => {
  const stated = (over = {}) => [{ name: 'Turbo NLH', days_of_week: ['Tuesday', 'Wednesday'], start_time: '13:00:00', total_buyin: 40, is_recurring: true, source: 'https://room.example/poker', updated_at: '2026-12-31T06:00:00Z', ...over }];
  assert.deepEqual(usualWeeklyTournaments({ stated: stated(), today }).map((r) => [r.day, r.start_time, r.buy_in, r.checked]),
    [['Tuesday', '1:00 PM', 40, '2026-12-31'], ['Wednesday', '1:00 PM', 40, '2026-12-31']]);
  for (const over of [{ source: null }, { is_recurring: false }, { updated_at: '2026-09-01T00:00:00Z' }, { days_of_week: ['Tue'] }, { start_time: null }]) {
    assert.deepEqual(usualWeeklyTournaments({ stated: stated(over), today }), []);
  }
});

test('a room with a confirmed date, a closure or a failed read shows none', async () => {
  let reads = 0;
  const client = (error = null) => ({ from: (table) => {
    reads += 1;
    const chain = new Proxy({}, { get: (_, name) => name === 'then'
      ? (done) => done({ data: table === 'venue_daily_tournaments' ? tuesdays() : [], error }) : () => chain });
    return chain;
  } });
  const now = Date.parse('2026-12-31T18:00:00Z');
  const room = { id: 7, timezone: 'America/Detroit', hours: 'Daily 5pm-2am' };
  assert.equal((await readUsualWeeklyTournaments(client(), room, 0, now)).length, 1);
  reads = 0;
  assert.deepEqual(await readUsualWeeklyTournaments(client(), room, 1, now), []);
  assert.deepEqual(await readUsualWeeklyTournaments(client(), { ...room, hours: 'Listed as temporarily closed (call before you go)' }, 0, now), []);
  assert.equal(reads, 0);
  assert.deepEqual(await readUsualWeeklyTournaments(client({ message: 'down' }), room, 0, now), []);
});

test('it stays apart from confirmed schedules', () => {
  const [usual] = usualWeeklyTournaments({ past: tuesdays(), today });
  assert.deepEqual(qualifyVenueTournamentRows([usual], Date.parse('2026-12-31T18:00:00Z')), []);
  const page = readFileSync(new URL('../pages/hub/venues/[id].js', import.meta.url), 'utf8');
  const api = readFileSync(new URL('../pages/api/poker/venues.js', import.meta.url), 'utf8');
  assert.match(page, /No Date Is Confirmed Yet\. Call To Confirm Before You Go\./);
  assert.match(page, /'Usually ' \+ row\.day \+ 's, '/);
  for (const source of [page, api]) assert.match(source, /readUsualWeeklyTournaments\(/);
});
