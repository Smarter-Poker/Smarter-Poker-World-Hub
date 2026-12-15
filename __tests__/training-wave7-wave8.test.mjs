import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import deck from '../src/lib/poker-engine/Deck.js';
import evaluator from '../src/lib/poker-engine/HandEvaluator.js';

import {
  DISTINCT_MATH_CURRICULUM_SIZE,
  buildComboCountingDrill,
  buildPreflopBlueprintDrill,
  buildLateRegIcmDrill,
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
import { distinctMathCurriculumSuffix, filterCachedRowsForGame } from '../src/lib/training/cacheContract.mjs';
import {
  buildGroundedMatrixAnswer,
  computeLeakIndexFromAnswers,
  computeEloUpdate,
  evaluateActiveTableRtaGate,
  validateFollowUpHandContext,
  validateJarvisExplanationText,
} from '../src/lib/training/wave8Logic.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readText = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. Five legacy math generators retain exact drills with explicit tournament Omaha rules', () => {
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
      gameConfig: { pioGameType: 'hu_cash', pioStackDepth: 100,
        ...(gid === 'mtt-018' ? { variant: 'plo4', bettingStructure: 'pot_limit' } : {}),
      },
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

  const distinctOutCounts = new Set();
  for (let index = 0; index < DISTINCT_MATH_CURRICULUM_SIZE; index += 1) {
    const drill = buildPlo4CashMathDrill(index, 1);
    assert.equal(new Set(drill.options.map(({ text }) => text)).size, 4);
    if (!Object.hasOwn(drill.exactMetrics, 'outs')) {
      const [, pot, bet] = drill.question.match(/Into a ([\d.]+) BB pot.+Villain bets ([\d.]+) BB/);
      const toCall = Number(bet);
      const potAfterCall = Number(pot) + 2 * toCall;
      assert.equal(drill.exactMetrics.maxRaiseTo, potAfterCall + toCall);
      assert.ok(drill.exactMetrics.maxRaiseTo <= 100, 'sizing must fit the standard 100 BB stack');
      for (const { text } of drill.options) {
        const [, amount] = text.match(/^Raise to ([\d.]+) BB$/);
        assert.ok(Number(amount) >= 2 * toCall && Number(amount) <= 100, `Invalid cash raise in slot ${index}: ${text}`);
      }
      continue;
    }
    const holeCards = deck.parseCards(drill.heroCards);
    const boardCards = deck.parseCards(drill.boardCards);
    const seen = new Set([...holeCards, ...boardCards]);
    assert.equal(seen.size, 7);
    assert.ok(!pairs(holeCards).some((holePair) =>
      [STRAIGHT, STRAIGHT_FLUSH].includes(evaluator.evaluate5([...holePair, ...boardCards]).category)),
    'the player must be drawing to a straight');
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
    distinctOutCounts.add(outs.length);
  }
  assert.deepEqual([...distinctOutCounts].sort((a, b) => a - b), [12, 13, 16, 17, 20]);
});

test('Clock and registration questions keep numerically exact keys across their expanded inputs', () => {
  for (let index = 0; index < DISTINCT_MATH_CURRICULUM_SIZE; index += 1) {
    const clock = buildClockManagementDrill(index);
    const [, stack, small, big, ante, next] = clock.question.match(
      /hold ([\d,]+) chips at (\d+)\/(\d+) with a (\d+) big-blind ante.+blinds rise to \d+\/(\d+)/,
    );
    const chips = Number(stack.replaceAll(',', ''));
    const orbitCost = Number(small) + Number(big) + Number(ante);
    assert.equal(clock.exactMetrics.mRatio, Number((chips / orbitCost).toFixed(2)));
    assert.equal(clock.exactMetrics.nextBbs, Number((chips / Number(next)).toFixed(1)));

    const registration = buildLateRegIcmDrill(index);
    const [, player, opponents, opponent, payoutText] = registration.question.match(
      /with ([\d,]+) chips\. Each of the (\d+) remaining opponents has ([\d,]+) chips\. Payouts: \$([\d /$]+)\./,
    );
    const playerStack = Number(player.replaceAll(',', ''));
    const opponentStack = Number(opponent.replaceAll(',', ''));
    const fieldSize = Number(opponents);
    const payouts = payoutText.split(' / $').map(Number);
    const independentEquity = payouts.reduce((equity, payout, finishIndex) => {
      const remaining = fieldSize - finishIndex;
      const ahead = Array.from({ length: finishIndex }, (_, offset) => fieldSize - offset);
      const opponentsFinishFirst = ahead.reduce((probability, count) =>
        probability * (count * opponentStack) / (playerStack + count * opponentStack), 1);
      return equity + payout * opponentsFinishFirst * playerStack / (playerStack + remaining * opponentStack);
    }, 0);
    assert.equal(registration.exactMetrics.heroEquity, Number(independentEquity.toFixed(4)));
    for (const drill of [clock, registration]) {
      assert.equal(new Set(drill.options.map(({ text }) => text)).size, 4);
      assert.equal(drill.options.find(({ id }) => id === drill.correctAnswer).text, drill.correctAnswerText);
    }
  }
});

test('Combo counting and multi-way math keep distinct inputs and independently verified answer keys', () => {
  const rankOrder = '23456789TJQKA';
  const deckCards = Array.from({ length: 52 }, (_, card) => deck.cardToString(card));
  const comboInputs = new Set();
  const multiwayInputs = new Set();
  for (let index = 0; index < DISTINCT_MATH_CURRICULUM_SIZE; index += 1) {
    const combo = buildComboCountingDrill(index);
    const deadCards = new Set([...combo.heroCards, ...combo.boardCards]);
    assert.equal(deadCards.size, 2 + combo.boardCards.length);
    const liveDeck = deckCards.filter((card) => !deadCards.has(card));
    const [, rangeText] = combo.question.match(/combinations of \{([^}]+)\}/);
    const range = new Set(rangeText.split(', '));
    comboInputs.add([...deadCards].sort().join('') + '|' + [...range].sort().join(','));
    let exactCount = 0;
    for (let first = 0; first < liveDeck.length; first += 1) {
      for (let second = first + 1; second < liveDeck.length; second += 1) {
        const [cardA, cardB] = [liveDeck[first], liveDeck[second]].sort(
          (a, b) => rankOrder.indexOf(b[0]) - rankOrder.indexOf(a[0]),
        );
        const kind = cardA[0] + cardB[0] + (cardA[0] === cardB[0] ? '' : cardA[1] === cardB[1] ? 's' : 'o');
        if (range.has(kind)) exactCount += 1;
      }
    }
    assert.equal(combo.exactMetrics.total, exactCount, combo.question);
    assert.equal(combo.correctAnswerText, `${exactCount} Combos`);

    const multiway = buildMultiwayPostflopDrill(index);
    const { pot, toCall: bet } = multiway;
    assert.match(multiway.question, new RegExp(`bets ${bet} BB into a ${pot} BB pot`));
    multiwayInputs.add(`${pot}|${bet}`);
    const bothFold = (1 - parseFloat(multiway.correctAnswerText) / 100) ** 2;
    const bluffEv = bothFold * pot - (1 - bothFold) * bet;
    assert.ok(Math.abs(bluffEv) <= (pot + bet) * 0.001, multiway.question);
    for (const drill of [combo, multiway]) {
      assert.equal(new Set(drill.options.map(({ text }) => parseFloat(text))).size, 4);
      assert.equal(drill.options.find(({ id }) => id === drill.correctAnswer).text, drill.correctAnswerText);
    }
  }
  assert.equal(comboInputs.size, DISTINCT_MATH_CURRICULUM_SIZE);
  assert.equal(multiwayInputs.size, DISTINCT_MATH_CURRICULUM_SIZE);
});

test('Revised exact math slots are finite, distinct, and exclude legacy cache rows by game and variant', () => {
  for (const [gameId, variant] of [['cash-005', 'plo4'], ['mtt-022', 'nlh'], ['mtt-023', 'nlh'], ['adv-013', 'nlh'], ['cash-016', 'nlh']]) {
    const gameConfig = { id: gameId, sourceOfTruth: 'PioSOLVER', pioGameType: 'hu_cash', pioStackDepth: 100 };
    const generate = (extra = {}) => generateCuratedPokerConceptBatch({
      gameId, gameConfig, level: 12, count: 100, ...extra,
    });
    const currentQuestions = generate();
    assert.equal(currentQuestions.length, 60, gameId);
    const ids = currentQuestions.map(({ id }) => id);
    assert.equal(new Set(ids).size, 60, gameId);
    assert.equal(new Set(currentQuestions.map(({ question }) => question)).size, 60, gameId);
    assert.deepEqual(generate({ seenIds: ids.slice(0, 30) }).map(({ id }) => id), ids.slice(30));
    assert.deepEqual(generate({ seenIds: ids }), []);
    assert.deepEqual(generate({ gameConfig: { ...gameConfig, variant } }).map(({ id }) => id), ids);
    const [currentQuestion] = currentQuestions;
    const current = { engine_type: 'PIO', question_id: currentQuestion.id, question_data: currentQuestion };
    const legacyId = currentQuestion.id.replace(distinctMathCurriculumSuffix(gameId, variant), '');
    const legacy = { ...current, question_id: legacyId, question_data: { ...currentQuestion, id: legacyId } };
    const concept = { ...legacy, question_data: { ...legacy.question_data, scenario: {
      ...legacy.question_data.scenario, exactMathMetrics: undefined,
    } } };

    assert.notEqual(current.question_id, legacy.question_id);
    assert.deepEqual(filterCachedRowsForGame([legacy, current, concept], gameConfig), gameId === 'adv-013' ? [current] : [current, concept]);
    assert.equal(legacy.question_data.id, legacyId);
  }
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
    { game_id: 'cash-002', is_correct: true, ev_loss: 0, ev_loss_measured: true, solver_verified: true, hero_position: 'BTN', street: 'flop' },
    { game_id: 'cash-002', is_correct: false, ev_loss: 0.4, ev_loss_measured: true, solver_verified: true, hero_position: 'BB', street: 'turn' },
    { game_id: 'cash-007', is_correct: false, ev_loss: 0.6, ev_loss_measured: true, solver_verified: true, hero_position: 'BB', street: 'turn' },
    { game_id: 'cash-007', is_correct: true, ev_loss: 0, ev_loss_measured: true, solver_verified: true, hero_position: 'BTN', street: 'flop' },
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
  assert.doesNotMatch(tableSrc, /data-training-ask-jarvis-btn=\"true\"/,
    'reviewed result feedback must not introduce generated strategic advice');
  assert.match(tableSrc, /showJarvis=\{false\}/);
  assert.match(tableSrc, /showResultDetails && nodeInsights\?\.matrix/,
    'source-backed solve evidence remains available on request');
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

test('6. Jarvis T08.01-T08.11 regression library: uncertainty, immutable context, level parity, and no profit guarantees', () => {
  const prohibitedSamples = [
    'This c-bet is a guaranteed profit play in every cash game.',
    'Following this line is risk-free profit over time.',
    'This solver move is 100% profitable and cannot lose.',
    'Betting 33% here always wins in real games.',
  ];
  for (const sample of prohibitedSamples) {
    const verdict = validateJarvisExplanationText(sample);
    assert.equal(verdict.valid, false, `Expected refusal for prohibited claim: ${sample}`);
    assert.ok(verdict.violations.length >= 1);
  }
  assert.equal(validateJarvisExplanationText('Bet 33% at 65% frequency (+2.1 BB EV in this equilibrium node).').valid, true);

  // Immutable follow-up hand context lock (T08.09 / T08.10)
  const originalCtx = { artifactId: 'art-1', board: ['As', 'Kd', '7c'], holding: ['Ah', 'Kh'], heroPosition: 'BTN' };
  assert.equal(validateFollowUpHandContext(originalCtx, originalCtx).valid, true);
  assert.deepEqual(
    validateFollowUpHandContext(originalCtx, { ...originalCtx, holding: ['Qs', 'Js'] }),
    { valid: false, mismatches: ['holding'] },
  );
  assert.deepEqual(
    validateFollowUpHandContext(originalCtx, { ...originalCtx, board: ['As', 'Kd', '2c'], heroPosition: 'CO' }),
    { valid: false, mismatches: ['heroPosition', 'board'] },
  );

  // Incomplete-info disclosure, unmodeled holding refusal, and beginner/intermediate/advanced parity (T08.04 / T08.05 / T08.07)
  const sampleAnalysis = {
    holding: ['Ah', 'Kh'],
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
          evBb: 4.1,
          dominantAction: 'bet_180',
          frequencies: { bet_180: 65, check: 35 },
          suitCombos: [
            { cards: ['Ah', 'Kh'], frequencies: { bet_180: 70, check: 30 }, evBb: 4.2 },
            { cards: ['Ac', 'Kc'], frequencies: { bet_180: 60, check: 40 }, evBb: 4.0 },
          ],
        },
      },
    },
  };

  // Unmodeled holding must disclose incomplete coverage instead of inventing frequencies
  const unmodeled = buildGroundedMatrixAnswer(sampleAnalysis, 'What should 72o do here?', '72o');
  assert.equal(unmodeled.uncertaintyDisclosed, true);
  assert.match(unmodeled.answer, /Incomplete node coverage: 72o has no reached weight/);

  // Live reads / ICM / future runouts must trigger explicit model-boundary caveat
  const boundary = buildGroundedMatrixAnswer(sampleAnalysis, 'How should I adjust for live opponent tells and ICM bubble pressure?');
  assert.equal(boundary.uncertaintyDisclosed, true);
  assert.match(boundary.answer, /Model boundary:.*variance/);

  // Beginner, intermediate, and advanced levels preserve exact solver frequencies and pass claim check
  for (const level of ['beginner', 'intermediate', 'advanced']) {
    const out = buildGroundedMatrixAnswer(sampleAnalysis, 'Why bet AKs?', 'AKs', { educationalLevel: level });
    assert.equal(out.educationalLevel, level);
    assert.match(out.answer, /Bet 1\.8 BB \(33% Pot\): 65%/);
    assert.equal(validateJarvisExplanationText(out.answer).valid, true);
    assert.deepEqual(out.immutableContext.board, ['As', 'Kd', '7c']);
  }

  // ask-matrix route enforces context lock with 409 JARVIS_CONTEXT_MISMATCH and active-table RTA lock (423)
  const askMatrixSrc = readText('pages/api/training/ask-matrix.js');
  assert.match(askMatrixSrc, /validateFollowUpHandContext/);
  assert.match(askMatrixSrc, /JARVIS_CONTEXT_MISMATCH/);
  assert.match(askMatrixSrc, /evaluateActiveTableRtaGate/);
  assert.match(askMatrixSrc, /RTA_ACTIVE_TABLE_BLOCKED/);

  // Active-table RTA guardrail blocks only live seated players (ignores left / sitting-out / eliminated seats)
  assert.equal(evaluateActiveTableRtaGate([]).blocked, false);
  assert.equal(evaluateActiveTableRtaGate([{ id: 's1', table_id: 't1', left_at: '2026-12-15T00:00:00Z', is_sitting_out: false, status: 'left' }]).blocked, false);
  assert.equal(evaluateActiveTableRtaGate([{ id: 's2', table_id: 't1', left_at: null, is_sitting_out: true, status: 'active' }]).blocked, false);
  const blocked = evaluateActiveTableRtaGate([{ id: 's3', table_id: 't9', left_at: null, is_sitting_out: false, status: 'active' }]);
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.reason, 'ACTIVE_LIVE_TABLE_SEAT');
  assert.equal(blocked.activeTableCount, 1);
});
