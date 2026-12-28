import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFullOrbitHands, CURATED_HANDS, generateProceduralTier6Hand } from '../src/components/training/academy/labs/feltLabHands.js';
import { evaluateBestHand, resolveShowdown } from '../src/lib/academy/showdownEvaluator.js';

import { feltDraw, feltCallGuide, exerciseDrawChance, potFractionTotal } from '../src/components/training/academy/labs/feltLabDraws.mjs';
import { getPhasePracticeHands } from '../src/components/training/academy/labs/phasePracticePacks.js';
import { getPracticePackHands, packOpening, packWagerLimits } from '../src/components/training/academy/labs/feltLabPracticePacks.js';
import { preflopContributions, feltWagerLimits } from '../src/lib/academy/feltWagers.mjs';

import ts from 'typescript';
import { runInNewContext } from 'node:vm';
import * as pokerMath from '../src/lib/learn/pokerMath.js';
import { countLabel } from '../src/lib/format/countLabel.mjs';
import { copyLabText } from '../src/components/training/academy/labs/labClipboard.mjs';
import { bestFiveRanks, splitFeltPot } from '../src/components/training/academy/labs/feltLabResults.mjs';

import * as openingRanges from '../src/components/training/academy/labs/openingRanges.mjs';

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
// Exercise the actual generators without mounting the UI or changing global Math.random.
function generatedLab(name, exportsList) {
  const source = lab(name) + '\nexport { ' + exportsList + ' };';
  const {outputText} = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.React },
    fileName: name + '.jsx',
  });
  const math = Object.create(Math);
  let seed = 719;
  math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const exports = {};
  const modules = {
    '../../../../lib/learn/pokerMath': pokerMath,
    '../../../../lib/format/countLabel.mjs': { countLabel },
    './openingRanges.mjs': openingRanges,
    './feltLabDraws.mjs': { exerciseDrawChance },
  };
  runInNewContext(outputText, { exports, Math: math, require: id => modules[id] || {} });
  return exports;
}

test('generated betting sequences use full raises and one legal answer', () => {
  const { generateActionOrderQuestion } = generatedLab('TableFlowSimulatorLab', 'generateActionOrderQuestion');
  const betSizes = new Set();
  const categories = new Set();
  for (let i = 0; i < 1400; i++) {
    const spot = generateActionOrderQuestion(i);
    assert.equal(new Set(spot.options).size, 4);
    assert.ok(spot.options.includes(spot.answer));
    categories.add(spot.category);
    if (spot.category !== 'Minimum Raise' || spot.street === 'Preflop') continue;
    const [bet, raiseTo] = spot.prompt.match(/\d+/g).map(Number);
    assert.ok(raiseTo - bet >= bet, spot.prompt);
    assert.equal(parseInt(spot.answer, 10), raiseTo * 2 - bet);
    betSizes.add(bet);
  }
  assert.equal(betSizes.size, 6);
  assert.equal(categories.size, 4);
});

test('generated showdowns never print the same hand on both sides of a decisive kicker', () => {
  const { evaluateBestSevenCardHand, dealLiveShowdownHand, createMulberry32 } =
    generatedLab('ShowdownJudgeLab', 'evaluateBestSevenCardHand, dealLiveShowdownHand, createMulberry32');
  const rng = createMulberry32(75);
  const outcomes = new Set();
  for (let i = 0; i < 180; i++) {
    const {playerA, playerB, board, winner, pot, explanation} = dealLiveShowdownHand(rng, i);
    const result = resolveShowdown(playerA.cards, playerB.cards, board);
    outcomes.add(winner);
    assert.equal(winner, {A:'hero', B:'villain', split:'split'}[result.winner]);
    assert.equal(playerA.handName === playerB.handName, winner === 'split', explanation);
    if (winner === 'split') assert.ok(explanation.includes(String(pot / 2) + ' chips'));
  }
  assert.equal(outcomes.size, 3);
  for (const [a,b,board] of [
    ['Ah 4c','As Jd','Ad Kd Qs 7c 2h'], ['Ah 9c','Ad 7s','Ks Jd 8c 5h 2s'],
    ['9h 6c','7h 5d','Ah Kh Qh 8h 2s'],
  ]) {
    const show = cards => evaluateBestSevenCardHand(cards.split(' '), board.split(' ')).name;
    assert.notEqual(show(a), show(b));
  }
});

test('draw exercises, seat prompts and chip totals agree with the cards, seats and stacks shown', () => {
  const { generateProceduralPotOddsHand, computeScenarioMath } =
    generatedLab('PotOddsOutsLab', 'generateProceduralPotOddsHand, computeScenarioMath');
  const { generateEndlessChipDrill } = generatedLab('ChipStackSpeedLab', 'generateEndlessChipDrill');
  const { generateSeatBlitzPrompt, ROLES_6MAX, ROLES_9MAX } =
    generatedLab('PositionRadarLab', 'generateSeatBlitzPrompt, ROLES_6MAX, ROLES_9MAX');
  const draws = new Set();
  for (let i = 0; i < 240; i++) {
    const draw = generateProceduralPotOddsHand(i);
    const calc = computeScenarioMath(draw);
    assert.ok(Math.abs(calc.exactEq - calc.reqEq) >= 0.018);
    assert.equal(calc.callPrice, draw.bet / (draw.pot + 2 * draw.bet));
    const cards = codes([...draw.hero, ...draw.board]);
    const category = evaluateBestHand(cards).category;
    const outs = category === 3 ? (draw.street === 'flop' ? 7 : 10) : feltDraw(draw.hero, draw.board, category).outs;
    assert.equal(outs, draw.cleanOuts, cards.join(' '));
    draws.add(draw.drawType + draw.street);
    const drill = generateEndlessChipDrill(i);
    const total = drill.stacks.reduce((sum, stack) => sum + stack.count * stack.denomination, 0);
    assert.equal(drill.options.find(o => o.id === drill.correctId).label, countLabel(total, 'Chip'));
    assert.equal(drill.explanation.split('=').length, 2);
    for (const [mode, roles] of [['6max', ROLES_6MAX], ['9max', ROLES_9MAX]]) {
      const q = generateSeatBlitzPrompt(mode, i);
      assert.ok(q.options.includes(q.answer));
      assert.doesNotMatch(q.explanation, /\([^()]*\(/);
      const answerSeat = (q.btnSeat + roles.indexOf(q.targetRole)) % roles.length;
      if (q.highlightSeat !== null) assert.equal(q.highlightSeat, answerSeat);
      else assert.equal(q.answer, 'Seat ' + (answerSeat + 1));
    }
  }
  assert.equal(draws.size, 12);
});

test('all 845 snap drill descriptions agree with the chart', () => {
  const { ALL_169_HANDS, SNAP_POSITIONS, describeHand, gradeSnapSpot } =
    generatedLab('HandMatrixTierLab', 'describeHand');
  for (const code of ALL_169_HANDS) for (const seat of SNAP_POSITIONS) {
    const details = describeHand(code, seat);
    const grade = gradeSnapSpot(code, seat.id);
    assert.equal(details.isOpen, grade === 'open_raise');
    assert.ok(details.openReason.includes((details.isOpen ? 'opens ' : 'folds ') + code + ' from ' + seat.id));
  }
});

test('showdown labels show every playing rank, and odd chips go clockwise from the button', () => {
  assert.equal(bestFiveRanks([1,14,13,12,7]), 'A-A-K-Q-7');
  assert.equal(bestFiveRanks([4,5]), '5-4-3-2-A');
  assert.equal(bestFiveRanks([6,9,8]), '9-9-9-8-8');
  assert.deepEqual(splitFeltPot(31, ['villain','hero'], {heroPos:'BB',villainPos:'BTN'}), {hero:16,villain:15});
  assert.deepEqual(splitFeltPot(32, ['villain','hero','pete'], {
    heroPos:'BTN', villainPos:'HJ', others:[{id:'pete',pos:'BB'}],
  }), {hero:10,villain:11,pete:11});
});

test('copy confirmation requires the browser to accept the actual text', async () => {
  assert.equal(await copyLabText('review', {}), false);
  assert.equal(await copyLabText('review', {clipboard:{writeText:async () => {throw new Error('denied');}}}), false);
  let actual;
  assert.equal(await copyLabText('review', {clipboard:{writeText:async value => {actual = value;}}}), true);
  assert.equal(actual, 'review');
  for (const page of ['FloorRulingLab', 'ShowdownJudgeLab', 'FeltLabPracticeTable']) {
    assert.match(lab(page), /await copyLabText\(/);
    assert.match(lab(page), /Manually/);
  }
});

test('orbit opening decisions match the chart for every seat and both card orders', () => {
  const { startingCode, OPENING_RANGES } = openingRanges;
  assert.equal(startingCode(parse('Th Js')), 'JTo');
  assert.equal(startingCode(parse('Js Th')), 'JTo');
  assert.equal(startingCode(parse('2s As')), 'A2s');
  assert.equal(startingCode(parse('Ac Ah')), 'AA');
  assert.ok(OPENING_RANGES.BTN.has('JTo'));
  assert.ok(!OPENING_RANGES.UTG.has('JTo'));
  const seen = new Set();
  for (let seed = 0; seed < 55; seed++) {
    for (const {heroPos,hero,streets} of buildFullOrbitHands(seed)) {
      const cfg = streets.preflop;
      if (heroPos === 'BB') continue;
      const code = startingCode(hero);
      const action = OPENING_RANGES[heroPos].has(code) ? 'raise' : 'fold';
      seen.add(heroPos + action);
      assert.deepEqual(cfg.goodActions, [action]);
      assert.ok(cfg.feedbackGood.includes(code));
      assert.doesNotMatch(cfg.villainActionText, /in the (?:UTG|BTN)/);
      for (const street of Object.values(streets)) {
        const copy = [street.villainActionText, street.feedbackGood, street.feedbackBad].join(' ');
        assert.doesNotMatch(copy, /undefined|NaN|1 chips\b|has enough equity to continue/);
      }
    }
  }
  assert.equal(seen.size, 10);
});

test('showdown resolver distinguishes deep flush and high-card ties without requiring identical physical cards', () => {
  for (const [a, b, board, winner] of [
    ['9h 6c', '7h 5d', 'Ah Kh Qh 8h 2s', 'A'],
    ['7h 5d', '9h 6c', 'Ah Kh Qh 8h 2s', 'B'],
    ['Ah 9c', 'Ad 7s', 'Ks Jd 8c 5h 2s', 'A'],
    ['As 9h', 'Ad 9s', 'Ks Jd 8c 5h 2s', 'split'],
  ]) {
    const result = resolveShowdown(a.split(' '), b.split(' '), board.split(' '));
    assert.equal(result.winner, winner);
    assert.equal(result.playerA.description === result.playerB.description, winner === 'split');
    if (winner === 'split') assert.match(result.ruling, /equally ranked/);
    else assert.ok(result.ruling.startsWith('Player ' + winner + ' wins.'));
  }
});

test('out-of-turn ruling is multiway and distinguishes the heads-up restriction', () => {
  const { RULINGS } = generatedLab('FloorRulingLab', 'RULINGS');
  const spot = RULINGS.find(r => r.id === 'out-of-turn');
  assert.match(spot.incident, /Seats 3, 5 and 7 remain/);
  assert.match(spot.options[spot.answerIndex], /bet stands/);
  assert.match(spot.rationale, /Rule 55A.*Rule 55B.*checks out of turn.*calling or folding/);
  assert.match(lab('FloorRulingLab'), /if \(isRevealed \|\| isVerbalLocked\) return/);
  assert.match(lab('FloorRulingLab'), /verbalDone \|\| timerPaused \|\| timerSec === 0/);
});

test('folded hypothetical hands, hand transfers and remaining action have distinct outcomes', () => {
  const practice = lab('FeltLabPracticeTable');
  assert.match(practice, /seatsBehind \|\| preflopBets.villainPosted === 0/);
  assert.match(practice, /if \(!actionMayContinue\) endVillain \+= finalPot/);
  assert.match(practice, /setItem\(PA_PREFILL_STORAGE_KEY[\s\S]*?catch \{\s*setSaveNotice\([^;]+;\s*return;\s*\}\s*router.push/);
  assert.match(lab('AcademyFoundationPractice'), /answer === 'fold' \? 'What You Would Have Made' : 'Winning Five'/);
});
