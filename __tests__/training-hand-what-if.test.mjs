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
  assert.deepEqual(table({ stack: 50, opponentStack: 4 }).choices.map(a => a.id), ['fold', 'call']);
  const covering = table({ stack: 50, opponentStack: 5 }).choices.at(-1);
  assert.deepEqual([covering.label, covering.wager, covering.cost, covering.refund], ['Raise to 6', 4, 3, 1]);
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
          for (const { id, cost, wager, refund } of hand.choices) {
            assert.ok(cost <= hand.left && cost - hand.price <= hand.opponentLeft);
            if (variant !== 'holdem') assert.ok(cost <= hand.pot + 2 * hand.price);
            if (id === 'bet' || id === 'raise') {
              assert.ok(wager === hand.left || wager - hand.price >= Math.max(2, hand.price));
              assert.ok(wager <= hand.left);
              assert.equal(cost + refund, wager);
              if (refund) assert.equal(cost - hand.price, hand.opponentLeft);
              if (hand.plo) assert.ok(wager <= hand.pot + 2 * hand.price);
            }
            walk([...moves, id]);
          }
        }
        walk([]);
      }
    }
  }
});

test('one chip behind still permits a full bet, with the unmatched chip returned before payout', () => {
  for (const variant of ['holdem', 'plo', 'plo5']) {
    for (const players of [2, 3]) {
      for (const lang of ['en', 'es', 'pt']) {
        const setup = { players, variant, seat: 'bb', stack: 100, opponentStack: 5, thirdStack: 4 };
        const play = moves => practiceTable('cash-003', 0, moves, lang, setup);
        const hand = play(['call']);
        const bet = hand.choices.find(c => c.id === 'bet');
        assert.ok(bet);
        assert.deepEqual([bet.wager, bet.cost, bet.refund], [2, 1, 1]);
        const final = play(['call', 'bet']);
        const step = final.history.at(-1);
        assert.equal(step.refund, step.response === 'fold' ? 2 : 1);
        assert.match(step.feedback, /returned|devuelve|devolução/i);
        assert.equal(final.left + final.opponentLeft + (final.thirdLeft || 0), players === 3 ? 109 : 105);
        if (players === 3) {
          assert.deepEqual(final.invested, [5, 5, 4]);
          assert.deepEqual(final.pots.map(p => p.amount), [12, 2]);
        }
        const questions = Array.from({ length: 4 }, (_, i) => practiceQuestion(hand, i, lang));
        assert.ok(questions.some(q => q.answer === '95' && q.why.includes('96 − 2 + 1')));
        assert.ok(questions.some(q => q.answer === (players === 3 ? '14' : '10')));
        assert.ok(questions.every(q => new Set(q.choices).size === 2));
      }
    }
  }
});

test('a fold returns the full unmatched bet and a short call returns only the excess', () => {
  const setup = { seat: 'bb', stack: 100, opponentStack: 5 };
  const folded = practiceTable('cash-003', 0, ['call', 'bet'], 'en', setup);
  assert.equal(folded.outcome, 'rivalFold');
  assert.deepEqual([folded.left, folded.opponentLeft], [104, 1]);
  assert.equal(folded.history.at(-1).refund, 2);
  const called = practiceTable('cash-003', 0, ['raise'], 'en', setup);
  assert.equal(called.history[0].refund, 1);
  assert.equal(called.history[0].cost, 3);
  assert.equal(called.history[0].wager, 4);
  assert.match(called.history[0].feedback, /pot is 10/);
  assert.equal(called.left + called.opponentLeft, 105);
  assert.equal(called.board.length, 5);
});
