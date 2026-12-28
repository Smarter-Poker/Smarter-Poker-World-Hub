import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFullOrbitHands, CURATED_HANDS, generateProceduralTier6Hand } from '../src/components/training/academy/labs/feltLabHands.js';
import { evaluateBestHand, resolveShowdown } from '../src/lib/academy/showdownEvaluator.js';

import { feltDraw, feltCallGuide, exerciseDrawChance, potFractionTotal } from '../src/components/training/academy/labs/feltLabDraws.mjs';
import { getPhasePracticeHands } from '../src/components/training/academy/labs/phasePracticePacks.js';
import { getPracticePackHands, packOpening, packWagerLimits } from '../src/components/training/academy/labs/feltLabPracticePacks.js';
import { preflopContributions, feltWagerLimits } from '../src/lib/academy/feltWagers.mjs';

const lab = (name) => readFileSync(new URL('../src/components/training/academy/labs/' + name + '.jsx', import.meta.url), 'utf8');
const codes = cards => cards.map(c => c.rank + c.suit);
const parse = str => str.split(' ').map(([rank, suit]) => ({rank, suit}));

test('high-card feedback uses the best five, even when the high card is on the board', () => {
  for (const h of CURATED_HANDS) {
    for (const [street, n] of [['flop',3], ['turn',4], ['river',5]]) {
      const { feedbackGood, feedbackBad } = h.streets[street];
      for (const [_, rank] of (feedbackGood + ' ' + feedbackBad).matchAll(/(ace|king|queen|jack)-high/gi)) {
        const result = evaluateBestHand(codes([...h.hero,...h.board.slice(0,n)]));
        assert.equal(result.category, 0, h.id);
        assert.equal(result.tiebreakers[0], {ace:14,king:13,queen:12,jack:11}[rank.toLowerCase()], h.id);
      }
    }
  }
});

test('orbit action accurately describes both blinds, UTG, and the first postflop actor', () => {
  for (const hand of buildFullOrbitHands(7)) {
    const {preflop, flop, turn, river} = hand.streets;
    assert.doesNotMatch(preflop.villainActionText, /1 chips/);
    if (hand.heroPos === 'UTG') assert.match(preflop.villainActionText, /first to act/i);
    if (['SB','BB','CO','HJ'].includes(hand.heroPos)) {
      for (const cfg of [flop,turn,river]) {
        assert.match(cfg.villainActionText, cfg.facingBet ? /you check/i : /you act first/i, hand.id);
      }
    }
  }
});

test('river feedback never calls a split a loss or a win', () => {
  let ties = 0;
  for (let n = 1; n <= 350; n++) {
    const h = generateProceduralTier6Hand(n, 42);
    const {winner} = resolveShowdown(codes(h.hero),codes(h.villain),codes(h.board));
    const river = h.streets.river;
    if (winner !== 'split') continue;
    ties++;
    assert.ok(river.goodActions.includes(river.facingBet ? 'call' : 'check'), h.id);
    assert.match(river.feedbackGood, /split|tie/i);
    assert.doesNotMatch(river.feedbackBad, /loses to|you have the best hand/i);
  }
  assert.ok(ties > 0);
});

test('the table does not claim hand equity, clean outs or measured EV from a draw frequency', () => {
  const table = lab('FeltLabPracticeTable');
  assert.ok(!/Clean Outs:|Draw Equity|\+EV Call|-EV Fold|\+EV Choices|strictly on Expected Value/.test(table));
  assert.ok(!/zero flush potential|only AA\/KK are ahead|Instant disciplined fold from every seat/i.test(lab('HandMatrixTierLab')));
});

const deck = [...'23456789TJQKA'].flatMap(rank => [...'cdhs'].map(suit => rank + suit));
const phaseHand = id => getPhasePracticeHands('phase-' + id[1]).find(h => h.id === id);

test('straight and flush completions agree with the evaluator, including overlapping outs', () => {
  for (const [hole, board] of [
    ['As 2c', '3d 4c 8s'], ['Ah Kd', 'Qd Jc 5s'], ['9h Jh', 'Th 8h 2c'],
    ['9h Jh', 'Th 7h 2c'], ['Kh Qh', '8h 4h 2c Jd'],
  ]) {
    const known = (hole + ' ' + board).split(' ');
    const completions = deck.filter(card => !known.includes(card) && evaluateBestHand([...known,card]).category >= 4);
    assert.equal(feltDraw(parse(hole), parse(board), 0).outs, completions.length, hole);
  }
  assert.equal(feltDraw(parse('2c 3s'), parse('7d 8c 9s Th'), 0).outs, 0);
  assert.equal(feltDraw(parse('9h Jh'), parse('Th 8h Qc'), 4).outs, 9);
  assert.equal(feltDraw(parse('9h Jh'), parse('Th 8h Qc 2d 3c'), 4).outs, 0);
  assert.equal(feltDraw(parse('9h 9d'), parse('2d 3s Kc'), 1).outs, 2);
});

test('set redraw chance matches every ordered turn and river', () => {
  const known = ['8s','8h','8d','Kc','4s'];
  const unseen = deck.filter(c => !known.includes(c));
  let hits = 0;
  for (const turn of unseen) for (const river of unseen) {
    if (turn !== river && evaluateBestHand([...known,turn,river]).category >= 6) hits++;
  }
  const chance = exerciseDrawChance({ street:'flop', cleanOuts:7, riverOutsAfterMiss:10 });
  assert.ok(Math.abs(chance - hits / (47 * 46)) < 1e-12);
  assert.match(lab('PotOddsOutsLab'), /riverOutsAfterMiss: 10/);
});

test('call price counts the bet once on all streets and next-card odds stop on the river', () => {
  for (const [street, hit] of [['preflop', null], ['flop', 9/47], ['turn', 9/46], ['river', null]]) {
    assert.deepEqual(feltCallGuide(street, 4, 17, 9), {call:4, price:4/21, hit});
    assert.equal(feltCallGuide(street, 0, 13, 9).price, 0);
  }
});

test('contributions distinguish an unacted button, a blind, and a postflop check-raise', () => {
  const co = CURATED_HANDS.find(h => h.id === 'h2');
  assert.deepEqual(preflopContributions(co), {hero:0, opponent:2, villainPosted:0});
  const wager = feltWagerLimits({heroStack:98, villainStack:94, posted:2, opponentBet:6, preflop:true});
  assert.equal(wager.minimum, 10);
  assert.equal(potFractionTotal(9, 2, wager, 1), 19);
  const hand = phaseHand('p4-13');
  const {heroStack, villainStack, pot, opponent} = packOpening(hand);
  const posted = hand.streets.flop.heroPosted;
  const raise = packWagerLimits({hand, heroStack, villainStack, posted, opponentBet:posted + opponent, pot});
  assert.deepEqual([pot, raise.call, raise.minimum, raise.maximum], [53,24,56,194]);
  assert.equal(potFractionTotal(pot, posted, raise, 1), 109);
});

test('phase coaching describes the playing kicker, paired boards, and gaps between ranks', () => {
  const h = phaseHand('p1-06');
  const result = resolveShowdown(codes(h.hero), codes(h.villain), codes(h.board));
  assert.deepEqual(result.playerA.tiebreakers.slice(0,4), [14,13,12,7]);
  assert.deepEqual(result.playerB.tiebreakers.slice(0,4), [14,13,12,11]);
  assert.match(h.streets.river.feedbackBad, /four does not play/i);
  assert.match(phaseHand('p1-14').streets.river.feedbackGood, /king, queen, seven/);
  assert.match(phaseHand('p1-18').streets.river.feedbackGood, /king high/);
  assert.match(phaseHand('p3-04').title, /one-gapper/i);
  assert.match(phaseHand('p3-11').streets.turn.feedbackBad, /two pair/);
  assert.match(phaseHand('p4-09').streets.turn.feedbackGood, /straight/);
});

test('a single short all-in after an open does not reopen raising under TDA Rule 49', () => {
  const hand = getPracticePackHands('live-rules').find(h => h.id === 'lr-3');
  const {heroStack, villainStack, hero, opponent, pot} = packOpening(hand);
  const limits = packWagerLimits({hand, heroStack, villainStack, posted:hero, opponentBet:opponent, pot, preflop:true});
  assert.deepEqual([limits.call, limits.canRaise], [3,false]);
  assert.match(hand.streets.preflop.villainActionText, /TDA Rule 49/);
  assert.doesNotMatch(hand.streets.preflop.feedbackBad, /Rule 47/);
});

test('lab examples distinguish live straddles, short stacks, and the big blind option', () => {
  assert.match(lab('ChipStackSpeedLab'), /120 BB.*240 ÷ 4 = 60 straddles/);
  assert.match(lab('PositionRadarLab'), /one caller and no raise.*check.*raise/);
  assert.match(lab('TableFlowSimulatorLab'), /Short Stack Triples.*20 \/ 75 \/ 75/);
  assert.match(lab('FloorRulingLab'), /all-in showdown, all live hands must then be tabled/);
});

test('lab labels agree with the draw, suit count and cards that play', () => {
  assert.match(lab('BoardTextureActionLab'), /ace-high and a gutshot.*holding a ten/);
  assert.match(lab('LingoDecoderLab'), /rainbow flop has three suits.*backdoor flush/);
  assert.match(lab('PloVariantTrapLab'), /Four Cards Of One Suit/);
  assert.match(lab('VillainStoryLab'), /queens and deuces beat jacks and deuces/);
  const result = resolveShowdown(['Ah','9c'], ['Ad','7s'], ['Ks','Jd','8c','5h','2s']);
  assert.equal(result.playerA.tiebreakers.findIndex((v,i) => v !== result.playerB.tiebreakers[i]), 3);
  assert.match(lab('ShowdownJudgeLab'), /Fourth Card Decides It/);
});
