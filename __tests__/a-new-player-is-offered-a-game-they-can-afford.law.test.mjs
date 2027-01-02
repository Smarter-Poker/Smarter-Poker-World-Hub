// 42 of 171 verified players in the two weeks to 2026-12-26 never played a hand, and 36
// of them held chips: 25 chips cover one cash game, and the lobby did not say which.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import { firstGame, gamesStrip, sayFirstGame } from '../src/lib/hub/myGames.mjs';
import { CHIPS_LOBBY_PATH, TAKE_A_SEAT_PATH, WELCOME_PAGE_PATH, chipsLanding, stopAfterVerify } from '../src/lib/firstStops.mjs';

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
    intentPagesServer: { requestOrigin: () => 'https://smarter.poker' }, tonightNearTown: { roomTournamentTonight: async () => null },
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
  assert.match(page, /else if \(nextStop\) window\.location\.replace\(nextStop\)/);
  // The page always has a way out: no offer, an error and a slow answer reach the lobby.
  assert.match(readFileSync('pages/hub/take-a-seat.js', 'utf8'), /game === null\) window\.location\.replace\(CHIPS_LOBBY_PATH\)/);
});

test('one order decides where a verified player goes, and chips lead to a seat', () => {
  const arrived = '/hub/club-arena/?welcome=chips';
  for (const [why, facts, stop] of [
    ['chips and nothing else', { promoChips: 25 }, TAKE_A_SEAT_PATH],
    ['chips, and a page they came from', { promoChips: 25, nextPath: '/hub/news' }, TAKE_A_SEAT_PATH],
    ['the email step paid the chips', { emailOffer: { playUrl: arrived } }, TAKE_A_SEAT_PATH],
    ['the email step paid the chips and named only the lobby', { emailOffer: { playUrl: '/hub/club-arena/', adOffer: { offerType: 'chips25' } } }, TAKE_A_SEAT_PATH],
    ['the phone step paid the ad offer', { adOffer: { success: true, status: 'auto_issued' } }, TAKE_A_SEAT_PATH],
    ['a tournament ticket', { emailOffer: { playUrl: '/hub/club-arena/tournaments/x' } }, '/hub/club-arena/tournaments/x'],
    ['the $1 VIP pick goes to checkout', { promoChips: 25, choice: 'both' }, null],
    ['the welcome cards come first', { promoChips: 25, nextPath: `${WELCOME_PAGE_PATH}?step=first-stop` }, `${WELCOME_PAGE_PATH}?step=first-stop`],
    ['an invitation is kept', { promoChips: 25, nextPath: '/hub/club-arena/invite/k' }, '/hub/club-arena/invite/k'],
    ['no chips', { nextPath: '/hub/news' }, '/hub/news'],
    ['no chips and nowhere to be', {}, null],
  ]) assert.equal(stopAfterVerify(facts), stop, why);
});

// 71 of the 335 players paid before 2027-01-01 never played a hand: their chips were
// announced for two seconds, on a screen that did not name a game.
test('the chips screen names the game, opens it, and waits for the player', () => {
  const page = readFileSync('pages/hub/verify-phone.js', 'utf8');
  const screen = readFileSync('src/components/gates/ChipsLanded.jsx', 'utf8');
  assert.match(page, /\) : chipsLanded \? \(\s*<ChipsLanded game=\{firstGame\}/);
  assert.match(page, /dupDeniedModal \|\| chipsLanded\) return undefined;/, 'it never leaves by itself');
  assert.match(page, /activeAdOfferType !== 'ticket35'/, 'a ticket is never called chips');
  assert.match(readFileSync('pages/hub/take-a-seat.js', 'utf8'), /<ChipsLanded game=\{game\} \/>/, 'every older chips link shows the same screen');
  assert.match(screen, /go\(game \? game\.href : CHIPS_LOBBY_PATH\)/);
  assert.equal(sayFirstGame(firstGame(offer)), 'A Seat Is Open. Sit Down With 12.5 Chips.');
  assert.equal(sayFirstGame({ ...firstGame({ ...offer, kind: 'tournament', cost: 0 }), startsAt: null }), 'Entry Is Free.');
  assert.match(sayFirstGame(firstGame({ ...offer, kind: 'waitlist' })), /^This Table Is Full/);
});

test('phone alerts are one line on that screen, asked inside the tap and never pressed on a player who said no', () => {
  const screen = readFileSync('src/components/gates/ChipsLanded.jsx', 'utf8');
  assert.match(screen, /const turnOn = \(\) => \{\s*const answer = push\.enablePush\(\);/, 'iOS only honours the dialog inside the tap');
  assert.match(screen, /if \(push\.isOptedOut\(\)\) return undefined;/);
  assert.match(screen, /next !== 'blocked'/);
  assert.equal(screen.match(/scene\.primary/g).length, 1, 'one lit button, never stacked boxes');
});

test('Kings Club on the first-stop card is a seat for a player whose chips are in', () => {
  const welcome = readFileSync('pages/hub/welcome.js', 'utf8');
  assert.match(welcome, /useFirstGame\(step === 'first-stop' \? userId : null\)/);
  assert.match(welcome, /stop\.id === 'kings-club' && game \? TAKE_A_SEAT_PATH : stop\.href/);
});
