import test from 'node:test';
import assert from 'node:assert/strict';
import { practiceTable, practiceQuestion, bestPracticeHand } from '../src/lib/training/trainingHandLab.mjs';
import cards from '../src/lib/poker-engine/cards.js';

test('changing seats moves the button, reverses order and preserves the deal', () => {
  const alt = { seat: 'bb', stack: 60, opponentStack: 45 };
  const table = (moves, setup) => practiceTable('cash-003', 0, moves, 'en', setup);
  const original = table([]);
  const bb = table([], alt);
  assert.equal(bb.seat, 'bb');
  assert.deepEqual(bb.hero, original.hero);
  assert.deepEqual([bb.left, bb.opponentLeft, bb.pot, bb.price], [58, 41, 6, 2]);
  assert.equal(bb.choices[2].label, 'Raise to 12');
  const flop = table(['call'], alt);
  assert.deepEqual(flop.board, table(['call']).board);
  assert.deepEqual(flop.choices.map(a => a.id), ['check', 'bet']);
  assert.equal(flop.history[0].response, null);
  assert.equal(table(['call', 'check'], alt).history[1].response, 'check');
  assert.equal(table(['fold'], alt).change, -2);
  assert.equal(table(['raise'], alt).pot, 24);
  assert.equal(table(['call', 'call'], alt), null);
});

test('a five-card Omaha replay keeps the board and requires two hole cards', () => {
  const play = (variant) => practiceTable('cash-005', 2, ['call'], 'es', { variant });
  const plo = play('plo');
  const five = play('plo5');
  assert.equal(five.hero.length, 5);
  assert.equal(five.plo, true);
  assert.deepEqual(five.hero.slice(0, 4), plo.hero);
  assert.deepEqual(five.board, plo.board);
  assert.deepEqual(five.board, play('holdem').board);
  assert.equal(play('holdem').hero.length, 2);
  const made = bestPracticeHand(cards.parseCards('2h3h4h5h6h'), cards.parseCards('TsJsQsKsAs'), 'es');
  assert.equal(made.five.filter(card => card.endsWith('h')).length, 2);
  assert.equal(made.name, 'Carta alta');
});

test('invalid practice settings are refused', () => {
  for (const setup of [{ stack: 3 }, { stack: 25.5 }, { stack: '20' }, { opponentStack: 1001 },
    { seat: 'utg' }, { variant: 'other' }, null, []]) {
    assert.equal(practiceTable('cash-003', 0, [], 'en', setup), null);
  }
});

test('the larger stack cannot make a partial raise or bet into an all-in', () => {
  const table = setup => practiceTable('cash-003', 0, [], 'en', { seat: 'bb', ...setup });
  assert.deepEqual(table({ stack: 50, opponentStack: 5 }).choices.map(a => a.id), ['fold', 'call']);
  assert.equal(table({ stack: 5, opponentStack: 50 }).choices.at(-1).label, 'All In 5');
  assert.deepEqual(table({ stack: 4, opponentStack: 50 }).choices.map(a => a.id), ['fold', 'call']);
  const capped = practiceTable('mtt-001', 0, [], 'en', { variant: 'plo5' });
  assert.equal(capped.choices.at(-1).cost, 5);
});

test('uneven stacks stay balanced through every branch and cannot reveal cards before showdown', () => {
  for (const seat of ['button', 'bb']) {
    for (const variant of ['holdem', 'plo', 'plo5']) {
      for (const [stack, opponentStack] of [[4, 1000], [1000, 5], [11, 30], [62, 31], [500, 499]]) {
        const setup = { seat, variant, stack, opponentStack };
        function walk(moves) {
          const hand = practiceTable('cash-015', 1, moves, 'en', setup);
          assert.equal(hand.left + hand.opponentLeft + hand.pot, stack + opponentStack);
          assert.equal(hand.effective, Math.min(stack, opponentStack));
          assert.ok(hand.left >= 0 && hand.opponentLeft >= 0);
          assert.ok(Math.abs(hand.change) <= hand.effective);
          if (hand.outcome) {
            assert.equal(hand.opponentLeft, opponentStack - hand.change);
            if (hand.rival) {
              const seen = [...hand.hero, ...hand.rival, ...hand.board];
              assert.equal(new Set(seen).size, seen.length);
              assert.equal(hand.board.length, 5);
              if (variant !== 'holdem') {
                assert.equal(hand.made.five.filter(card => hand.hero.includes(card)).length, 2);
                assert.equal(hand.other.five.filter(card => hand.rival.includes(card)).length, 2);
              }
            }
            return;
          }
          assert.equal(hand.rival, null);
          const quiz = practiceQuestion(hand, 1);
          assert.equal(new Set(quiz.choices).size, 2);
          assert.ok(quiz.choices.includes(quiz.answer));
          for (const { id, cost } of hand.choices) {
            assert.ok(cost <= hand.left && cost - hand.price <= hand.opponentLeft);
            if (variant !== 'holdem') assert.ok(cost <= hand.pot + 2 * hand.price);
            if (id === 'bet' || id === 'raise') {
              assert.ok(cost === hand.left || cost - hand.price >= Math.max(2, hand.price));
            }
            walk([...moves, id]);
          }
        }
        walk([]);
      }
    }
  }
});
