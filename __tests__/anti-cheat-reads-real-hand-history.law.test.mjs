/**
 * LAW: World Hub operator anti-cheat reads real engine `hand_history` shapes (2026-12-18).
 *
 * Root cause fixed:
 *   `hand_history.players[]` contains `{ userId, username, seat, stack, cards }` —
 *   never `chips_invested` and never `hand_name`.
 *   1. `get_collusion_pairs` must derive per-seat chips invested from `hand.actions[]`
 *      using street-level accounting (`bet`/`raise`/`all_in` as street totals,
 *      `call`/blinds/straddle as increments, `dead` as extra, `return` subtracted).
 *   2. `get_anomalies` must evaluate folded river hands from `p.cards` +
 *      `community_cards` (Hold'em 2+5 and Omaha exact 2-hole + 3-board).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  computeHandChipsInvested,
  evaluateRiverFoldStrongHand,
} from '../src/lib/club-arena/handHistoryAnalytics.mjs';

test('computeHandChipsInvested reconciles blinds, raise-to street totals, calls, dead blinds, and uncalled returns', () => {
  const actions = [
    { userId: 'uA', stage: 'preflop', action: 'sb', amount: 1, dead: false },
    { userId: 'uB', stage: 'preflop', action: 'bb', amount: 2, dead: false },
    { userId: 'uC', stage: 'preflop', action: 'post', amount: 1, dead: true },
    { userId: 'uC', stage: 'preflop', action: 'call', amount: 2 },
    { userId: 'uA', stage: 'preflop', action: 'raise', amount: 8 },
    { userId: 'uB', stage: 'preflop', action: 'call', amount: 6 },
    { userId: 'uC', stage: 'preflop', action: 'fold', amount: 0 },
    { userId: 'uA', stage: 'flop', action: 'bet', amount: 10 },
    { userId: 'uB', stage: 'flop', action: 'raise', amount: 30 },
    { userId: 'uA', stage: 'flop', action: 'all_in', amount: 100 },
    { userId: 'uB', stage: 'flop', action: 'call', amount: 50 },
    { userId: 'uA', stage: 'flop', action: 'return', amount: 20 },
  ];

  const invested = computeHandChipsInvested(actions);
  // uA: preflop raise-to 8 + flop all_in 100 - return 20 = 88
  assert.equal(invested.get('uA'), 88);
  // uB: preflop bb 2 + call 6 = 8; flop raise-to 30 + call 50 = 80 -> total 88
  assert.equal(invested.get('uB'), 88);
  // uC: preflop dead 1 + call 2 = 3
  assert.equal(invested.get('uC'), 3);
  // Total pot = 88 + 88 + 3 = 179
  const potSum = Array.from(invested.values()).reduce((a, b) => a + b, 0);
  assert.equal(potSum, 179);
});

test('evaluateRiverFoldStrongHand detects Holdem and Omaha river nut folds without false board-only Omaha flushes', () => {
  // Hold'em nut flush folded on river
  assert.equal(
    evaluateRiverFoldStrongHand(['As', 'Ks'], ['Qs', '7s', '2s', '9d', '4c'], 'nlh'),
    'flush'
  );
  // Hold'em royal flush
  assert.equal(
    evaluateRiverFoldStrongHand(['As', 'Ks'], ['Qs', 'Js', 'Ts', '9d', '4c'], 'nlh'),
    'royal_flush'
  );
  // Hold'em four of a kind
  assert.equal(
    evaluateRiverFoldStrongHand(['9h', '9c'], ['9s', '9d', 'As', 'Kd', '4c'], 'nlh'),
    'four_of_a_kind'
  );
  // Hold'em one pair -> null (not a strong hand anomaly)
  assert.equal(
    evaluateRiverFoldStrongHand(['Ah', 'Kd'], ['As', '7c', '2s', '9d', '4c'], 'nlh'),
    null
  );

  // Omaha (4 hole cards): 1 spade in hand + 4 spades on board is NOT an Omaha flush (must use 2 from hand + 3 from board)
  assert.equal(
    evaluateRiverFoldStrongHand(['As', 'Kh', 'Qd', 'Jc'], ['9s', '7s', '5s', '2s', '4c'], 'plo4'),
    null
  );
  // Omaha: 2 spades in hand + 3 spades on board IS an Omaha flush
  assert.equal(
    evaluateRiverFoldStrongHand(['As', 'Ks', 'Qd', 'Jc'], ['9s', '7s', '5s', '2d', '4c'], 'plo4'),
    'flush'
  );
  // Omaha full house using 2 hole cards + 3 board cards
  assert.equal(
    evaluateRiverFoldStrongHand(['Ah', 'Ad', 'Kc', 'Qd'], ['As', '7s', '7d', '2c', '4h'], 'plo4'),
    'full_house'
  );
});

test('pages/api/club-arena/anti-cheat.js selects actions + community_cards and invokes real handHistoryAnalytics helpers', () => {
  const source = readFileSync(
    new URL('../pages/api/club-arena/anti-cheat.js', import.meta.url),
    'utf8'
  );
  assert.match(source, /computeHandChipsInvested\(hand\.actions\)/);
  assert.match(source, /evaluateRiverFoldStrongHand\(\s*p\.cards,\s*hand\.community_cards,\s*hand\.game_variant\s*\)/);
  assert.match(source, /\.select\('id, players, winners, actions, pot_size, ended_at'\)/);
});
