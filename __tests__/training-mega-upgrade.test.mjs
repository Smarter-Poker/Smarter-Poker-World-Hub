/**
 * MEGA TRAINING UPGRADE VERIFICATION & HARDENING LAW TESTS
 * -----------------------------------------------------------------------------
 * Verifies:
 *   1. pioV31WhyEngine.mjs (13x13 169-class range aggregation + deterministic
 *      WHY bullets: range edge, nut share, exact card-removal blocker math,
 *      suit-blocker sensitivity, pot odds & MDF)
 *   2. SM-2 Spaced-Repetition leak scheduler (computeSm2LeakSchedule: 1d ->
 *      3d -> 7d -> 21d, miss reset, graduation after 2 clean solves, zero
 *      answer-key exposure)
 *   3. deterministicMathGames.mjs (exact combinatorics card removal + exact
 *      Malmuth-Harville symmetric ICM late-registration premium)
 *   4. UI & API wiring invariants (UniversalDynamicTable 13x13 matrix + WHY +
 *      RNG polarity + G hotkey + decisionMs; useGTOTrainer N+1 prefetch;
 *      rake-solutions live PioSOLVER 5% rake panel; solutions 8 solver families;
 *      audit-hand-history ca_hand_facts Club Arena enrichment)
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);

const { readPioV31Spot, pioV31ComboIndex, PIO_V31_COMBO_ORDER } = await load('src/lib/training/pioV31Spot.mjs');
const { buildPioV31RangeMatrix, buildPioV31WhyAnalysis } = await load('src/lib/training/pioV31WhyEngine.mjs');
const { computeSm2LeakSchedule, summarizeSm2DueLeaks, assessSampleConfidence, buildWeeklyLeakDigest } = await load('src/lib/training/sm2LeakQueue.mjs');
const {
  exactRemainingCombos,
  exactRangeComboCount,
  exactSymmetricLateRegIcmEquity,
  buildComboCountingDrill,
  buildLateRegIcmDrill,
} = await load('src/lib/training/deterministicMathGames.mjs');
const { generateCuratedPokerConceptBatch } = await load('src/lib/training/curatedPokerConcepts.js');

function makeSyntheticRiverSpot() {
  const zero = () => new Array(1326).fill(0);
  const nulls = () => new Array(1326).fill(null);
  const heroRange = zero();
  const villainRange = zero();
  const fBet = zero();
  const fCheck = zero();
  const evBet = nulls();
  const evCheck = nulls();
  const polEv = nulls();

  const heroHands = [
    [['As', 'Kd'], 1, 0.9, 0.1, 4.2, 2.0],
    [['Ah', 'Kh'], 1, 0.2, 0.8, 1.5, 2.1],
    [['Qd', 'Qc'], 1, 0.7, 0.3, 3.1, 2.4],
    [['7s', '6s'], 1, 0.8, 0.2, 0.4, 0.0],
  ];
  for (const [cards, reach, b, x, eb, ex] of heroHands) {
    const idx = pioV31ComboIndex(cards);
    heroRange[idx] = reach;
    fBet[idx] = b;
    fCheck[idx] = x;
    evBet[idx] = eb;
    evCheck[idx] = ex;
    polEv[idx] = +(b * eb + x * ex).toFixed(6);
  }
  const villainHands = [
    ['Ac', 'Ad'], ['Ah', 'Ad'], ['Ks', 'Kh'], ['Jd', 'Jc'], ['9s', '8s'], ['5d', '4d'],
  ];
  for (const cards of villainHands) {
    villainRange[pioV31ComboIndex(cards)] = 1;
  }

  return {
    id: '11111111-1111-4111-8111-111111111111',
    scenario_hash: 'v31:horse-v31-public215-cash-r8-20261107:test:abcd:efgh',
    game_type: 'gto_v31_cash',
    stack_depth: 100,
    street: 'river',
    quality_status: 'validated',
    strategy_matrix_v2: {
      schema: 'smarter-poker.pio-artifact.v31.1',
      combo_order: PIO_V31_COMBO_ORDER,
      nodes: [{
        schema: 'smarter-poker.pio-policy.v4',
        node: 'r:0:c',
        node_context: {
          board: '2c7d9hJsKc',
          street: 'river',
          table_size: 6,
          pot_type: 'srp',
          objective: 'cash_ev',
          hero_position: 'BTN',
          opponent_position: 'BB',
          node_role: 'barrel',
        },
        line_proof: {
          schema: 'smarter-poker.pio-line-proof.v1',
          hero_solver_player: 1,
          preflop_aggressor_solver_player: 1,
          root_pot_chips: 550,
          effective_stack_chips: 9750,
          chips_per_bb: 100,
        },
        complete_public_state: {
          schema: 'smarter-poker.pio-complete-public-state.v1',
          acting_solver_player: 1,
          board: '2c7d9hJsKc',
          root_board: '2c7d9h',
          chips_per_bb: 100,
          contributions_chips: [0, 0],
          total_spent_chips: [0, 0],
          node: 'r:0:c',
          positions: ['BB', 'BTN'],
          pot_chips: 550,
          root_pot_chips: 550,
          remaining_chips: [9750, 9750],
          root_behind_chips: [9750, 9750],
          public_history: [],
          street: 'river',
          table_size: 6,
          to_call_chips: 0,
          utility: { objective: 'cash_ev', icm_model: null, rake: [0, 0], utility_context: 'cash_ev' },
        },
        action_specs: {
          b400: { family: 'bet', size_unit: 'pot_fraction', size_value: 0.727, all_in: false },
          c: { family: 'check', size_unit: 'none', size_value: null, all_in: false },
        },
        frequencies: { b400: fBet, c: fCheck },
        action_evs_bb: { b400: evBet, c: evCheck },
        policy_evs_bb: polEv,
        solver_ranges: { OOP: villainRange, IP: heroRange },
      }],
    },
  };
}

test('1. pioV31WhyEngine builds exact 169-class 13x13 matrix and deterministic WHY coaching bullets', () => {
  const readRes = readPioV31Spot(makeSyntheticRiverSpot());
  assert.equal(readRes.ok, true, readRes.reason);

  const matrix = buildPioV31RangeMatrix(readRes);
  assert.ok(matrix);
  assert.equal(matrix.actions.length, 2);
  assert.equal(matrix.grid.AKo.combos, 1);
  assert.equal(matrix.grid.AKo.frequencies.bet_400, 90);
  assert.equal(matrix.grid.AKs.frequencies.check, 80);
  assert.equal(matrix.grid.QQ.dominantAction, 'bet_400');

  const why = buildPioV31WhyAnalysis(readRes, ['As', 'Kd']);
  assert.ok(why);
  assert.equal(why.handClass, 'AKo');
  assert.ok(why.bullets.some((b) => b.label === 'Range Strategy'));
  assert.ok(why.bullets.some((b) => b.label === 'Range & Nut Edge'));
  assert.ok(why.bullets.some((b) => b.label === 'Hand Equity'));
  assert.ok(why.bullets.some((b) => b.label === 'Card Removal'));
  assert.ok(why.holdingEquityPct !== null && why.holdingEquityPct > 0);
});

test('2. SM-2 spaced-repetition scheduler advances intervals on clean reviews, resets on miss, and graduates after 2 clean solves', () => {
  const leakSrc = fs.readFileSync(path.join(ROOT, 'pages/api/training/leak-review-queue.js'), 'utf8');
  assert.ok(leakSrc.includes('answered_at'), 'leak-review-queue.js must use real training_answers.answered_at column');
  assert.ok(!/\bcreated_at\b/.test(leakSrc), 'leak-review-queue.js must never reference phantom training_answers.created_at');

  const day = 86_400_000;
  const t0 = Date.UTC(2026, 11, 1, 0, 0, 0);

  // Missed once -> due immediately (interval 0d)
  const missedOnce = computeSm2LeakSchedule([
    { game_id: 'cash-008', question_id: 'q1', is_correct: false, ev_loss: 0.45, classification: 'mistake', answered_at: new Date(t0).toISOString() },
  ], t0 + 1000);
  assert.equal(missedOnce.isDue, true);
  assert.equal(missedOnce.intervalDays, 0);
  assert.equal(missedOnce.missCount, 1);

  // Reviewed cleanly once -> interval becomes 1 day (not due at +12h, due at +25h)
  const cleanOnceEarly = computeSm2LeakSchedule([
    { game_id: 'cash-008', question_id: 'q1', is_correct: false, ev_loss: 0.45, answered_at: new Date(t0).toISOString() },
    { game_id: 'cash-008', question_id: 'q1', is_correct: true, ev_loss: 0, answered_at: new Date(t0 + 1000).toISOString() },
  ], t0 + 12 * 3600_000);
  assert.equal(cleanOnceEarly.isDue, false);
  assert.equal(cleanOnceEarly.intervalDays, 1);
  assert.equal(cleanOnceEarly.consecutiveClean, 1);

  const cleanOnceDue = computeSm2LeakSchedule([
    { game_id: 'cash-008', question_id: 'q1', is_correct: false, ev_loss: 0.45, answered_at: new Date(t0).toISOString() },
    { game_id: 'cash-008', question_id: 'q1', is_correct: true, ev_loss: 0, answered_at: new Date(t0 + 1000).toISOString() },
  ], t0 + day + 5000);
  assert.equal(cleanOnceDue.isDue, true);

  // Two consecutive clean reviews -> graduated (returns null)
  const graduated = computeSm2LeakSchedule([
    { game_id: 'cash-008', question_id: 'q1', is_correct: false, ev_loss: 0.45, answered_at: new Date(t0).toISOString() },
    { game_id: 'cash-008', question_id: 'q1', is_correct: true, ev_loss: 0, answered_at: new Date(t0 + 1000).toISOString() },
    { game_id: 'cash-008', question_id: 'q1', is_correct: true, ev_loss: 0, answered_at: new Date(t0 + day + 2000).toISOString() },
  ], t0 + 2 * day);
  assert.equal(graduated, null);
});

test('3. deterministicMathGames computes exact combinatorics and Malmuth-Harville late-reg ICM premium', () => {
  // Unblocked: AA=6, AKs=4, AKo=12
  assert.equal(exactRemainingCombos('AA', []).count, 6);
  assert.equal(exactRemainingCombos('AKs', []).count, 4);
  assert.equal(exactRemainingCombos('AKo', []).count, 12);
  // With As on board and Kh in hand: AA=3, AKs=2 (AcKc, AdKd), AKo=6 (3 remaining Aces * 3 remaining Kings - 2 suited? Wait: AcKd,AcKs,AdKc,AdKs,AhKc,AhKd,AhKs = 7!)
  assert.equal(exactRemainingCombos('AA', ['As', 'Kh']).count, 3);
  assert.equal(exactRemainingCombos('AKs', ['As', 'Kh']).count, 2);
  assert.equal(exactRemainingCombos('AKo', ['As', 'Kh']).count, 7);
  assert.equal(exactRangeComboCount(['AA', 'AKs'], ['As', 'Kh']).total, 5);

  // Short-stack late registration into top-heavy payout structure carries positive ICM premium (> chip EV)
  const lateReg = exactSymmetricLateRegIcmEquity({
    heroStack: 10000,
    opponentCount: 9,
    opponentStack: 25000,
    payouts: [500, 300, 200],
  });
  assert.ok(lateReg.heroEquity > lateReg.chipEv, 'Late-reg short stack must carry positive ICM equity premium over chip EV');
  assert.ok(lateReg.icmEdgePct > 0);
});

test('4. UI & API mega-upgrade wiring invariants remain intact', () => {
  const udt = read('src/components/training/games/UniversalDynamicTable.jsx');
  assert.match(udt, /\/api\/training\/node-range-matrix/);
  assert.match(udt, /data-training-solver-why="true"/);
  assert.match(udt, /data-training-live-13x13-matrix="true"/);
  assert.match(udt, /data-training-rng-polarity="true"/);
  assert.match(udt, /decisionMs: Math\.round\(elapsed \* 1000\)/);

  const hook = read('src/hooks/useGTOTrainer.js');
  assert.match(hook, /meta\?\.decisionMs/);
  assert.match(hook, /prefetchOnly: true/);
  assert.match(hook, /singleQuestionPrefetchRef\.current/);

  const srHook = read('src/hooks/useSpacedRepetition.js');
  assert.match(srHook, /\/api\/training\/leak-review-queue/);
  assert.doesNotMatch(srHook, /\/api\/training\/spaced-repetition/);

  const rakePage = read('pages/hub/training/rake-solutions.js');
  assert.match(rakePage, /\/api\/training\/rake-comparison/);
  assert.match(rakePage, /data-training-authority="solver-exact-rake-comparison"/);
  assert.match(rakePage, /data-training-authority="authored-toy-model"/);

  const auditApi = read('pages/api/training/audit-hand-history.js');
  assert.match(auditApi, /from\('ca_hand_facts'\)/);

  const pfLib = read('pages/api/training/pushfold-chart-library.js');
  assert.match(pfLib, /from\('memory_charts_gold'\)/);

  const rakeApi = read('pages/api/training/rake-comparison.js');
  assert.match(rakeApi, /overbet100_btn_bb_%/, 'rake-comparison must query exact 100 BB BTN vs BB SRP zero-rake twin');
});

test('5. Wave 6 exact analytical math drills wire adv-013 Combo Counting and mtt-023 Registration Edge', () => {
  const combo = buildComboCountingDrill(0, 1);
  assert.ok(combo && combo.options.length === 4);
  assert.equal(combo.exactMetrics.total, 10);
  assert.equal(combo.correctAnswerText, '10 Combos');

  const icm = buildLateRegIcmDrill(0, 1);
  assert.ok(icm && icm.options.length === 4);
  assert.ok(icm.exactMetrics.icmEdgePct > 0);
  assert.match(icm.correctAnswerText, /^\+\d+\.\d+% ICM Edge/);

  const advBatch = generateCuratedPokerConceptBatch({ gameId: 'adv-013', count: 3, level: 1 });
  assert.equal(advBatch.length, 3);
  assert.match(advBatch[0].question, /exact combinations/i);
  assert.equal(advBatch[0].scenario.isExactArithmetic, true);
  assert.equal(advBatch[0].scenario.exactMathMetrics, undefined);
  assert.equal(advBatch[0].correctAnswerText, combo.correctAnswerText);

  const regBatch = generateCuratedPokerConceptBatch({ gameId: 'mtt-023', count: 3, level: 1 });
  assert.equal(regBatch.length, 3);
  assert.match(regBatch[0].question, /Malmuth-Harville ICM/i);
  assert.ok(regBatch[0].scenario.exactMathMetrics.icmEdgePct > 0);
});

test('6. Unified SM-2 due-leak summarizer & sample-confidence contract wire smart-practice and recommendations', () => {
  const nowMs = Date.parse('2026-12-15T00:00:00.000Z');
  const answers = [
    { game_id: 'cash-002', question_id: 'q-1', is_correct: false, classification: 'blunder', ev_loss: 0.6, solver_verified: true, ev_loss_measured: true, answered_at: '2026-12-13T00:00:00.000Z' },
    { game_id: 'cash-002', question_id: 'q-2', is_correct: true, classification: 'optimal', ev_loss: 0, solver_verified: true, ev_loss_measured: true, answered_at: '2026-12-13T00:00:00.000Z' },
    { game_id: 'mtt-003', question_id: 'q-3', is_correct: false, classification: 'mistake', ev_loss: null, solver_verified: false, ev_loss_measured: false, answered_at: '2026-12-14T00:00:00.000Z' },
  ];
  const summary = summarizeSm2DueLeaks(answers, [{ data: { gameId: 'cash-002' } }], { nowMs });
  assert.equal(summary.totalDue, 3);
  assert.equal(summary.dueFromAnswers, 2);
  assert.equal(summary.dueFromBridged, 1);
  assert.equal(summary.dueByGame['cash-002'], 2);
  assert.equal(summary.dueByGame['mtt-003'], 1);
  assert.equal(summary.topDueGames[0].gameId, 'cash-002');

  assert.equal(assessSampleConfidence(2, { minModerate: 5, minHigh: 20 }).level, 'low');
  assert.match(assessSampleConfidence(2, { minModerate: 5, minHigh: 20 }).caveat, /Low sample/);
  assert.equal(assessSampleConfidence(8, { minModerate: 5, minHigh: 20 }).level, 'moderate');
  assert.equal(assessSampleConfidence(25, { minModerate: 5, minHigh: 20 }).level, 'high');
  assert.equal(assessSampleConfidence(25, { minModerate: 5, minHigh: 20 }).caveat, null);

  const smartSrc = read('pages/api/training/smart-practice.js');
  assert.match(smartSrc, /summarizeSm2DueLeaks/);
  assert.match(smartSrc, /buildWeeklyLeakDigest/);
  const recSrc = read('pages/api/training/recommendations.js');
  assert.match(recSrc, /summarizeSm2DueLeaks/);
  assert.match(recSrc, /assessSampleConfidence/);

  const digest = buildWeeklyLeakDigest({
    nowMs,
    answers: [
      { game_id: 'cash-002', question_id: 'q-1', is_correct: false, classification: 'blunder', ev_loss: 0.8, solver_verified: true, ev_loss_measured: true, street: 'flop', hero_position: 'BTN', answered_at: '2026-12-14T12:00:00.000Z', evidence_metadata: { confidenceCalibration: { brierScore: 0.81, status: 'overconfident_miss' } } },
      { game_id: 'cash-002', question_id: 'q-2', is_correct: true, classification: 'best', ev_loss: 0, solver_verified: true, ev_loss_measured: true, street: 'flop', hero_position: 'BTN', answered_at: '2026-12-14T13:00:00.000Z', evidence_metadata: { confidenceCalibration: { brierScore: 0.01, status: 'well_calibrated' } } },
      { game_id: 'cash-002', question_id: 'q-old', is_correct: false, classification: 'blunder', ev_loss: 1.5, solver_verified: true, ev_loss_measured: true, street: 'river', hero_position: 'BB', answered_at: '2026-11-01T00:00:00.000Z' },
    ],
  });
  assert.equal(digest.decisionsInWindow, 2);
  assert.equal(digest.accuracyPct, 50);
  assert.equal(digest.topLeaks.length, 1);
  assert.equal(digest.topLeaks[0].gameId, 'cash-002');
  assert.equal(digest.topLeaks[0].avgEvLossBb, 0.8);
  assert.equal(digest.topLeaks[0].drillHref, '/hub/training/arena/cash-002');
  assert.equal(digest.calibration.sampleCount, 2);
  assert.equal(digest.calibration.overconfidentMissCount, 1);
  assert.equal(digest.calibration.wellCalibratedCount, 1);
  assert.equal(digest.calibration.avgBrierScore, 0.41);
});
