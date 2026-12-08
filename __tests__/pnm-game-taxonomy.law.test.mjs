/**
 * Hardening law: canonical cash-game taxonomy normalizes stakes, families,
 * buy-in ranges, and bomb-pot flags deterministically across PokerAtlas,
 * Bravo, and Commander strings (2026-12-02).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCanonicalCashGame,
  matchesCanonicalGameFilter,
  groupGamesByFamily,
} from '../src/lib/poker-near-me/gameTaxonomy.mjs';
import { stakesOfGame, matchingCashGames } from '../src/lib/poker-near-me/discoverySearch.mjs';

test('parseCanonicalCashGame normalizes NLH, PLO, Big O, Limit, Mixed, and Bomb Pots', () => {
  const nlh = parseCanonicalCashGame("$1/$3 No-Limit Hold'em ($100-$500)");
  assert.equal(nlh.family, 'NLH');
  assert.equal(nlh.smallBlind, 1);
  assert.equal(nlh.bigBlind, 3);
  assert.equal(nlh.minBuyin, 100);
  assert.equal(nlh.maxBuyin, 500);
  assert.equal(nlh.canonicalLabel, '$1/$3 NLH');

  const ploBp = parseCanonicalCashGame('2-5 PLO Double Board Bomb Pot', '$300 - $1k');
  assert.equal(ploBp.family, 'PLO');
  assert.equal(ploBp.smallBlind, 2);
  assert.equal(ploBp.bigBlind, 5);
  assert.equal(ploBp.minBuyin, 300);
  assert.equal(ploBp.maxBuyin, 1000);
  assert.equal(ploBp.isBombPot, true);

  const bigO = parseCanonicalCashGame('$1/$2/$5 Big O');
  assert.equal(bigO.family, 'BIG_O');
  assert.equal(bigO.thirdBlind, 5);
  assert.equal(bigO.isHighLow, true);

  const lhe = parseCanonicalCashGame('4/8');
  assert.equal(lhe.family, 'LHE');
  assert.equal(lhe.limitType, 'fixed_limit');

  const mix = parseCanonicalCashGame('20/40 HORSE');
  assert.equal(mix.family, 'HORSE');
  assert.equal(mix.smallBlind, 20);
  assert.equal(mix.bigBlind, 40);
});

test('matchesCanonicalGameFilter and discoverySearch handle formatting variants cleanly', () => {
  assert.equal(matchesCanonicalGameFilter('1-2 NL', { family: 'nlh', maxBigBlind: 3 }), true);
  assert.equal(matchesCanonicalGameFilter('5/10 NLH', { family: 'nlh', maxBigBlind: 3 }), false);
  assert.equal(matchesCanonicalGameFilter('2/5 Big O', { family: 'plo' }), true);
  assert.equal(matchesCanonicalGameFilter('2/5 PLO Bomb Pot', { family: 'plo', bombPotOnly: true }), true);
  assert.equal(matchesCanonicalGameFilter('2/5 PLO', { family: 'plo', bombPotOnly: true }), false);
  // Shorthand string filter also restricts by family (prevents filter-all footgun)
  assert.equal(matchesCanonicalGameFilter('1/2 NLH', 'PLO'), false);
  assert.equal(matchesCanonicalGameFilter('1/2 PLO', 'PLO'), true);

  assert.deepEqual(stakesOfGame('2-5 NL'), [2, 5]);
  const entry = {
    games: [
      { game: '1-2 NL', tables_running: 4, is_simulated: false },
      { game: '2/5 PLO', tables_running: 2, is_simulated: false },
      { game: '1/2 NLH', tables_running: 9, is_simulated: true },
    ],
  };
  const matched = matchingCashGames(entry, { stakes: [1, 2], gameType: 'NLH' });
  assert.equal(matched.length, 1);
  assert.equal(matched[0].game, '1-2 NL');

  const grouped = groupGamesByFamily(['1/2 NL', '2/5 NLH', '1/3 PLO']);
  assert.equal(grouped.NLH.length, 2);
  assert.equal(grouped.PLO.length, 1);
});
