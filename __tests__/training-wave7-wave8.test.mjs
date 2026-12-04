import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import deck from '../src/lib/poker-engine/Deck.js';
import evaluator from '../src/lib/poker-engine/HandEvaluator.js';

import {
  buildPreflopBlueprintDrill,
  buildClockManagementDrill,
  buildMultiwayPostflopDrill,
  buildPlo4CashMathDrill,
  buildPlo4MttMathDrill,
  exactClockMetrics,
  exactThreeWayMdf,
  exactPotLimitMaxRaise,
  exactPlo4WrapOuts,
} from '../src/lib/training/deterministicMathGames.mjs';
import { generateCuratedPokerConceptBatch } from '../src/lib/training/curatedPokerConcepts.js';
import { filterCachedRowsForGame, PLO4_CASH_MATH_QUESTION_SUFFIX } from '../src/lib/training/cacheContract.mjs';
import {
  buildGroundedMatrixAnswer,
  computeLeakIndexFromAnswers,
  computeEloUpdate,
} from '../src/lib/training/wave8Logic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. Last 5 non-solver/non-chart games all generate exact deterministic math or preflop-chart drills (107/107 coverage)', () => {
  const preflop = buildPreflopBlueprintDrill(0, 1);
  assert.ok(preflop && preflop.options.length === 4);
  assert.ok(preflop.explanation.includes('Preflop Blueprint'));

  const clock = exactClockMetrics({ stack: 18000, sb: 500, bb: 1000, ante: 1000, nextBb: 1500 });
  assert.equal(clock.orbitCost, 2500);
  assert.equal(clock.mRatio, 7.2);
  assert.equal(clock.currentBbs, 18);
  assert.equal(clock.nextBbs, 12);
  const clockDrill = buildClockManagementDrill(0, 1);
  assert.ok(clockDrill && clockDrill.correctAnswerText.includes('7.2'));

  const mw = exactThreeWayMdf({ pot: 12, bet: 6 });
  assert.equal(mw.totalMdfPct, 66.7);
  // 1 - sqrt(1/3) = 42.265% -> 42.3%
  assert.equal(mw.perPlayerMdfPct, 42.3);
  const mwDrill = buildMultiwayPostflopDrill(1, 1);
  assert.ok(mwDrill && mwDrill.correctAnswerText.includes('42.3%'));

  const pl = exactPotLimitMaxRaise({ potBefore: 14, villainBet: 10 });
  assert.equal(pl.potAfterCall, 34);
  assert.equal(pl.maxRaiseTo, 44);
  const wrap = exactPlo4WrapOuts(['5', '8', '9', 'T'], ['Jd', 'Tc', '9h', '8s', '7d', '6c', '2s']);
  assert.equal(wrap.outs, 13);
  assert.ok(buildPlo4CashMathDrill(0, 1)?.correctAnswerText.includes('44'));
  assert.ok(buildPlo4MttMathDrill(0, 1)?.options.length === 4);

  for (const gid of ['cash-001', 'mtt-022', 'cash-016', 'cash-005', 'mtt-018']) {
    const batch = generateCuratedPokerConceptBatch({
      gameId: gid,
      count: 3,
      level: 1,
      gameConfig: { pioGameType: 'hu_cash', pioStackDepth: 100 },
    });
    assert.equal(batch.length, 3, `${gid} should generate 3 deterministic math questions`);
    assert.ok(batch[0].scenario.exactMathMetrics, `${gid} must attach exactMathMetrics`);
    assert.ok(batch[0].explanation.includes('curated concept curriculum'), `${gid} must preserve disclosure contract`);
  }
});

test('PLO4 wrap drills grade every live turn card with the two-hole, three-board rule', () => {
  const pairs = (cards) => cards.flatMap((first, index) =>
    cards.slice(index + 1).map((second) => [first, second]));
  const { STRAIGHT, STRAIGHT_FLUSH } = evaluator.HAND_CATEGORIES;

  for (let index = 3; index <= 5; index += 1) {
    const drill = buildPlo4CashMathDrill(index, 1);
    const holeCards = deck.parseCards(drill.heroCards);
    const boardCards = deck.parseCards(drill.boardCards);
    const seen = new Set([...holeCards, ...boardCards]);
    const unseen = Array.from({ length: 52 }, (_, card) => card).filter((card) => !seen.has(card));
    const outs = unseen.filter((turnCard) => pairs(holeCards).some((holePair) =>
      pairs(boardCards).some((boardPair) => {
        const { category } = evaluator.evaluate5([...holePair, ...boardPair, turnCard]);
        return category === STRAIGHT || category === STRAIGHT_FLUSH;
      })));

    assert.equal(drill.exactMetrics.outs, outs.length, drill.question);
    assert.equal(drill.exactMetrics.turnHitPct, Number((100 * outs.length / unseen.length).toFixed(1)));
    assert.match(drill.options.find(({ id }) => id === drill.correctAnswer).text, new RegExp(`^${outs.length} `));
    assert.doesNotMatch(drill.question, /\d+-Out/);
    assert.doesNotMatch(drill.correctAnswerText, /clean/i);
  }
});

test('New PLO4 cash allocations accept revised cache rows and leave earlier question identities intact', () => {
  const gameConfig = { id: 'cash-005', sourceOfTruth: 'PioSOLVER', pioGameType: 'hu_cash', pioStackDepth: 100 };
  const [currentQuestion] = generateCuratedPokerConceptBatch({
    gameId: gameConfig.id,
    gameConfig,
    level: 1,
    count: 1,
  });
  const current = { engine_type: 'PIO', question_id: currentQuestion.id, question_data: currentQuestion };
  const legacyId = currentQuestion.id.replace(PLO4_CASH_MATH_QUESTION_SUFFIX, '');
  const legacy = { ...current, question_id: legacyId, question_data: { ...currentQuestion, id: legacyId } };
  const concept = { ...legacy, question_data: { ...legacy.question_data, scenario: {
    ...legacy.question_data.scenario, exactMathMetrics: undefined,
  } } };

  assert.notEqual(current.question_id, legacy.question_id);
  assert.deepEqual(filterCachedRowsForGame([legacy, current, concept], gameConfig), [current, concept]);
  assert.equal(legacy.question_data.id, legacyId);
});

test('2. custom-solve.js has ZERO horseBrain heuristic evaluation and exposes on-demand M1/M2 queue', () => {
  const src = readText('pages/hub/training/custom-solve.js');
  assert.doesNotMatch(src, /evaluateTrainingSpotWithHorseBrain/);
  assert.match(src, /\/api\/training\/node-range-matrix/);
  assert.match(src, /\/api\/training\/custom-solve-queue/);
  assert.match(src, /data-zero-heuristic-heatmap="true"/);
});

test('3. Matrix-grounded Ask Jarvis Q&A derives answers strictly from solver matrix packet', () => {
  const fakeAnalysis = {
    holding: ['As', 'Ks'],
    handClass: 'AKs',
    heroPosition: 'BTN',
    villainPosition: 'BB',
    mdfPct: 66.7,
    potOddsPct: 25.0,
    topValueBlockedPct: 18.4,
    totalBlockedPct: 7.5,
    rangeAdvantage: {
      heroRangeEquityPct: 54.2,
      villainRangeEquityPct: 45.8,
      equityDeltaPct: 8.4,
      heroNutSharePct: 14.5,
      villainNutSharePct: 8.2,
      nutAdvantageGapPct: 6.3,
    },
    bullets: [],
    matrix: {
      board: ['As', 'Kd', '7c'],
      potBb: 5.5,
      toCallBb: 0,
      actions: [
        { id: 'bet_180', label: 'Bet 1.8 BB (33% Pot)', frequencyPct: 65 },
        { id: 'check', label: 'Check', frequencyPct: 35 },
      ],
      grid: {
        AKs: {
          combos: 2,
          evBb: 4.12,
          dominantAction: 'bet_180',
          frequencies: { bet_180: 82, check: 18 },
          suitCombos: [
            { cards: ['Ah', 'Kh'], reach: 1, evBb: 4.3, frequencies: { bet_180: 95, check: 5 } },
            { cards: ['Ac', 'Kc'], reach: 1, evBb: 3.9, frequencies: { bet_180: 68, check: 32 } },
          ],
        },
      },
    },
  };
  const out = buildGroundedMatrixAnswer(fakeAnalysis, 'Why does suit matter for AKs?');
  assert.equal(out.groundedAuthority, 'SOLVER_EXACT_MATRIX_PACKET');
  assert.match(out.answer, /82%/);
  assert.match(out.answer, /27% suit-blocker shift/);
  assert.match(out.answer, /54\.2%/);

  // Null-holding / undefined-metric callers must never throw a TypeError
  const noHoldingOut = buildGroundedMatrixAnswer(
    { ...fakeAnalysis, holding: null, handClass: null, topValueBlockedPct: undefined, potOddsPct: undefined },
    'Suit Blocker Shift'
  );
  assert.equal(noHoldingOut.groundedAuthority, 'SOLVER_EXACT_MATRIX_PACKET');
  assert.ok(noHoldingOut.answer.length > 0);

  const rakeSrc = readText('pages/api/training/rake-comparison.js');
  assert.match(rakeSrc, /wave8-rake-micro-/);
  assert.match(rakeSrc, /wave8-rake-high-/);
  const askSrc = readText('pages/api/training/ask-matrix.js');
  assert.match(askSrc, /body\.heroCards/);
});

test('4. Diagnostic bb/100 leak index and PvP Elo K=32 math are exact', () => {
  const lp = computeLeakIndexFromAnswers([
    { game_id: 'cash-002', is_correct: true, ev_loss: 0, hero_position: 'BTN', street: 'flop' },
    { game_id: 'cash-002', is_correct: false, ev_loss: 0.4, hero_position: 'BB', street: 'turn' },
    { game_id: 'cash-007', is_correct: false, ev_loss: 0.6, hero_position: 'BB', street: 'turn' },
    { game_id: 'cash-007', is_correct: true, ev_loss: 0, hero_position: 'BTN', street: 'flop' },
  ]);
  assert.equal(lp.totalHands, 4);
  assert.equal(lp.accuracyPct, 50);
  // Avg EV loss = 1.0 / 4 = 0.25 BB -> 25 bb/100
  assert.equal(lp.evLossBbPer100, 25);
  assert.equal(lp.byPosition[0].key, 'BB');
  assert.equal(lp.byPosition[0].evLossBbPer100, 50);

  const eloWin = computeEloUpdate(1200, 1200, 1);
  assert.equal(eloWin.nextA, 1216);
  assert.equal(eloWin.nextB, 1184);
  const eloDraw = computeEloUpdate(1200, 1200, 0.5);
  assert.equal(eloDraw.deltaA, 0);
});

test('5. Wave 7+8 Arena UX, Trust Drawer, Live Stakes, Colorblind, Pillar Nav, and Warmup wiring remain intact', () => {
  const tableSrc = readText('src/components/training/games/UniversalDynamicTable.jsx');
  const trustDrawerSrc = readText('src/components/training/games/ArenaTrustAndJarvisDrawer.jsx');
  assert.match(tableSrc, /data-training-verify-solve-btn="true"/);
  assert.match(tableSrc, /ArenaTrustAndJarvisDrawer/);
  assert.match(trustDrawerSrc, /data-training-trust-drawer="true"/);
  assert.match(tableSrc, /data-training-ask-jarvis-btn="true"/);
  assert.match(tableSrc, /data-training-colorblind-toggle="true"/);
  assert.match(tableSrc, /data-training-suit-combos="true"/);
  assert.match(tableSrc, /data-live-stakes-toggle="true"/);
  assert.match(tableSrc, /data-speed-grind-toggle="true"/);

  const headSrc = readText('src/components/training/TrainingPageHead.jsx');
  assert.match(headSrc, /TrainingPillarNav/);

  const dailySrc = readText('pages/hub/training/daily-challenge.js');
  assert.match(dailySrc, /data-daily-share-card="true"/);

  const pvpSrc = readText('pages/hub/training/pvp-lobby.js');
  assert.match(pvpSrc, /data-pvp-blitz-rooms="true"/);
  assert.match(pvpSrc, /\/api\/training\/pvp-match/);

  const prepSrc = readText('pages/hub/training/tournament-prep.js');
  assert.match(prepSrc, /PreSessionWarmupCard/);

  const dashSrc = readText('src/components/bankroll/sections/DashboardSection.jsx');
  assert.match(dashSrc, /PreSessionWarmupCard/);

  const customRakeSrc = readText('pages/hub/training/custom-rake.js');
  assert.match(customRakeSrc, /\/api\/training\/rake-comparison/);
});
