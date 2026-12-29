import test from 'node:test';
import assert from 'node:assert/strict';
import games from '../src/data/TRAINING_LIBRARY.js';
import cards from '../src/lib/poker-engine/cards.js';
import { practiceTable, practiceQuestion, bestPracticeHand } from '../src/lib/training/trainingHandLab.mjs';

test('all games offer replayable hands with fresh deals and localized checks', () => {
  assert.equal(games.length, 107);
  const deals = new Set();
  for (const { id } of games) {
    const startingHands = new Set();
    for (let i = 0; i < 6; i++) {
      const moves = [];
      for (const length of [0, 3, 4, 5, 5]) {
        const table = practiceTable(id, i, moves);
        const es = practiceTable(id, i, moves, 'es');
        assert.deepEqual(table.hero, es.hero);
        assert.deepEqual(table.board, es.board);
        assert.equal(table.left + table.opponentLeft + table.pot, table.stack * 2);
        assert.equal(table.board.length, length);
        if (table.outcome) {
          const seen = [...table.hero, ...table.board, ...table.rival];
          assert.equal(new Set(seen).size, seen.length);
          assert.equal(table.history.length, moves.length);
          if (moves.length < 4) assert.ok([0, table.stack * 2].includes(table.left) || table.outcome === 'tie');
          assert.equal(table.choices.length, 0);
          assert.equal(practiceQuestion(table, i), null);
          deals.add(seen.join(''));
          assert.deepEqual(table, practiceTable(id, i, moves));
          break;
        }
        if (!length) startingHands.add(table.hero.join(''));
        assert.equal(table.rival, null);
        assert.equal(table.other, null);
        const q = practiceQuestion(table, i);
        const localized = practiceQuestion(es, i, 'es');
        assert.notEqual(q.question, localized.question);
        assert.equal(q.answer, localized.answer);
        assert.equal(new Set(q.choices).size, 2);
        assert.ok(q.choices.includes(q.answer));
        assert.ok(q.why.endsWith(' = ' + q.answer));
        const choice = table.price ? 'call' : 'check';
        assert.ok(table.choices.some(item => item.id === choice));
        moves.push(choice);
      }
    }
    assert.ok(startingHands.size >= 5, id);
  }
  assert.equal(deals.size, games.length * 6);
});

test('heads-up blinds count once, including when raising, and uncalled chips return', () => {
  const pre = practiceTable('cash-003');
  assert.deepEqual([pre.pot, pre.left, pre.opponentLeft, pre.price], [3, 199, 198, 1]);
  assert.deepEqual(pre.choices.map(a => a.cost), [0, 1, 5]);
  const flop = practiceTable('cash-002', 0, ['raise']);
  assert.deepEqual([flop.pot, flop.left, flop.opponentLeft], [12, 194, 194]);
  const fold = practiceTable('cash-003', 0, ['fold']);
  assert.deepEqual([fold.left, fold.opponentLeft, fold.rival], [199, 201, null]);
  const all = practiceTable('mtt-001', 0, ['raise']);
  assert.equal(all.board.length, 5);
  assert.equal(all.history[0].cost, 15);
  assert.equal(Math.abs(all.change), all.outcome === 'tie' ? 0 : 16);
  assert.equal(practiceTable('mtt-001', 0, ['raise','check']), null);
  assert.equal(practiceTable('cash-003', 0, ['check']), null);
  assert.equal(practiceTable('cash-003', 0, ['fold','call']), null);
});

test('all branches conserve chips, cap PLO bets and only reveal at showdown', () => {
  const results = new Set();
  function walk(id, number, line) {
    const state = practiceTable(id, number, line);
    const { left, opponentLeft, pot, choices, price, outcome, history, change, stack } = state;
    assert.ok(left >= 0 && opponentLeft >= 0);
    assert.equal(left + opponentLeft + pot, 2 * stack);
    if (outcome) {
      results.add(outcome);
      assert.equal(left, stack + change);
      assert.equal(Boolean(state.rival), !['fold','rivalFold'].includes(outcome));
      assert.equal(choices.length, 0);
      return state;
    }
    assert.ok(line.length < 4);
    assert.equal(price, left - opponentLeft);
    for (const { id: move, cost } of choices) {
      assert.ok(cost <= left && cost >= 0);
      if (state.plo) assert.ok(cost <= pot + 2 * price);
      if (move === 'check') assert.equal(price, 0);
      if (move === 'call') assert.equal(price, cost);
      if (move === 'raise') assert.ok(price > 0 && cost > price);
      const next = walk(id, number, [...line, move]);
      assert.equal(next.history.length, history.length + 1);
      if (move === 'fold') assert.equal(next.left, left);
      if (next.outcome === 'rivalFold') assert.equal(next.left, left + pot);
    }
    return state;
  }
  for (const id of ['cash-005', 'cash-015', 'mtt-001', 'spins-003']) {
    for (let i = 0; i < 15; i++) walk(id, i, []);
  }
  for (const outcome of ['win', 'loss', 'fold', 'rivalFold']) assert.ok(results.has(outcome));
});

test('board ties, kickers, wheels and exact Omaha hole-card use', () => {
  const best = (hole, board) => bestPracticeHand(cards.parseCards(hole), cards.parseCards(board), 'es');
  const royal = 'AsKsQsJsTs';
  assert.equal(best('3d2d', royal).score, best('9s8s', royal).score);
  assert.equal(best('3d2d', royal).name, 'Escalera de color');
  assert.ok(best('AhQd','Ac8s7d3d2h').score > best('AhJd','Ac8s7d3d2h').score);
  assert.equal(best('Ah2d', '3s4s5h').name, 'Escalera');
  const omaha = best('3d2d4c5c', royal);
  assert.equal(omaha.name, 'Carta alta');
  assert.equal(omaha.five.filter(c => c.endsWith('s')).length, 3);
});
