import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  ALL_COMBOS, RIVER_BETS, RIVER_SPOTS, riverAnalysis, riverTable, gradeRiverRead, makeRiverRound,
} from '../src/components/training/academy/labs/riverDecision.mjs';

test('Each river and price conserves chips on all streets and both decision branches', () => {
  for (const spot of RIVER_SPOTS) {
    assert.equal(spot.hands.length, ALL_COMBOS.length);
    assert.equal(new Set(spot.hands.map(cards => [...cards].sort().join())).size, ALL_COMBOS.length);
    for (const river of spot.rivers) {
      for (const bet of RIVER_BETS) {
        const { board, cases, afterCall, share, callEV, breakEven } = riverAnalysis(spot, river, bet, ALL_COMBOS);
        assert.equal(board.length, 5);
        assert.equal(afterCall, 88 + 2 * bet);
        assert.equal(breakEven, bet / afterCall);
        for (const sample of cases) {
          assert.equal(new Set([...board, ...spot.hero, ...sample.cards]).size, 9);
        }
        const net = cases.map(c => ({ A: 88 + bet, B: -bet, split: 44 })[c.winner]);
        assert.equal(callEV, net.reduce((a, b) => a + b, 0) / cases.length);
        assert.equal(Math.sign(callEV), Math.sign(share - breakEven));
        for (const [round, choice] of [[0], [1], [2], [3], [3, 'fold'], [3, 'call']]) {
          const table = riverTable(spot, board, bet, round, choice, cases[0]);
          assert.equal(table.communityCards.length, [0, 3, 4, 5][round]);
          assert.equal(table.pot, [22, 44, 88, choice === 'call' ? afterCall : 88 + bet][round]);
          assert.equal(table.heroStack + table.pot + table.villains.reduce((sum, seat) => sum + seat.stack, 0), 1600 + 2 * (43 + bet));
          assert.equal(table.activeActorKey, round === 3 && !choice ? 'hero' : null);
          assert.equal(table.villains[1].position, 'BB');
          assert.deepEqual(table.villainHoleCards, choice === 'call' ? { villain_1: cases[0].cards } : null);
          assert.equal(table.foldedSeats.hero, choice === 'fold');
        }
      }
    }
  }
});

test('A new river can reverse a call, a split is worth half and a neutral decision stays neutral', () => {
  const [spot, , draw] = RIVER_SPOTS;
  const base = riverAnalysis(spot, '2c', 44, ALL_COMBOS);
  assert.deepEqual(base.cases.map(c => c.winner), ['B', 'B', 'B', 'split', 'A', 'A', 'A']);
  assert.equal(base.callEV, 44);
  assert.equal(base.share, 0.5);
  assert.equal(riverAnalysis(spot, '9d', 44, ALL_COMBOS).callEV, -220 / 7);
  assert.equal(riverAnalysis(spot, '2c', 44, [0, 3]).callEV, 0);
  assert.equal(riverAnalysis(spot, '2c', 132, [3]).callEV, 44);
  assert.equal(riverAnalysis(draw, '8c', 44, ALL_COMBOS).share, 1);
  assert.equal(riverAnalysis(draw, '4c', 44, [0, 1]).share, 0);
});

test('Never accept duplicate, empty or invalid combos, unpriced bets or impossible boards', () => {
  const [spot] = RIVER_SPOTS;
  for (const ids of [[], [0, 0], [7], [-1], [1.1]]) {
    assert.throws(() => riverAnalysis(spot, '2c', 44, ids));
  }
  assert.throws(() => riverAnalysis(spot, '2c', -1, ALL_COMBOS));
  assert.throws(() => riverAnalysis(spot, 'Qh', 44, ALL_COMBOS));
  assert.throws(() => riverAnalysis({ ...spot, hero: ['2c', 'Qs'] }, '2c', 44, ALL_COMBOS));
});

test('The practice entry loads the Arena renderer without grading or real transactions', () => {
  const page = readFileSync('pages/hub/training/academy/felt-lab.js', 'utf8');
  const lab = readFileSync('src/components/training/academy/labs/RiverDecisionLab.jsx', 'utf8');
  assert.match(page, /felt-lab\?mode=decision/);
  assert.match(page, /decisionLab \? <RiverDecisionLab/);
  assert.match(lab, /<SandboxPokerTable readOnly simpleMode largeTeachingCards/);
  assert.doesNotMatch(lab, /fetch\(|authedFetch|localStorage/);
});

test('a challenge deals each spot and river once and scores the count separately from decision quality', () => {
  for (const rng of [() => 0, () => .999, Math.random]) {
    const deals = makeRiverRound(rng);
    assert.equal(deals.length,9);
    assert.equal(new Set(deals.map(d=>d.index+'-'+d.river)).size,9);
    for (const deal of deals) {
      assert.ok(deal.selected.length>=3);
      const analysis = riverAnalysis(RIVER_SPOTS[deal.index],deal.river,deal.bet,deal.selected);
      const read = {wins:analysis.cases.filter(c=>c.winner==='A').length,ties:analysis.cases.filter(c=>c.winner==='split').length};
      const best = analysis.callEV >= 0 ? 'call' : 'fold';
      const score = gradeRiverRead(deal,best,read);
      assert.equal(score.correct,true);
      assert.equal(score.counted,true);
      assert.equal(score.missedEV,0);
      const wrong = gradeRiverRead(deal,best==='fold'?'call':'fold',read);
      assert.equal(wrong.missedEV,Math.abs(analysis.callEV));
      assert.equal(wrong.correct,analysis.callEV===0);
      assert.equal(gradeRiverRead(deal,best,{wins:read.wins?0:1,ties:0}).counted,false);
      assert.throws(()=>gradeRiverRead(deal,best,{wins:deal.selected.length,ties:1}));
    }
  }
});
