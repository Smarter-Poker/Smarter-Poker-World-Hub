import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from '@babel/parser';
import babelTraverse from '@babel/traverse';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { ALL_ACADEMY_QUESTIONS } from '../src/content/academy/questionBank.server.js';
import { getLingoByTerm } from '../src/content/academy/lingo.js';
import { introIllustration } from '../src/content/academy/readerIntroIllustrations.mjs';
import { getTransferExample } from '../src/content/academy/transferExamples.js';
import { CURATED_HANDS } from '../src/components/training/academy/labs/feltLabHands.js';
import { COURSE1_CLIP_SCRIPTS, clipCues } from '../scripts/academy-video/course1ClipScripts.mjs';
import { evaluateBestHand, evaluateFiveCards, resolveShowdown } from '../src/lib/academy/showdownEvaluator.js';

const labs = new URL('../src/components/training/academy/labs/', import.meta.url);

// Several existing lab banks are static data next to JSX. Read literal values without
// importing browser code, evaluating source strings or maintaining a second set of hands.
function readLabBanks(file, ...names) {
  const ast = parse(readFileSync(new URL(file + '.jsx', labs), 'utf8'), { sourceType: 'module', plugins: ['jsx'] });
  const banks = {};
  babelTraverse.default(ast, { VariableDeclarator(path) {
    const name = path.node.id.name;
    if (!names.includes(name)) return;
    let init = path.get('init');
    if (init.isCallExpression() && init.get('callee').matchesPattern('Object.freeze')) init = init.get('arguments.0');
    const result = init.evaluate();
    assert.ok(result.confident && Array.isArray(result.value), name + ' needs a readable authored bank');
    banks[name] = result.value;
  } });
  for (const name of names) assert.ok(banks[name]?.length, file + '/' + name);
  return banks;
}

const { PUZZLES } = readLabBanks('ShowdownJudgeLab', 'PUZZLES');
const { PLO_TRAP_SPOTS } = readLabBanks('PloVariantTrapLab', 'PLO_TRAP_SPOTS');
const { SIDEPOT_SCENARIOS, CHIP_DRILLS } = readLabBanks('TableFlowSimulatorLab', 'SIDEPOT_SCENARIOS', 'CHIP_DRILLS');
const { VILLAIN_STORY_SPOTS } = readLabBanks('VillainStoryLab', 'VILLAIN_STORY_SPOTS');
const { SCENARIOS, ICM_SPOTS } = readLabBanks('PotOddsOutsLab', 'SCENARIOS', 'ICM_SPOTS');
const { DRILLS } = readLabBanks('ChipStackSpeedLab', 'DRILLS');

const codes = (cards = []) => cards.map(c => typeof c === 'string' ? c : c.rank + c.suit);
function checkDeal(id, ...groups) {
  const cards = groups.flatMap(group => codes(group));
  assert.ok(cards.every(c => /^[2-9TJQKA][cdhs]$/.test(c)), id + ' has an invalid card');
  assert.equal(new Set(cards).size, cards.length, id + ' deals the same physical card twice');
}

test('the opening deal and starting-hand chart use the cards taught on the next pages', () => {
  const deal = ALL_LESSON_CONTENT['lesson-1-1-2'].sections[0].cards;
  const opening = introIllustration('lesson-1-1-2').cards;
  assert.deepEqual(opening.hero, deal.hero);
  assert.deepEqual(opening.board, deal.board.slice(0, 3));
  const chart = ALL_LESSON_CONTENT['lesson-3-1-1'].sections[0].cards;
  assert.deepEqual(introIllustration('lesson-3-1-1').cards.hero, chart.slice(0, 2));
});

test('suited and offsuit keep their lowercase hand suffix in lessons, transfers and glossary searches', () => {
  const shorthand = ALL_LESSON_CONTENT['lesson-2-1-1'];
  const chart = ALL_LESSON_CONTENT['lesson-3-1-1'];
  for (const [text, hands] of [
    [shorthand.summary, ['AKs', 'AKo']],
    [shorthand.quickCheck.prompt, ['KQs']],
    [shorthand.quickCheck.feedback, ['KQs', 'KQo']],
    [chart.quickCheck.prompt, ['AKs']],
    [chart.quickCheck.feedback, ['AKs', 'AKo']],
    [getTransferExample(shorthand.id).explanation, ['JTo', 'JTs']],
    [getTransferExample(chart.id).explanation, ['AQo']],
  ]) {
    for (const hand of hands) assert.ok(text.includes(hand), hand);
    assert.doesNotMatch(text, /(?:^|\s)[so](?=[\s.,!?]|$)/u);
  }
  assert.equal(getLingoByTerm('Suited (s)').term, 'Suited (AKs)');
  assert.equal(getLingoByTerm('Offsuit (o)').term, 'Offsuit (AKo)');
  // The clip was re-made in-house on 2026-12-11 with new words, so it carries English captions only (englishOnlyClips.mjs).
  const cue = readFileSync(new URL('../public/academy/clips/table-talk-decoded.vtt', import.meta.url), 'utf8');
  assert.match(cue, /“s”[\s\S]+“o”/u);
  assert.match(clipCues(COURSE1_CLIP_SCRIPTS['table-talk-decoded']).join(' '), /Lowercase “s”[\s\S]+Lowercase “o”/u, 'and its script keeps them lowercase');
});

test('every authored lesson and graded question leads to a fresh practice example for its review lesson', () => {
  const prompts = new Set();
  for (const lesson of Object.values(ALL_LESSON_CONTENT)) {
    const example = getTransferExample(lesson.id);
    assert.ok(example && example.explanation && example.prompt !== lesson.quickCheck.prompt, lesson.id);
    assert.ok(example.options[example.answerIndex], lesson.id);
    assert.equal(new Set(example.options).size, example.options.length, lesson.id);
    assert.ok(!prompts.has(example.prompt), lesson.id + ' reused another lesson’s example');
    prompts.add(example.prompt);
  }
  for (const q of ALL_ACADEMY_QUESTIONS) assert.ok(getTransferExample(q.reviewLessonId), q.id);
});

test('both kicker transfer examples deal a possible shared board and award the pot at the claimed kicker', () => {
  const example = getTransferExample('lesson-1-2-4');
  const suits = { '♣': 'c', '♦': 'd', '♥': 'h', '♠': 's' };
  for (const description of [example.prompt, example.retryExample]) {
    const cards = [...description.matchAll(/(10|[2-9JQKA])([♣♦♥♠])/gu)]
      .map(([, rank, suit]) => (rank === '10' ? 'T' : rank) + suits[suit]);
    assert.equal(cards.length, 9, description);
    const ruling = resolveShowdown(cards.slice(5, 7), cards.slice(7), cards.slice(0, 5));
    assert.equal(ruling.winner, 'A', description);
    assert.equal(ruling.playerA.categoryName, 'One Pair');
    assert.equal(ruling.playerB.categoryName, 'One Pair');
  }
  assert.equal(example.options[example.answerIndex], 'You win');
});

test('all authored card visuals deal legal, unique cards within the same hand', () => {
  for (const [id, lesson] of Object.entries(ALL_LESSON_CONTENT)) {
    for (const { cards } of lesson.sections) {
      if (Array.isArray(cards)) checkDeal(id, cards);
      else if (cards) checkDeal(id, cards.hero, cards.villain, cards.board);
    }
  }
  for (const q of ALL_ACADEMY_QUESTIONS) {
    const v = q.visual || {};
    checkDeal(q.id, v.heroCards, v.villainCards, v.board);
  }
  const boards = readLabBanks('BoardTextureActionLab', 'TEXTURE_SPOTS', 'CBET_SPOTS', 'MULTIWAY_SPOTS');
  const matrix = readLabBanks('HandMatrixTierLab', 'QUIZ_HANDS', 'FACING_RAISE_SPOTS');
  for (const spot of [...Object.values(boards).flat(), ...Object.values(matrix).flat(), ...SCENARIOS, ...ICM_SPOTS,
    ...PLO_TRAP_SPOTS, ...VILLAIN_STORY_SPOTS, ...CURATED_HANDS]) {
    checkDeal(spot.id, spot.cards, spot.hero, spot.villain, spot.board);
  }
});

// A label can mention losing alternatives after the dash. Classify its stated best hand.
function namedCategory(text) {
  const label = text.split(/\s[-–—]\s/)[0];
  const categories = [
    [/royal flush/i, 'Royal Flush'],
    [/straight flush|steel wheel/i, 'Straight Flush'],
    [/four of a kind|quads|four queens/i, 'Four Of A Kind'],
    [/full house|full of/i, 'Full House'],
    [/flush/i, 'Flush'],
    [/straight|broadway|wheel/i, 'Straight'],
    [/three of a kind|set of|three nines/i, 'Three Of A Kind'],
    [/two pair/i, 'Two Pair'],
    [/pair/i, 'One Pair'],
    [/high/i, 'High Card'],
  ];
  return categories.find(([pattern]) => pattern.test(label))?.[1];
}

test('every Showdown Judge verdict, highlighted winning five and both displayed hand names agree with the evaluator', () => {
  for (const p of PUZZLES) {
    const r = resolveShowdown(p.playerA.cards, p.playerB.cards, p.board);
    assert.equal(r.winner, p.winner.toLowerCase() === 'split' ? 'split' : p.winner, p.id);
    assert.equal(namedCategory(p.playerA.handName), r.playerA.categoryName, p.id + ' player A');
    assert.equal(namedCategory(p.playerB.handName), r.playerB.categoryName, p.id + ' player B');
    const winners = r.winner === 'split' ? [p.playerA, p.playerB] : [p['player' + r.winner]];
    const bestScore = Math.max(r.playerA.score, r.playerB.score);
    for (const player of winners) {
      const available = [...player.cards, ...p.board];
      const highlighted = p.winningCards.filter(card => available.includes(card));
      assert.equal(highlighted.length, 5, p.id + ' highlights one legal five-card hand per winner');
      assert.equal(evaluateFiveCards(highlighted).score, bestScore, p.id);
    }
    assert.ok(p.winningCards.every(card => winners.some(player => [...player.cards, ...p.board].includes(card))), p.id);
  }
});

test('every complete graded Hold’em showdown has the correct keyed winner', () => {
  for (const q of ALL_ACADEMY_QUESTIONS) {
    const v = q.visual || {};
    if (v.heroCards?.length !== 2 || v.villainCards?.length !== 2 || v.board?.length !== 5) continue;
    const { winner } = resolveShowdown(v.heroCards, v.villainCards, v.board);
    const label = q.options.find(o => o.id === q.correctOptionId).label;
    const identifiesWinner = { A: /^(you win|player a (still )?wins)/i,
      B: /^(opponent wins|player b wins)/i, split: /^split pot/i };
    assert.match(label, identifiesWinner[winner], q.id);
  }
});

function choose(cards, count) {
  if (!count) return [[]];
  return cards.flatMap((card, index) => choose(cards.slice(index + 1), count - 1).map(rest => [card, ...rest]));
}

test('each Omaha answer obeys exactly two private cards and three board cards', () => {
  for (const p of PLO_TRAP_SPOTS) {
    const legalHands = choose(codes(p.hero), 2).flatMap(hole =>
      choose(codes(p.board), 3).map(board => evaluateFiveCards([...hole, ...board])));
    const best = legalHands.reduce((a, b) => a.score > b.score ? a : b);
    const label = p.options.find(o => o.id === p.correctId).label;
    assert.equal(namedCategory(label), best.categoryName, p.id);
  }
});

test('all four streets of each curated Felt hand offer legal recommended actions and valid sizes', () => {
  for (const hand of CURATED_HANDS) {
    assert.deepEqual(Object.keys(hand.streets), ['preflop', 'flop', 'turn', 'river'], hand.id);
    assert.equal(hand.hero.length, 2);
    assert.equal(hand.villain.length, 2);
    assert.equal(hand.board.length, 5);
    for (const [street, state] of Object.entries(hand.streets)) {
      assert.ok(Number.isFinite(state.facingBet) && state.facingBet >= 0, hand.id + street);
      const legal = state.facingBet > 0 ? ['fold', 'call', 'raise'] : ['check', 'bet'];
      assert.ok(state.goodActions.length && state.goodActions.every(a => legal.includes(a)), hand.id + street);
      if (state.goodActions.includes('bet')) assert.ok(state.betSize > 0, hand.id + street);
      if (state.goodActions.includes('raise')) assert.ok(state.raiseSize > state.facingBet, hand.id + street);
    }
  }
});

const stackValue = stacks => stacks.reduce((sum, s) => sum + (s.denomination ?? s.denom) * s.count, 0);
test('chip drills and split pots conserve actual contributed chips', () => {
  for (const s of SIDEPOT_SCENARIOS) {
    const stacks = s.players.map(p => p.stack);
    checkDeal(s.id, ...s.players.map(p => p.hand), s.board);
    assert.equal(s.mainPot, Math.min(...stacks) * stacks.length, s.id);
    assert.equal(s.mainPot + s.sidePot, stacks.reduce((a,b) => a + b), s.id);
    const scores = s.players.map(p => evaluateBestHand([...p.hand, ...s.board]).score);
    const main = scores.indexOf(Math.max(...scores));
    const eligible = scores.map((score, i) => stacks[i] > Math.min(...stacks) ? score : -1);
    const side = eligible.indexOf(Math.max(...eligible));
    assert.ok(s.mainWinner.startsWith('Seat ' + (main + 1)), s.id + ' main');
    assert.ok(s.sideWinner.startsWith('Seat ' + (side + 1)), s.id + ' side');
  }
  for (const drill of CHIP_DRILLS) {
    const value = stackValue(drill.stacks);
    let answer = value;
    if (drill.heroPosted) answer -= stackValue(drill.heroPosted);
    else if (drill.type === 'Half-Pot Bet Sizing') answer /= 2;
    else if (drill.type === 'Minimum Legal Re-Raise') answer = value + (value - 10);
    assert.equal(drill.answer, answer + ' Chips', drill.id);
  }
  for (const d of DRILLS) {
    const value = stackValue(d.stacks);
    const answer = d.options.find(option => option.id === d.correctId).label.replaceAll(',', '');
    if (d.mode === 'stack') assert.match(answer, new RegExp('\\b' + value + '\\b'), d.id);
    if (d.mode === 'bb') {
      const blind = d.id === 'bb-6' ? 4 : Number(d.stakes.match(/BB = \$?(\d+)/i)[1]);
      assert.equal(parseFloat(answer), value / blind, d.id);
    }
  }
});

test('Villain Story pot displays reconcile with the actual bets, calls, dead blinds and starting stacks on every street', () => {
  for (const s of VILLAIN_STORY_SPOTS) {
    const [pre, flop, turn, river] = s.streets;
    assert.deepEqual(s.streets.map(st => st.boardCount), [0, 3, 4, 5], s.id);
    const opening = Number(pre.actionText.match(/opens? to ([\d.]+) BB/i)[1]);
    const positions = [s.heroPos, s.villainPos];
    const deadBlinds = (positions.includes('BB') ? 0 : 1) + (positions.includes('SB') ? 0 : 0.5);
    let invested = opening;
    let pot = deadBlinds + opening * 2;
    assert.equal(parseFloat(pre.potText), pot, s.id);
    for (const st of [flop, turn, river]) {
      const raiseTo = st.actionText.match(/raises? to ([\d.]+) BB/i);
      const bet = st.actionText.match(/bets? (?:the remaining )?([\d.]+) BB/i);
      const amount = Number(raiseTo?.[1] ?? bet?.[1] ?? 0);
      const called = /\bcall(?:s|ed)?\b/i.test(st.actionText.split(/\. You have seen|\. This player|\. The cutoff has/i)[0]);
      if (raiseTo) assert.ok(Number(raiseTo[1]) >= 2 * Number(bet[1]), s.id);
      if (st.actionText.includes('remaining')) {
        assert.equal(invested + amount, Number(s.stakes.match(/6-Max ([\d.]+) BB/)[1]), s.id + ' all-in stack');
      }
      if (called) invested += amount;
      pot += amount * (called ? 2 : 1);
      assert.equal(parseFloat(st.potText), pot, s.id + ' ' + st.key);
      const price = st.potText.match(/Facing ([\d.]+) BB/);
      if (price) assert.equal(Number(price[1]), amount, s.id + ' price');
    }
  }
});

const deck = [...'23456789TJQKA'].flatMap(rank => [...'cdhs'].map(suit => rank + suit));
test('the kicker and capstone lessons count only unseen cards and distinguish improvements from wins', () => {
  const kicker = ALL_LESSON_CONTENT['lesson-3-1-4'].sections[0];
  const { hero, villain, board } = kicker.cards;
  const unseenTurn = deck.filter(card => ![...hero, ...villain, ...board].includes(card));
  assert.equal(unseenTurn.length, 45);
  assert.equal(unseenTurn.filter(card => card[0] === '5').length, 3);
  assert.match(kicker.mathBox.result, /3 ÷ 45/);

  const capstone = ALL_LESSON_CONTENT['lesson-5-4-3'].sections[0];
  const held = [...capstone.cards.hero, ...capstone.cards.board];
  const rivers = deck.filter(card => !held.includes(card));
  const improvements = rivers.filter(river => ['Flush', 'Straight'].includes(evaluateBestHand([...held, river]).categoryName));
  assert.equal(improvements.length, 12);
  assert.equal(rivers.length, 46);
  assert.match(capstone.mathBox.result, /12 of 46/);
});

test('each authored outs drill counts physical unseen cards that complete its specified draw', () => {
  for (const s of SCENARIOS) {
    const held = codes(s.hero);
    const seen = [...held, ...codes(s.board)];
    const unseen = deck.filter(card => !seen.includes(card));
    const outs = unseen.filter(card => {
      if (s.id === 'set-draw-turn') return card[0] === held[0][0];
      if (s.id === 'two-overcards-flop') return held.some(h => h[0] === card[0]);
      if (s.id === 'dirty-outs-turn' && card[1] === 's') return false;
      const best = evaluateBestHand([...seen, card]);
      return ['Straight', 'Flush', 'Straight Flush', 'Royal Flush'].includes(best.categoryName);
    });
    assert.equal(outs.length, s.cleanOuts, s.id);
    assert.equal(s.outsOptions.filter(n => n === outs.length).length, 1, s.id);
    assert.ok(s.bet > 0 && s.pot > 0, s.id);
    assert.equal(s.board.length, s.street === 'flop' ? 3 : 4, s.id);
  }
});

test('curated raise, pot-size and oversized-chip answers match the exercise prices', () => {
  const potAnswers = {
    'pot-1': 3 * 10 + 1 + 2, 'pot-2': 40 + (40 - 15), 'pot-3': 60 / 3,
    'pot-4': (3 + 2) * 3, 'pot-5': 100 + 50 * 2, 'pot-6': 12,
  };
  for (const d of DRILLS.filter(d => d.mode === 'pot')) {
    const amounts = d.options
      .find(o => o.id === d.correctId)
      .label.match(/([\d,]+)\s*Chips/gi)
      .map(token => Number(token.replace(/\s*Chips/i, '').replaceAll(',', '')));
    assert.equal(amounts[0], potAnswers[d.id], d.id);
    if (d.id === 'pot-6') assert.equal(amounts[1], 25 - potAnswers[d.id]);
  }
});

test('both bomb pot boards constrain the draw and aces full can lose to quads', () => {
  const { VARIANT_SCENARIOS: spots } = readLabBanks('PloVariantTrapLab', 'VARIANT_SCENARIOS');
  const answer = s => s.options.find(o => o.id === s.correctId).label;
  const known = ['Kc','Qh','Kd','9d','4s','Jc','Ts','8s'];
  const outs = deck.filter(c => !known.includes(c) &&
    evaluateBestHand(['Kc','Qh','Jc','Ts','8s',c]).categoryName === 'Straight');
  assert.deepEqual(outs.sort(), ['9c','9h','9s','Ac','Ad','Ah','As']);
  assert.match(spots[0].prompt, /K♣ Q♥.*K♦ 9♦ 4♠.*J♣ T♠ 8♠/);
  assert.match(answer(spots[0]), /Open-Ended Straight Draw/);
  const board = ['As','Tc','Td'];
  const full = evaluateFiveCards(['Ac','Ad',...board]);
  const quads = evaluateFiveCards(['Th','Ts',...board]);
  assert.ok(quads.score > full.score);
  assert.match(spots[1].prompt, /A♣ A♦ Q♥ 7♥.*A♠ T♣ T♦/);
  assert.match(answer(spots[1]), /Quad Tens/);
  assert.match(answer(spots[2]), /100 Big Blinds Or 50 Straddles/);
  assert.doesNotMatch(JSON.stringify(ICM_SPOTS), /Nash|12 BB effective vs a 7|forced all-in immediately|costs 2.5 BB/i);
});

test('the decoder demonstrates a set, a blocker and a lead after a flop call', () => {
  const { LINGO_SCENARIOS: scenarios } = readLabBanks('LingoDecoderLab','LINGO_SCENARIOS');
  const text = id => scenarios.find(s => s.id === id).sentence;
  assert.match(text('set-slowplay-jam'), /4♠ 4♥ on K♦ 9♣ 4♦/);
  assert.match(text('nut-blocker-barrel'), /K♠ 8♦ 3♠.*6♠/);
  assert.match(text('complete-monotone-donk'), /button bets and the big blind calls/);
  for (const s of scenarios) for (const q of s.questions) assert.ok(q.options.includes(q.answer), s.id);
});
