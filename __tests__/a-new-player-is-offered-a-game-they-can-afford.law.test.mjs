// 42 of 171 verified players in the two weeks to 2026-12-26 never played a hand, and 36
// of them held chips: 25 chips cover one cash game, and the lobby did not say which.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import { firstGame, gamesStrip } from '../src/lib/hub/myGames.mjs';
import { CHIPS_LOBBY_PATH, TAKE_A_SEAT_PATH, chipsLanding } from '../src/lib/firstStops.mjs';

const club = { id: 'c1', name: 'KINGS CLUB' };
const offer = { kind: 'table', id: 't1', name: 'NLH 0.10/0.25 Classic', cost: 12.5, chips: 25, clubId: 'c1' };

test('each kind of game opens where the player can take it', () => {
  assert.equal(firstGame(offer).href, '/hub/club-arena/table/t1?buyin=1');
  assert.equal(firstGame({ ...offer, kind: 'tournament' }).href, '/hub/club-arena/tournaments/t1');
  assert.equal(firstGame({ ...offer, kind: 'waitlist' }).href, '/hub/club-arena/clubs/c1');
  for (const none of [null, {}, { ...offer, chips: 0 }, { ...offer, kind: 'other' }, { ...offer, id: null }]) assert.equal(firstGame(none), null);
});

test('the Hub leads with it, says the real balance, and gives way to a seat or a tournament', () => {
  const strip = gamesStrip({ club, firstGame: offer });
  assert.deepEqual([strip.kind, strip.main.title, strip.main.detail], ['first', 'Take A Seat', 'You Have 25 Chips · NLH 0.10/0.25 Classic']);
  assert.equal(strip.side.title, 'KINGS CLUB');
  assert.equal(gamesStrip({ club, firstGame: offer, seat: { id: 's' } }).kind, 'seat');
  assert.equal(gamesStrip({ club, firstGame: offer, entered: { id: 'e', live: true } }).kind, 'tournament');
});

async function myGames(games, first) {
  const asked = [];
  const res = response();
  res.end = () => { res.headersSent = true; };
  const route = await loadModule('pages/api/hub/my-games.js', {
    serverAuth: { getServerUserWithFallback: async () => ({ user: { id: randomUUID(), role: 'authenticated' } }) },
    apiSupabase: { getServiceSupabase: () => ({ rpc: async (name) => {
      asked.push(name);
      if (name === 'hub_my_games') return { data: { ...games } };
      if (first instanceof Error) throw first;
      return first;
    } }) },
    apiRateLimit: { applyRateLimit: () => true, LIMITS: {} },
  }, createRouteContext());
  await route.namespace.default({ method: 'GET', headers: {}, query: {} }, res);
  return { res, asked };
}

test('it is asked for only when nothing is going on, and never costs the rest of the answer', async () => {
  assert.equal((await myGames({ club }, { data: offer })).res.body.firstGame.id, 't1');
  for (const busy of [{ club: null }, { club, seat: { id: 's' } }, { club, entered: { id: 'e' } }]) {
    assert.deepEqual((await myGames(busy, { data: offer })).asked, ['hub_my_games']);
  }
  for (const broken of [new Error('offline'), { data: null, error: {} }]) {
    const { res } = await myGames({ club }, broken);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.firstGame, undefined);
  }
});

test('verifying a phone for chips lands on the offered game, never straight in the lobby', () => {
  assert.equal(chipsLanding('/hub/club-arena/?welcome=chips'), TAKE_A_SEAT_PATH);
  assert.equal(chipsLanding(CHIPS_LOBBY_PATH), CHIPS_LOBBY_PATH);
  assert.equal(chipsLanding('/hub/club-arena/tournaments/x'), '/hub/club-arena/tournaments/x');
  const page = readFileSync('pages/hub/verify-phone.js', 'utf8');
  assert.doesNotMatch(page, /location\.(?:replace|assign)\([^\n]*'\/hub\/club-arena\/\?welcome=chips'/);
  assert.match(page, /promoChips > 0\) window\.location\.replace\(TAKE_A_SEAT_PATH\)/);
  // The page always has a way out: no offer, an error and a slow answer reach the lobby.
  assert.match(readFileSync('pages/hub/take-a-seat.js', 'utf8'), /else window\.location\.replace\(CHIPS_LOBBY_PATH\)/);
});
