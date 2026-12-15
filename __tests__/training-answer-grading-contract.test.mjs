import assert from 'node:assert/strict';
import test from 'node:test';

import {
  TrainingAnswerContractError,
  classifyDecisionSeverityTier,
  evaluateConfidenceCalibration,
  gradeTrainingAnswer,
} from '../src/lib/training/answerGradingContract.mjs';
import { DIFFICULTY, simplifyActions } from '../src/engines/DifficultyEngine.js';
import { applyDifficultyToQuestion } from '../src/lib/training/difficultyQuestionContract.mjs';
import { buildRngRanges, resolveRngTarget, recordedRngFeedback } from '../src/lib/training/rngDecisionContract.mjs';
import { validateTrainingQuestion } from '../src/lib/training/questionContract.mjs';
import { sealCanonicalTrainingQuestion } from '../tests/helpers/canonicalTrainingPolicyFixture.mjs';

function checkedToHeroQuestion({
  correctAnswer = 'b75',
  options = [
    { id: 'x', text: 'Check' },
    { id: 'b33', text: 'Bet 33% Pot' },
    { id: 'b75', text: 'Bet 75% Pot' },
    { id: 'b125', text: 'Bet 125% Pot' },
  ],
  frequencies = { x: 10, b33: 20, b75: 60, b125: 10 },
} = {}) {
  return sealCanonicalTrainingQuestion({
    id: 'q-check-bet',
    question: 'The Big Blind checks to you on the flop. What is your best action?',
    correctAnswer,
    source: 'PIO',
    heroCards: ['As', 'Kd'],
    boardCards: ['Qs', 'Jh', '2c'],
    scenario: {
      street: 'flop', heroPosition: 'BTN', villainPosition: 'BB',
      nodeType: 'checked_to_hero', pot: 10, stackDepth: 100,
    },
    options,
    gtoFrequencies: frequencies,
  }, { sourceArtifactSystem: 'solved_spots_gold_v2' });
}

test('Beginner and Grouped serve four legal non-overlapping choices; Exact is unchanged', () => {
  for (const mode of ['beginner', 'standard']) {
    const transformed = applyDifficultyToQuestion(checkedToHeroQuestion(), mode);
    assert.equal(transformed.options.length, 4);
    assert.equal(validateTrainingQuestion(transformed).valid, true);
    assert.equal(transformed.correctAnswer, 'grouped_medium');
    assert.deepEqual(
      transformed.options.map((option) => option.id),
      ['x', 'grouped_small', 'grouped_medium', 'grouped_overbet'],
    );
  }
  const exact = applyDifficultyToQuestion(checkedToHeroQuestion(), 'expert');
  assert.equal(exact.correctAnswer, 'b75');
  assert.deepEqual(exact.options.map((option) => option.id), ['x', 'b33', 'b75', 'b125']);
});

test('Grouped choices over four preserve the answer and rank alternatives by aggregate frequency', () => {
  const question = checkedToHeroQuestion({
    correctAnswer: 'b125',
    options: [
      { id: 'x', text: 'Check' },
      { id: 'b33', text: 'Bet 33% Pot' },
      { id: 'b75', text: 'Bet 75% Pot' },
      { id: 'b95', text: 'Bet 95% Pot' },
      { id: 'b125', text: 'Bet 125% Pot' },
    ],
    frequencies: { x: 1, b33: 2, b75: 7, b95: 40, b125: 50 },
  });
  const transformed = applyDifficultyToQuestion(question, 'standard');
  assert.equal(transformed.options.length, 4);
  assert.ok(transformed.options.some((option) => option.id === 'grouped_overbet'));
  assert.ok(transformed.options.some((option) => option.id === 'grouped_large'));
  assert.ok(transformed.options.some((option) => option.id === 'grouped_medium'));
  assert.ok(!transformed.options.some((option) => option.id === 'x'));
  assert.equal(validateTrainingQuestion(transformed).valid, true);
});

test('Sparse same-band solver actions fall back to the original solved choices', () => {
  const question = checkedToHeroQuestion({
    correctAnswer: 'b33',
    options: [
      { id: 'x', text: 'Check' },
      { id: 'b25', text: 'Bet 25% Pot' },
      { id: 'b33', text: 'Bet 33% Pot' },
      { id: 'b40', text: 'Bet 40% Pot' },
    ],
    frequencies: { x: 15, b25: 20, b33: 55, b40: 10 },
  });
  const transformed = applyDifficultyToQuestion(question, 'standard');
  assert.equal(transformed._difficultyFallback, 'exact-solver-actions');
  assert.deepEqual(transformed.options.map((option) => option.id), ['x', 'b25', 'b33', 'b40']);
  assert.ok(transformed.options.every((option) => option.contractDistractor !== true));
  assert.equal(validateTrainingQuestion(transformed).valid, true);
});

test('Grouped presentation follows sealed policy sizes when option ids and labels disagree', () => {
  const question = checkedToHeroQuestion({
    correctAnswer: 'b33',
    options: [
      { id: 'x', text: 'Check' },
      // The fixture seals the displayed percentages into the authoritative
      // policy. These deliberately misleading ids reproduce the browser/SQL
      // drift: the old browser parser trusted b33/b75/b125 instead.
      { id: 'b33', text: 'Bet 150% Pot' },
      { id: 'b75', text: 'Bet 33% Pot' },
      { id: 'b125', text: 'Bet 75% Pot' },
    ],
    frequencies: { x: 10, b33: 60, b75: 20, b125: 10 },
  });

  assert.deepEqual(
    question.solverPolicy.actions.map(({ id, family, size }) => [id, family, size.potFraction]),
    [
      ['x', 'check', null],
      ['b33', 'bet', 1.5],
      ['b75', 'bet', 0.33],
      ['b125', 'bet', 0.75],
    ],
  );

  const transformed = applyDifficultyToQuestion(question, 'standard');
  assert.equal(transformed.correctAnswer, 'grouped_overbet');
  assert.deepEqual(
    transformed.options.map((option) => option.id),
    ['x', 'grouped_small', 'grouped_medium', 'grouped_overbet'],
  );
  assert.deepEqual(transformed._difficultyMembers, {
    x: ['x'],
    grouped_small: ['b75'],
    grouped_medium: ['b125'],
    grouped_overbet: ['b33'],
  });
});

test('Policy all_in remains an individual action when its option id resembles a sized bet', () => {
  const question = checkedToHeroQuestion({
    correctAnswer: 'b250',
    options: [
      { id: 'x', text: 'Check' },
      { id: 'b250', text: 'Shove All-In' },
      { id: 'mystery_small', text: 'Bet 33% Pot' },
      { id: 'mystery_medium', text: 'Bet 75% Pot' },
    ],
    frequencies: { x: 10, b250: 60, mystery_small: 20, mystery_medium: 10 },
  });

  const transformed = applyDifficultyToQuestion(question, 'standard');
  assert.equal(transformed.correctAnswer, 'b250');
  assert.deepEqual(
    transformed.options.map((option) => option.id),
    ['x', 'b250', 'grouped_small', 'grouped_medium'],
  );
  assert.deepEqual(transformed._difficultyMembers.b250, ['b250']);
});

test('Explicit authoritative unsized aggression never falls back to parsing its id or copy', () => {
  const transformed = simplifyActions([
    { id: 'b33', text: 'Bet 33% Pot', action: 'bet', sizingPercent: null },
    { id: 'legacy_bet', text: 'Bet 75% Pot', action: 'bet' },
  ], DIFFICULTY.GROUPED, 10);

  assert.deepEqual(transformed.map((option) => option.id), ['b33', 'grouped_medium']);
  assert.deepEqual(transformed[1].mappedFrom.map((option) => option.id), ['legacy_bet']);
});

test('Randomizer ranges cover every integer exactly once in low and high modes', () => {
  const options = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const frequencies = { a: 95, b: 4, c: 1 };
  for (const mode of ['low', 'high']) {
    const ranges = buildRngRanges(options, frequencies, mode);
    const targets = Array.from({ length: 100 }, (_, index) => (
      resolveRngTarget(options, frequencies, index + 1, mode)?.id
    ));
    assert.equal(ranges.length, 3);
    assert.equal(targets.filter(Boolean).length, 100);
    assert.deepEqual(
      Object.fromEntries(['a', 'b', 'c'].map((id) => [id, targets.filter((value) => value === id).length])),
      frequencies,
    );
  }
});

test('Server authority grades strict RNG adherence and retains canonical solver grade', () => {
  const canonicalQuestion = checkedToHeroQuestion({
    correctAnswer: 'x',
    frequencies: { x: 95, b33: 4, b75: 1, b125: 0 },
  });
  const grouped = applyDifficultyToQuestion(canonicalQuestion, 'standard');
  const rareTarget = resolveRngTarget(grouped.options, grouped.gtoFrequencies, 100, 'low');
  assert.equal(rareTarget.id, 'grouped_medium');

  const followed = gradeTrainingAnswer({
    canonicalQuestion,
    selectedAnswer: rareTarget.id,
    difficultyMode: 'standard',
    rng: { roll: 100, mode: 'low' },
  });
  assert.equal(followed.gradeMode, 'rng-adherence');
  assert.equal(followed.grade.isCorrect, true);
  assert.equal(followed.grade.policyVersion, canonicalQuestion.solverPolicy.policyVersion);
  assert.equal(
    followed.grade.sourceChecksum,
    canonicalQuestion.solverPolicy.sourceArtifact.sourceArtifactChecksum,
  );

  const ignored = gradeTrainingAnswer({
    canonicalQuestion,
    selectedAnswer: 'x',
    difficultyMode: 'standard',
    rng: { roll: 100, mode: 'low' },
  });
  assert.equal(ignored.grade.isCorrect, false);
  assert.equal(ignored.grade.classification, 'wrong');
  assert.equal(ignored.canonicalSolverGrade.classification, 'best');
});

test('Forged grouped ids fail closed and browser RNG targets cannot affect grading', () => {
  assert.throws(
    () => gradeTrainingAnswer({
      canonicalQuestion: checkedToHeroQuestion(),
      selectedAnswer: 'grouped_fake',
      difficultyMode: 'standard',
    }),
    (error) => error instanceof TrainingAnswerContractError
      && error.code === 'TRAINING_ANSWER_NOT_CANONICAL',
  );
  const forgedTarget = gradeTrainingAnswer({
    canonicalQuestion: checkedToHeroQuestion(),
    selectedAnswer: 'x',
    difficultyMode: 'standard',
    rng: { roll: 1, mode: 'low', targetActionId: 'grouped_medium' },
  });
  assert.equal(forgedTarget.grade.isCorrect, true);
  assert.equal(forgedTarget.rng.targetActionId, 'x');
});

test('Passthrough actions (allin/check) on grouped 4+ action solver spots grade with grouped rounded EVs matching Postgres', () => {
  // Reproduces mtt-019 (Stop & Go): a 5-action solver spot grouped into
  // [allin, x, grouped_medium, grouped_large] where clicking passthrough `allin`
  // previously short-circuited into ungrouped `gradeCanonicalPolicyDecision`
  // and tripped Postgres `training_answer_ev_evidence_mismatch`.
  const canonicalQuestion = sealCanonicalTrainingQuestion({
    id: 'q-mtt-019-grouped-passthrough',
    question: 'Turn 6s (5.5 BB Pot). You have Jc 9s. What is your best action?',
    correctAnswer: 'b75',
    source: 'DETERMINISTIC_SOLVER',
    heroCards: ['Jc', '9s'],
    boardCards: ['8h', '7d', '6c', '6s'],
    scenario: {
      street: 'turn',
      heroPosition: 'BB',
      villainPosition: 'BTN',
      nodeType: 'checked_to_hero',
      pot: 5.5,
      stackDepth: 10,
    },
    options: [
      { id: 'allin', text: 'All-In 10 BB' },
      { id: 'x', text: 'Check' },
      { id: 'b50', text: 'Bet 50% Pot' },
      { id: 'b75', text: 'Bet 75% Pot' },
      { id: 'b95', text: 'Bet 95% Pot' },
    ],
    gtoFrequencies: { allin: 5, x: 15, b50: 25, b75: 45, b95: 10 },
    actionEVs: { allin: -0.235, x: 1.114, b50: 1.484, b75: 1.526, b95: 1.412 },
    evData: {
      actionEVs: { allin: -0.235, x: 1.114, b50: 1.484, b75: 1.526, b95: 1.412 },
      actionEVsMeasured: true,
      quality: 'SOLVER_EXACT_ACTION_EV',
    },
  }, { sourceArtifactSystem: 'pio_v31_exact_gold', measuredActionEv: true });

  const groupedAllIn = gradeTrainingAnswer({
    canonicalQuestion,
    selectedAnswer: 'allin',
    difficultyMode: 'standard',
  });
  // Grouped optimal action is grouped_medium (b50 25% @ 1.484 + b75 45% @ 1.526 => weighted 1.511 => rounded 1.51).
  // allin EV is -0.235 => Postgres round(-0.235, 2) = -0.24 (half away from zero).
  // Grouped EV loss = 1.51 - (-0.24) = 1.75 (NOT ungrouped 1.526 - (-0.235) = 1.761!).
  assert.equal(groupedAllIn.grade.optimalAction, 'grouped_medium');
  assert.equal(groupedAllIn.grade.optimalFrequency, 70);
  assert.equal(groupedAllIn.grade.selectedFrequency, 5);
  assert.equal(groupedAllIn.grade.evLossMeasured, true);
  assert.equal(groupedAllIn.grade.evLoss, 1.75);

  // Exact/expert mode still uses ungrouped canonical policy EVs (1.526 - (-0.235) = 1.761).
  const exactAllIn = gradeTrainingAnswer({
    canonicalQuestion,
    selectedAnswer: 'allin',
    difficultyMode: 'expert',
  });
  assert.equal(exactAllIn.grade.optimalAction, 'b75');
  assert.equal(exactAllIn.grade.evLoss, 1.761);
});

test('2-option and 3-option exact solver nodes fall back to exact unrounded EVs matching Postgres v_grouped_applied = false', () => {
  // Reproduces cash-008 ([Call, Fold]) and mtt-019 ([Yes, No] facing all-in):
  // Postgres fn_training_grade_delivered_policy_v1 keeps v_grouped_applied = false
  // whenever grouped option count < 4, so JS must fall back to exact actions and
  // unrounded canonical EVs rather than rounding EVs to 2 decimal places.
  const twoOptionSpot = sealCanonicalTrainingQuestion({
    id: 'q-cash-008-two-option',
    question: 'Flop Tc 9c 6d (48.5 BB Pot): The Big Blind bets 36.5 BB. You have Ac Jh. What is your best action?',
    correctAnswer: 'f',
    source: 'DETERMINISTIC_SOLVER',
    heroCards: ['Ac', 'Jh'],
    boardCards: ['Tc', '9c', '6d'],
    scenario: {
      street: 'flop',
      heroPosition: 'BTN',
      villainPosition: 'BB',
      nodeType: 'facing_bet',
      pot: 48.5,
      stackDepth: 76,
    },
    options: [
      { id: 'c', text: 'Call 36.5 BB' },
      { id: 'f', text: 'Fold' },
    ],
    gtoFrequencies: { c: 0, f: 100 },
    actionEVs: { c: -4.126, f: 0 },
    evData: {
      actionEVs: { c: -4.126, f: 0 },
      actionEVsMeasured: true,
      quality: 'SOLVER_EXACT_ACTION_EV',
    },
  }, { sourceArtifactSystem: 'pio_v31_exact_gold', measuredActionEv: true });

  const served = applyDifficultyToQuestion(twoOptionSpot, 'standard');
  assert.equal(served._difficultyFallback, 'exact-solver-actions');
  assert.deepEqual(served.options.map((o) => o.id), ['c', 'f']);

  const gradedCall = gradeTrainingAnswer({
    canonicalQuestion: twoOptionSpot,
    selectedAnswer: 'c',
    difficultyMode: 'standard',
  });
  // Must preserve exact 3-decimal EV loss 4.126 (NOT 2-decimal rounded 4.13!).
  assert.equal(gradedCall.grade.evLossMeasured, true);
  assert.equal(gradedCall.grade.evLoss, 4.126);
});

test('an exact solver EV loss at a decimal midpoint matches PostgreSQL', () => {
  const options = [
    { id: 'x', text: 'Check' },
    { id: 'b75', text: 'Bet 75% Pot' },
    { id: 'b125', text: 'Bet 125% Pot' },
  ];
  const base = checkedToHeroQuestion({
    correctAnswer: 'b125',
    options,
    frequencies: { x: 0, b75: 0, b125: 100 },
  });
  const actionEVs = { x: 5.500001, b75: 6.469919, b125: 7.083501 };
  const canonicalQuestion = sealCanonicalTrainingQuestion({
    ...base,
    actionEVs,
    evData: { actionEVs, actionEVsMeasured: true, quality: 'SOLVER_EXACT_ACTION_EV' },
  }, { sourceArtifactSystem: 'solved_spots_gold_v31', measuredActionEv: true });
  const { grade } = gradeTrainingAnswer({
    canonicalQuestion,
    selectedAnswer: 'x',
    difficultyMode: 'grouped',
  });
  assert.equal(grade.evLossMeasured, true);
  assert.equal(grade.evLoss, 1.584);
});

test('signed feedback and strict mode preserve served order, endpoints and acknowledged polarity', () => {
  const canonicalQuestion = checkedToHeroQuestion({
    correctAnswer: 'b33',
    frequencies: { x: 47.474117, b33: 48.690711, b75: 3.835172, b125: 0 },
  });
  for (const polarity of ['low', 'high']) {
    for (let roll = 1; roll <= 100; roll += 1) {
      const dial = polarity === 'high' ? 101 - roll : roll;
      const expected = dial <= 47 ? 'x' : dial <= 96 ? 'b33' : 'b75';
      const graded = gradeTrainingAnswer({
        canonicalQuestion, selectedAnswer: 'x', difficultyMode: 'expert', rng: { roll, mode: polarity },
      });
      const frequencyGrade = {
        mode: graded.gradeMode, polarity: graded.rng.mode, roll: graded.rng.roll,
        assignedAction: graded.rng.targetActionId, isCorrect: graded.grade.isCorrect,
      };
      const revealed = {
        ...graded.servedQuestion, selectedAnswer: 'x', frequencyGrade,
        _gradingContext: { rngRolls: { low: roll, high: roll } },
      };
      const result = recordedRngFeedback(revealed);
      assert.equal(result.target.id, expected);
      assert.equal(result.bandHit, expected === 'x');
      assert.equal(result.polarity, polarity);
      assert.equal(result.roll, roll);
      assert.equal(result.ranges.length, 3);
      assert.equal(recordedRngFeedback({ ...revealed, frequencyGrade: { ...frequencyGrade, mode: 'solver-decision' } }), null);
      assert.equal(recordedRngFeedback({ ...revealed, frequencyGrade: { ...frequencyGrade, assignedAction: 'b125' } }), null);
      assert.equal(recordedRngFeedback({ ...revealed, frequencyGrade: { ...frequencyGrade, roll: 0 } }), null);
      assert.equal(recordedRngFeedback({ ...revealed, _gradingContext: { rngRolls: { low: roll + 1, high: roll + 1 } } }), null);
    }
  }
});

test('equal solver masses preserve option order and round the cumulative half point once', () => {
  const options = ['x', 'b33', 'b75', 'b125'];
  for (const [polarity, roll, assignedAction, label] of [
    ['low', 50, 'x', '1-50'], ['low', 51, 'b33', '51-99'],
    ['high', 51, 'x', '51-100'], ['high', 50, 'b33', '2-50'],
    ['high', 1, 'b75', '1-1'], ['low', 100, 'b75', '100-100'],
  ]) {
    const saved = recordedRngFeedback({
      options, selectedAnswer: assignedAction,
      gtoFrequencies: { b75: 1, b33: 49.5, x: 49.5, b125: 0 },
      _gradingContext: { rngRolls: { [polarity]: roll } },
      frequencyGrade: { mode: 'rng-adherence', polarity, roll, assignedAction, isCorrect: true },
    });
    assert.equal(saved.expectedBandLabel, label);
    assert.equal(saved.target.id, assignedAction);
  }
});

test('classifyDecisionSeverityTier protects valid mixes, respects measured EV tiers, and marks unverified honestly', () => {
  const optimal = classifyDecisionSeverityTier({
    solverVerified: true, classification: 'best', isCorrect: true,
    selectedFrequency: 65, optimalFrequency: 65, evLoss: 0, evLossMeasured: true,
  });
  assert.equal(optimal.code, 'OPTIMAL');
  assert.equal(optimal.penalized, false);

  const validMix = classifyDecisionSeverityTier({
    solverVerified: true, classification: 'correct', isCorrect: true,
    selectedFrequency: 18, optimalFrequency: 65, evLoss: 0.02, evLossMeasured: true,
  });
  assert.equal(validMix.code, 'VALID_MIX');
  assert.equal(validMix.penalized, false);
  assert.equal(validMix.mixedStrategyValid, true);

  const nearOptimal = classifyDecisionSeverityTier({
    solverVerified: true, classification: 'inaccuracy', isCorrect: false,
    selectedFrequency: 2, optimalFrequency: 70, evLoss: 0.04, evLossMeasured: true,
  });
  assert.equal(nearOptimal.code, 'NEAR_OPTIMAL');

  const inaccuracy = classifyDecisionSeverityTier({
    solverVerified: true, classification: 'inaccuracy', isCorrect: false,
    selectedFrequency: 2, optimalFrequency: 70, evLoss: 0.18, evLossMeasured: true,
  });
  assert.equal(inaccuracy.code, 'INACCURACY');
  assert.equal(inaccuracy.penalized, true);

  const mistake = classifyDecisionSeverityTier({
    solverVerified: true, classification: 'wrong', isCorrect: false,
    selectedFrequency: 0, optimalFrequency: 60, evLoss: 0.55, evLossMeasured: true,
  });
  assert.equal(mistake.code, 'MISTAKE');

  const blunder = classifyDecisionSeverityTier({
    solverVerified: true, classification: 'blunder', isCorrect: false,
    selectedFrequency: 0, optimalFrequency: 95, evLoss: 1.25, evLossMeasured: true,
  });
  assert.equal(blunder.code, 'BLUNDER');

  const unverified = classifyDecisionSeverityTier({
    solverVerified: false, classification: 'best', isCorrect: true,
    selectedFrequency: null, optimalFrequency: null, evLoss: 0, evLossMeasured: false,
  });
  assert.equal(unverified.code, 'UNVERIFIED');
  assert.equal(unverified.basis, 'authored_key');
  assert.equal(unverified.penalized, false);
});

test('evaluateConfidenceCalibration computes Brier score and detects overconfident misses and underconfident hits', () => {
  assert.equal(evaluateConfidenceCalibration({ confidencePct: null, isCorrect: true }), null);
  assert.equal(evaluateConfidenceCalibration({ confidencePct: 'invalid', isCorrect: true }), null);

  const overconfident = evaluateConfidenceCalibration({ confidencePct: 95, isCorrect: false });
  assert.equal(overconfident.status, 'overconfident_miss');
  assert.equal(overconfident.brierScore, 0.9025);

  const underconfident = evaluateConfidenceCalibration({ confidencePct: 'low', isCorrect: true });
  assert.equal(underconfident.confidencePct, 25);
  assert.equal(underconfident.status, 'underconfident_hit');
  assert.equal(underconfident.brierScore, 0.5625);

  const calibrated = evaluateConfidenceCalibration({ confidencePct: 'high', isCorrect: true });
  assert.equal(calibrated.confidencePct, 90);
  assert.equal(calibrated.status, 'well_calibrated');
  assert.equal(calibrated.brierScore, 0.01);
});
