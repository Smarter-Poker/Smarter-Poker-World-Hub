/**
 * Felt Lab practice packs: every scripted hand must agree with a real evaluator.
 *
 * The five packs (9-Max Live Ring, Multiway And Straddle Pots, 4-Card PLO,
 * Tournament Bubble, Live Casino Rules And Etiquette) are scripted teaching
 * hands. A script that says "your kings win" while the cards say otherwise
 * teaches a beginner the wrong thing, so this file proves the cards, the chips
 * and the lesson links for every hand.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PRACTICE_PACKS,
  PRACTICE_PACK_IDS,
  PACK_STREET_ORDER,
  LESSON_SPOT_MAP,
  getPracticePack,
  getPracticePackHands,
  isPracticePackId,
  resolveLessonFeltSpot,
  resolvePackShowdown,
  packHandCardCodes,
  packOpening,
  packOthersLiveAt,
  packOthersMatching,
  packWagerLimits,
  evaluateBestPloHand,
  evaluateBestHoldemHand,
  describePloCardsUsed,
  computePloPotLimitMax,
  compareScores,
} from '../src/components/training/academy/labs/feltLabPracticePacks.js';
import { resolveShowdown } from '../src/lib/academy/showdownEvaluator.js';
import { getLessonMetaById } from '../src/content/academy/curriculum.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const PERSONA_IDS = ['pete', 'tina', 'mike', 'sam'];
const ALL_HANDS = PRACTICE_PACK_IDS.flatMap((id) => getPracticePackHands(id));
const codes = (cards) => cards.map((c) => `${c.rank}${c.suit}`);
const card = (code) => ({ rank: code[0], suit: code[1] });

test('the five packs exist and ship 30 verified hands (6 per pack)', () => {
  assert.deepEqual(PRACTICE_PACK_IDS, ['nine-max', 'multiway', 'plo', 'bubble', 'live-rules']);
  assert.equal(ALL_HANDS.length, 30);
  for (const pack of PRACTICE_PACKS) {
    const hands = getPracticePackHands(pack.id);
    assert.equal(hands.length, 6, `${pack.id} has ${hands.length} hands`);
    assert.equal(new Set(hands.map((h) => h.id)).size, hands.length, `${pack.id} hand ids are unique`);
    assert.ok(pack.terms.length >= 3, `${pack.id} explains its new words`);
    assert.equal(getPracticePack(pack.id), pack);
    for (const hand of hands) assert.equal(hand.pack, pack.id);
  }
  assert.equal(isPracticePackId('rules'), false);
  assert.equal(isPracticePackId(undefined), false);
  assert.deepEqual(getPracticePackHands('nope'), []);
});

test('no hand deals the same card twice', () => {
  for (const hand of ALL_HANDS) {
    const all = packHandCardCodes(hand);
    assert.equal(new Set(all).size, all.length, `${hand.id} repeats a card: ${all.join(' ')}`);
    assert.equal(hand.board.length, 5, `${hand.id} board`);
    const holeCount = hand.variant === 'plo' ? 4 : 2;
    assert.equal(hand.hero.length, holeCount, `${hand.id} hero cards`);
    assert.equal(hand.villain.length, holeCount, `${hand.id} opponent cards`);
    for (const other of hand.others || []) assert.equal(other.cards.length, holeCount, `${hand.id} ${other.id}`);
    for (const code of all) assert.match(code, /^[2-9TJQKA][shdc]$/, `${hand.id} ${code}`);
  }
});

test('the scripted winner is the evaluator winner among every hand still in', () => {
  for (const hand of ALL_HANDS) {
    const showdown = resolvePackShowdown(hand);
    assert.equal(showdown.winner, hand.result.winner, `${hand.id}: script says ${hand.result.winner}`);
    const liveIds = ['hero', 'villain', ...packOthersLiveAt(hand, 'showdown').map((o) => o.id)];
    assert.deepEqual(Object.keys(showdown.results), liveIds, `${hand.id} evaluates every live hand`);
  }
});

test('Hold\'em pack winners match the independent Academy showdown evaluator', () => {
  for (const hand of ALL_HANDS.filter((h) => h.variant !== 'plo')) {
    const live = [
      { id: 'hero', cards: hand.hero },
      { id: 'villain', cards: hand.villain },
      ...packOthersLiveAt(hand, 'showdown').map((o) => ({ id: o.id, cards: o.cards })),
    ];
    // Round-robin with the two-player reference evaluator: the scripted winner beats everyone.
    const winner = live.find((p) => p.id === hand.result.winner);
    assert.ok(winner, `${hand.id} names a winner who is still in`);
    for (const rival of live.filter((p) => p !== winner)) {
      const sd = resolveShowdown(codes(winner.cards), codes(rival.cards), codes(hand.board));
      assert.equal(sd.winner, 'A', `${hand.id}: ${winner.id} must beat ${rival.id}`);
    }
  }
});

test('Omaha evaluation uses exactly two hole cards and three board cards', () => {
  for (const hand of ALL_HANDS.filter((h) => h.variant === 'plo')) {
    for (const hole of [hand.hero, hand.villain]) {
      const result = evaluateBestPloHand(hole, hand.board);
      assert.equal(result.usedHoleCards.length, 2, hand.id);
      assert.equal(result.usedBoardCards.length, 3, hand.id);
      for (const used of result.usedHoleCards) assert.ok(hole.includes(used));
      for (const used of result.usedBoardCards) assert.ok(hand.board.includes(used));
    }
    const sentence = describePloCardsUsed(evaluateBestPloHand(hand.hero, hand.board));
    assert.match(sentence, /^Your hand uses the .+ and the .+ from your four cards, with the .+, the .+ and the .+ from the board\.$/);
  }

  // One spade in hand with four on the board is NOT a flush in Omaha.
  const oneSpade = ['As', 'Kh', 'Jd', 'Tc'].map(card);
  const fourSpadeBoard = ['Ks', '7s', '2d', '4s', '9s'].map(card);
  assert.equal(evaluateBestPloHand(oneSpade, fourSpadeBoard).label, 'One Pair, Kings');
  assert.equal(evaluateBestHoldemHand(oneSpade.slice(0, 2), fourSpadeBoard).label, 'Flush, Ace High');

  // One king in hand on a king, king, seven, two, seven board is three kings, not a full house.
  const oneKing = ['Ks', 'Ad', 'Qc', 'Jh'].map(card);
  const pairedBoard = ['Kh', 'Kd', '7s', '2c', '7h'].map(card);
  assert.equal(evaluateBestPloHand(oneKing, pairedBoard).label, 'Three Of A Kind, Kings');
  const fullHouse = evaluateBestPloHand(['Kc', '7d', '9s', '8s'].map(card), pairedBoard);
  assert.equal(fullHouse.label, 'Full House, Kings Full Of Sevens');
  assert.ok(compareScores(fullHouse.score, evaluateBestPloHand(oneKing, pairedBoard).score) > 0);

  // Before the flop there is no five-card hand to name.
  assert.equal(evaluateBestPloHand(oneKing, []).label, 'Four Starting Cards');
});

test('pot-limit sizing caps every Omaha bet and raise', () => {
  assert.equal(computePloPotLimitMax(14, 0, 0), 14, 'no bet to call: the pot');
  assert.equal(computePloPotLimitMax(3, 2, 0), 7, 'blinds 1 and 2: a pot raise is to 7');
  assert.equal(computePloPotLimitMax(20, 10, 0), 40, 'pot 10, bet 10: raise to 40');
  assert.equal(computePloPotLimitMax(4, 2, 1), 7, 'small blind completes then raises the pot');

  for (const hand of ALL_HANDS.filter((h) => h.variant === 'plo')) {
    const opening = packOpening(hand);
    const pre = hand.streets.preflop;
    const limits = packWagerLimits({
      hand, heroStack: opening.heroStack, villainStack: opening.villainStack,
      posted: opening.hero, opponentBet: opening.opponent, pot: pre.pot, preflop: true,
    });
    assert.equal(limits.potLimitMax, computePloPotLimitMax(pre.pot, opening.opponent, opening.hero), hand.id);
    assert.ok(limits.maximum <= limits.potLimitMax, `${hand.id} maximum is capped at the pot limit`);
    assert.ok(pre.raiseSize <= limits.potLimitMax, `${hand.id} scripted preflop raise ${pre.raiseSize} fits the pot limit ${limits.potLimitMax}`);
  }

  // Hold'em hands are never capped by the pot.
  const nlh = getPracticePackHands('nine-max')[0];
  const open = packOpening(nlh);
  const free = packWagerLimits({ hand: nlh, heroStack: open.heroStack, villainStack: open.villainStack, posted: 0, opponentBet: 2, pot: 3, preflop: true });
  assert.equal(free.potLimitMax, null);
  assert.equal(free.maximum, 200);
  assert.equal(free.minimum, 4);

  // A straddle doubles the minimum raise.
  const straddled = getPracticePackHands('multiway').find((h) => h.blinds.straddle);
  const so = packOpening(straddled);
  const sLimits = packWagerLimits({ hand: straddled, heroStack: so.heroStack, villainStack: so.villainStack, posted: so.hero, opponentBet: so.opponent, pot: straddled.streets.preflop.pot, preflop: true });
  assert.equal(sLimits.call, 4);
  assert.equal(sLimits.minimum, 8);
});

test('the opening pot equals the blinds, antes and bets actually posted', () => {
  for (const hand of ALL_HANDS) {
    const pre = hand.streets.preflop;
    const posted = {};
    posted[hand.heroPos] = pre.heroPosted || 0;
    posted[hand.villainPos] = packOpening(hand).villainPosted;
    for (const other of hand.others || []) posted[other.pos] = other.preflopBet || 0;
    let pot = hand.blinds.ante || 0;
    for (const seat of hand.seats) {
      const blind = seat === 'SB' ? hand.blinds.sb
        : seat === 'BB' ? hand.blinds.bb
        : seat === hand.blinds.straddle?.seat ? hand.blinds.straddle.amount
        : 0;
      pot += Math.max(blind, posted[seat] || 0);
    }
    assert.equal(pre.pot, pot, `${hand.id} opening pot`);
    assert.ok(hand.seats.includes(hand.heroPos) && hand.seats.includes(hand.villainPos), hand.id);
    assert.notEqual(hand.heroPos, hand.villainPos, hand.id);
    assert.equal(new Set([hand.heroPos, hand.villainPos, ...(hand.others || []).map((o) => o.pos)]).size,
      2 + (hand.others || []).length, `${hand.id} one player per seat`);
  }
});

test('scripts are playable: actions, opponents and streets are consistent', () => {
  for (const hand of ALL_HANDS) {
    assert.ok(PERSONA_IDS.includes(hand.villainId), `${hand.id} opponent is a named lab character`);
    for (const other of hand.others || []) {
      assert.ok(PERSONA_IDS.includes(other.id) && other.id !== hand.villainId, `${hand.id} ${other.id}`);
      assert.ok(other.foldsOn === null || ['flop', 'turn', 'river'].includes(other.foldsOn), `${hand.id} foldsOn`);
    }
    const streets = PACK_STREET_ORDER.filter((s) => hand.streets[s]);
    assert.equal(streets[0], 'preflop');
    assert.deepEqual(streets, PACK_STREET_ORDER.slice(0, streets.length), `${hand.id} streets are in order`);
    for (const street of streets) {
      const cfg = hand.streets[street];
      const legal = cfg.facingBet > 0 ? ['fold', 'call', 'raise'] : ['fold', 'check', 'bet'];
      assert.ok(cfg.goodActions.length > 0, `${hand.id} ${street}`);
      for (const action of cfg.goodActions) assert.ok(legal.includes(action), `${hand.id} ${street} ${action}`);
      assert.ok(cfg.villainActionText && cfg.feedbackGood && cfg.feedbackBad, `${hand.id} ${street} wording`);
      if (street !== 'preflop' && cfg.facingBet > 0) {
        assert.ok(cfg.villainActionText.includes(`bets ${cfg.facingBet} chips`), `${hand.id} ${street} names the ${cfg.facingBet} chip bet`);
      }
      if (cfg.villainResponseOnAggro === 'fold') {
        const next = PACK_STREET_ORDER[PACK_STREET_ORDER.indexOf(street) + 1] || 'showdown';
        assert.equal(packOthersLiveAt(hand, next).length, 0, `${hand.id} ${street}: nobody else stays when the opponent folds`);
      }
    }
    if (streets.length < 4) {
      assert.ok(hand.streets.preflop.pushOrFold, `${hand.id}: only push or fold hands may end before the flop`);
    }
  }
});

test('multiway hands keep more than one opponent live and evaluate all of them', () => {
  const hands = getPracticePackHands('multiway');
  assert.ok(hands.every((h) => (h.others || []).length >= 1), 'every multiway hand has an extra opponent');
  assert.ok(hands.filter((h) => packOthersLiveAt(h, 'flop').length >= 1).length >= 4, 'most hands are multiway on the flop');
  assert.ok(hands.some((h) => packOthersLiveAt(h, 'showdown').length >= 1), 'an extra opponent reaches a showdown');
  assert.ok(hands.some((h) => h.blinds.straddle?.amount === 4), 'a straddle hand exists');
  assert.ok(hands.some((h) => h.streets.preflop.villainActionText.includes('limp')), 'a limped pot exists');

  // mw-2: three hands are shown down and the flush beats two pair and one pair.
  const threeWay = hands.find((h) => h.id === 'mw-2');
  const sd = resolvePackShowdown(threeWay);
  assert.deepEqual(Object.keys(sd.results), ['hero', 'villain', 'pete']);
  assert.equal(sd.results.villain.label, 'Flush, Ace High');
  assert.equal(sd.results.pete.label, 'Two Pair, Kings And Nines');
  assert.equal(sd.results.hero.label, 'One Pair, Kings');
  assert.deepEqual(packOthersLiveAt(threeWay, 'flop').map((o) => o.id), ['tina', 'pete']);
  assert.deepEqual(packOthersLiveAt(threeWay, 'turn').map((o) => o.id), ['pete']);

  // An extra opponent can win the pot outright.
  const swapped = { ...threeWay, villain: threeWay.others[1].cards, others: [threeWay.others[0], { ...threeWay.others[1], cards: threeWay.villain }] };
  assert.equal(resolvePackShowdown(swapped).winner, 'pete');
  // Identical hands split.
  const tie = { ...threeWay, hero: ['Ac', '2c'].map(card), villain: ['Ad', '2h'].map(card), others: [], board: ['Ks', 'Qs', 'Js', 'Ts', '9s'].map(card) };
  assert.equal(resolvePackShowdown(tie).winner, 'split');

  // Chips: an opponent matches a bet only when still in on the next street.
  const mw1 = hands.find((h) => h.id === 'mw-1');
  assert.deepEqual(packOthersMatching(mw1, 'preflop', 12), { perId: { mike: 10 }, total: 10 });
  assert.deepEqual(packOthersMatching(mw1, 'flop', 20), { perId: {}, total: 0 });
  assert.deepEqual(packOthersMatching(threeWay, 'river', 50), { perId: { pete: 50 }, total: 50 });
  assert.deepEqual(packOthersMatching(threeWay, 'flop', 6, true), { perId: { pete: 6 }, total: 6 });
});

test('tournament bubble hands are push or fold with stacks, ante and the bubble count', () => {
  for (const hand of getPracticePackHands('bubble')) {
    const pre = hand.streets.preflop;
    assert.deepEqual(hand.tournament, { playersLeft: 13, paidPlaces: 12 }, hand.id);
    assert.equal(hand.blinds.ante, 200, hand.id);
    assert.equal(hand.bigBlind, 200, hand.id);
    assert.equal(pre.pushOrFold, true, hand.id);
    assert.match(pre.villainActionText, /13 players are left and 12 win a prize/, hand.id);
    assert.ok(hand.startingStack / hand.bigBlind <= 40 && hand.startingStack % 200 === 0, `${hand.id} stack in whole big blinds`);
    const legal = pre.facingAllIn ? ['fold', 'call'] : ['fold', 'raise'];
    for (const action of pre.goodActions) assert.ok(legal.includes(action), `${hand.id} ${action}`);
    // A push or a call always ends the hand: one of the two stacks is all-in.
    const opening = packOpening(hand);
    const limits = packWagerLimits({ hand, heroStack: opening.heroStack, villainStack: opening.villainStack, posted: opening.hero, opponentBet: opening.opponent, pot: pre.pot, preflop: true });
    if (pre.facingAllIn) {
      assert.ok(limits.call === opening.heroStack || opening.villainStack === 0, `${hand.id} call is for a whole stack`);
    } else {
      const heroAllIn = limits.maximum === opening.hero + opening.heroStack;
      const villainAllIn = limits.maximum === opening.villainPosted + opening.villainStack;
      assert.ok(heroAllIn || villainAllIn, `${hand.id} push puts a stack all-in`);
      assert.equal(pre.raiseSize, limits.maximum, `${hand.id} scripted push size`);
    }
    for (const seat of hand.seats.filter((s) => s !== hand.heroPos && s !== hand.villainPos)) {
      assert.ok(hand.stacks[seat] > 0, `${hand.id} ${seat} stack`);
    }
  }
});

test('nine-max hands use nine full-ring seats', () => {
  for (const hand of getPracticePackHands('nine-max')) {
    assert.deepEqual(hand.seats, ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
  }
});

test('live-rules hands cover all six live cardroom rules and etiquette spots', () => {
  const pack = getPracticePack('live-rules');
  assert.equal(pack.shortLabel, 'Live Rules');
  assert.equal(pack.title, 'Live Casino Rules And Etiquette');
  assert.equal(pack.tableLabel, '6-Seat Live Room Table');
  const hands = getPracticePackHands('live-rules');
  assert.deepEqual(hands.map((h) => h.id), ['lr-1', 'lr-2', 'lr-3', 'lr-4', 'lr-5', 'lr-6']);
  for (const hand of hands) {
    assert.deepEqual(hand.seats, ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB']);
    assert.equal(hand.variant, 'nlh');
  }
  // lr-3 models TDA Rule 47: Hero opened to 8 (+6), Sam jammed 11 (+3 < 6), so raising is closed.
  const lr3 = hands.find((h) => h.id === 'lr-3');
  const open3 = packOpening(lr3);
  const limits3 = packWagerLimits({
    hand: lr3,
    heroStack: open3.heroStack,
    villainStack: open3.villainStack,
    posted: open3.hero,
    opponentBet: open3.opponent,
    pot: lr3.streets.preflop.pot,
    preflop: true,
  });
  assert.equal(limits3.call, 3);
  assert.equal(limits3.canRaise, false);
  // lr-6: Kh Qh makes an Ace-High Flush (and straight) beating Sam's Aces and Eights.
  const lr6 = hands.find((h) => h.id === 'lr-6');
  const sd6 = resolvePackShowdown(lr6);
  assert.equal(sd6.winner, 'hero');
  assert.equal(sd6.results.hero.label, 'Flush, Ace High');
  assert.equal(sd6.results.villain.label, 'Two Pair, Aces And Eights');
});

test('every lesson in the spot map resolves to a hand that ships', () => {
  const entries = Object.entries(LESSON_SPOT_MAP);
  assert.equal(entries.length, 20);
  const liveRuleLessons = ['lesson-2-2-1', 'lesson-2-2-2', 'lesson-2-2-3', 'lesson-2-3-1', 'lesson-2-3-3', 'lesson-2-4-3'];
  assert.deepEqual(
    liveRuleLessons.map((id) => `${LESSON_SPOT_MAP[id]?.packId}:${LESSON_SPOT_MAP[id]?.handId}`),
    ['live-rules:lr-1', 'live-rules:lr-2', 'live-rules:lr-3', 'live-rules:lr-4', 'live-rules:lr-5', 'live-rules:lr-6']
  );
  for (const [lessonId, spot] of entries) {
    assert.ok(getLessonMetaById(lessonId), `${lessonId} is a real lesson`);
    assert.ok(isPracticePackId(spot.packId), `${lessonId} pack`);
    const resolved = resolveLessonFeltSpot(lessonId);
    assert.ok(resolved, `${lessonId} resolves`);
    assert.equal(resolved.packId, spot.packId);
    assert.equal(resolved.hand.id, spot.handId);
    assert.ok(getPracticePackHands(spot.packId).some((h) => h.id === spot.handId), `${lessonId} -> ${spot.handId} exists`);
    assert.equal(getPracticePackHands(spot.packId, spot.handId)[0].id, spot.handId, 'the lesson hand is dealt first');
    assert.equal(getPracticePackHands(spot.packId, spot.handId).length, getPracticePackHands(spot.packId).length);
  }
  assert.equal(resolveLessonFeltSpot('lesson-9-9-9'), null);
  assert.equal(resolveLessonFeltSpot('toString'), null);
  assert.equal(resolveLessonFeltSpot(''), null);
  assert.equal(resolveLessonFeltSpot(undefined), null);
  assert.equal(resolveLessonFeltSpot(' LESSON-2-4-1 ').packId, 'plo');
});

test('pack wording follows the Felt Lab voice', () => {
  const strings = [];
  for (const pack of PRACTICE_PACKS) {
    strings.push(pack.title, pack.shortLabel, pack.summary, pack.tableLabel);
    for (const entry of pack.terms) strings.push(entry.term, entry.meaning);
  }
  for (const hand of ALL_HANDS) {
    strings.push(hand.title);
    for (const cfg of Object.values(hand.streets)) strings.push(cfg.villainActionText, cfg.feedbackGood, cfg.feedbackBad);
  }
  for (const spot of Object.values(LESSON_SPOT_MAP)) strings.push(spot.note);
  for (const text of strings) {
    assert.doesNotMatch(text, /[$–—~]/, `no dollars, dashes or tildes: ${text}`);
    assert.doesNotMatch(text, /\bbots?\b/i, `opponents are never called bots: ${text}`);
    assert.doesNotMatch(text, /\p{Extended_Pictographic}/u, `no emoji: ${text}`);
  }
  // Each pack explains its new words the first time it uses them.
  const firstText = (id) => getPracticePackHands(id)[0].streets.preflop.villainActionText;
  assert.match(firstText('nine-max'), /full ring/);
  assert.match(firstText('multiway'), /To limp means/);
  assert.match(getPracticePackHands('multiway').find((h) => h.blinds.straddle).streets.preflop.villainActionText, /A straddle is/);
  assert.match(firstText('plo'), /exactly two of your cards and exactly three shared cards/);
  assert.match(firstText('bubble'), /called the bubble/);
  assert.match(firstText('bubble'), /an ante, a forced bet/);
  assert.match(firstText('live-rules'), /one chip rule/);
});

test('the table, page and dispatcher are wired for packs and deep links', () => {
  const table = read('src/components/training/academy/labs/FeltLabPracticeTable.jsx');
  assert.match(table, /from '\.\/feltLabPracticePacks'/);
  assert.match(table, /SandboxPokerTable/);
  assert.match(table, /resolvePackShowdown\(hand, dealtBoard\)/);
  assert.match(table, /mode: isPackMode \? `pack_\$\{packId\}`/);
  assert.match(table, /Guided Hands/);
  assert.match(table, /resolveAcademyDeckStyle\(prefs\)/);
  assert.doesNotMatch(table, /speechSynthesis|parsePastedHandForFeltLab/);
  const dispatcher = read('src/components/training/academy/labs/LabDispatcher.jsx');
  assert.match(dispatcher, /initialPack=\{packId\}/);
  assert.match(dispatcher, /initialSpot=\{spotId\}/);
  const page = read('pages/hub/training/academy/felt-lab.js');
  assert.match(page, /router\.query\.pack/);
  assert.match(page, /router\.query\.spot/);
  assert.match(page, /packId=\{packId\} spotId=\{spotId\}/);
  // Pack runs save under the existing felt-lab id, so the API allowlist is unchanged.
  assert.match(read('pages/api/training/academy/lab-run.js'), /'felt-lab',/);
});

test('the lesson link list matches the lessons that have a table spot', async () => {
  const packs = await import('../src/components/training/academy/labs/feltLabPracticePacks.js');
  const lessons = await import('../src/components/training/academy/labs/feltLabSpotLessons.js');
  assert.deepEqual([...lessons.FELT_LAB_SPOT_LESSON_IDS].sort(), Object.keys(packs.LESSON_SPOT_MAP).sort());
  for (const id of lessons.FELT_LAB_SPOT_LESSON_IDS) assert.ok(packs.resolveLessonFeltSpot(id), id);
  const { readFileSync } = await import('node:fs');
  const canvas = (readFileSync(new URL('../src/components/training/academy/LessonCanvas.jsx', import.meta.url), 'utf8') + '\n' + readFileSync(new URL('../src/components/training/academy/LessonReaderTools.jsx', import.meta.url), 'utf8'));
  assert.match(canvas, /lessonHasFeltSpot\(lessonId\)/);
  assert.match(canvas, /query: \{ spot: lessonId \}/);
});
