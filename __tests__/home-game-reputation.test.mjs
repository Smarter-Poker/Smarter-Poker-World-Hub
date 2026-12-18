// Post-game ratings and reputation (2026-12-18).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { attendeesToRate, rate, ratingOpen, reputationLine, reputationSummary } from '../src/lib/home-games/reputation.mjs';

test('ratings open on a completed game for seven days', () => {
  const g = { status: 'completed', scheduled_date: '2026-12-10' };
  assert.equal(ratingOpen(g, Date.parse('2026-12-12T00:00:00Z')), true);
  assert.equal(ratingOpen(g, Date.parse('2026-12-18T00:00:00Z')), false);
  assert.equal(ratingOpen({ ...g, status: 'scheduled' }, Date.parse('2026-12-11T00:00:00Z')), false);
});

test('a rating is a boolean sent to hg_rate', async () => {
  const calls = [];
  const db = { rpc: async (n, a) => { calls.push([n, a]); return { data: null, error: null }; } };
  await rate(db, { game: 'g', user: 'u', up: true });
  assert.deepEqual(calls[0], ['hg_rate', { p_game: 'g', p_user: 'u', p_up: true }]);
  await assert.rejects(rate(db, { game: 'g', user: 'u', up: 'yes' }));
});

test('the summary reads either shape and never invents a zero', () => {
  assert.deepEqual(reputationSummary({ up: 3, down: 1, no_shows: 0, games: 5 }), { up: 3, down: 1, noShows: 0, games: 5 });
  assert.deepEqual(reputationSummary({ thumbs_up: 2 }), { up: 2, down: null, noShows: null, games: null });
  assert.equal(reputationSummary({ up: -1 }), null);
  assert.equal(reputationLine(null), 'No Game History Yet');
  assert.equal(reputationLine({ up: 3, down: 1, noShows: 1, games: 1 }), '1 Game · 3 Thumbs Up · 1 Thumbs Down · 1 No-Show');
});

test('a host rates each seated account once, never guests or themself', () => {
  const listing = { tables: [
    { reservations: [{ user_id: 'a', display_name: 'Ann' }, { user_id: 'host' }, { user_id: null, is_guest: true }, { user_id: 'b', status: 'released' }] },
    { reservations: [{ user_id: 'a' }, { user_id: 'c', player_name: 'Cy' }] },
  ] };
  assert.deepEqual(attendeesToRate(listing, 'host'), [{ userId: 'a', name: 'Ann' }, { userId: 'c', name: 'Cy' }]);
});

test('hosts see reputation on join requests; players rate the host after a past game', () => {
  const manage = readFileSync(new URL('../pages/hub/commander/home-games/[id]/manage.js', import.meta.url), 'utf8');
  assert.match(manage, /\{isPending && member\.user_id && <ReputationChip userId=\{member\.user_id\} \/>\}/);
  const nights = readFileSync(new URL('../pages/hub/my-poker-nights.js', import.meta.url), 'utf8');
  assert.match(nights, /e\.arrived && e\.host_id && e\.host_id!==userId && ratingOpen\(e\) && <RateGame/);
  const desk = readFileSync(new URL('../src/components/home-games/GameDesk.jsx', import.meta.url), 'utf8');
  assert.match(desk, /\{canManage&&<RateAttendees game=\{game\} userId=\{userId\}\/>\}/);
});
