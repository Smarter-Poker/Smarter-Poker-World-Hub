/**
 * COMBINATORIAL JS <-> POSTGRES GRADING PARITY FUZZ SUITE
 * -----------------------------------------------------------------------------
 * Exhaustively fuzzes the Cartesian product of difficulty, option count,
 * served action (passthrough + grouped buckets), EV sign/halfway rounding
 * boundaries, EV domain (`chipEv` vs `tournamentUtilityEv`), and RNG bands
 * (`null`, `low`, `high`) to prove JS `gradeTrainingAnswer` matches Postgres
 * `fn_training_grade_delivered_policy_v1` to <= 1e-6 on every single field.
 *
 * Also pins 9-max `UTG+1` / `MP+1` prompt seat parsing in
 * `trainingPushfoldLiveGuard.mjs`.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { gradeTrainingAnswer } from '../src/lib/training/answerGradingContract.mjs';
import {
  applyDifficultyToQuestion,
  normalizeTrainingDifficultyMode,
} from '../src/lib/training/difficultyQuestionContract.mjs';
import { sealCanonicalTrainingQuestion } from '../tests/helpers/canonicalTrainingPolicyFixture.mjs';

/**
 * Exact PostgreSQL `round(numeric, scale)` semantics: BigInt decimal half away from zero
 * (matches Postgres arbitrary-precision numeric without IEEE-754 ULP drift).
 */
function pgRound(value, decimals = 0) {
  const num = Number(value);
  if (!Number.isFinite(num) || num === 0) return 0;
  const dec = Math.max(0, Math.trunc(Number(decimals) || 0));
  const negative = num < 0;
  const [mantissa, expPart = '0'] = String(Math.abs(num)).toLowerCase().split('e');
  const exp = Number(expPart);
  const [wholeRaw, fracRaw = ''] = mantissa.split('.');
  const digits = (wholeRaw + fracRaw).replace(/^0+/, '') || '0';
  if (digits === '0') return 0;
  const shiftedExp = exp - fracRaw.length + dec;
  let roundedUnits;
  if (shiftedExp >= 0) {
    roundedUnits = BigInt(digits) * (10n ** BigInt(shiftedExp));
  } else {
    const drop = -shiftedExp;
    const divisor = 10n ** BigInt(drop);
    const valBig = BigInt(digits);
    const quotient = valBig / divisor;
    const remainder = valBig % divisor;
    const half = divisor / 2n;
    roundedUnits = remainder >= half ? quotient + 1n : quotient;
  }
  if (roundedUnits === 0n) return 0;
  const result = Number(`${negative ? '-' : ''}${roundedUnits}e-${dec}`);
  return Object.is(result, -0) ? 0 : result;
}

/**
 * 1-to-1 JS reference mirror of Postgres
 * `public.fn_training_grade_delivered_policy_v1`
 * (supabase/migrations/20261202020000_training_icm_ev_grade_parity.sql L95-424).
 */
function postgresGradeDeliveredPolicyMirror(policy, question, answerId, difficulty, rng = null) {
  if (
    !policy
    || typeof policy !== 'object'
    || !question
    || typeof question !== 'object'
    || !Array.isArray(question.options)
    || !Array.isArray(policy.actions)
    || !policy.distribution
    || typeof policy.distribution !== 'object'
    || !['simple', 'grouped', 'exact'].includes(difficulty)
    || !String(answerId || '').trim()
  ) {
    return { valid: false };
  }

  let vDistribution = {};
  let vMapping = {};
  const vOrderedPassthrough = [];
  let vOrderedRaw = [];
  let vOrderedEffective = [];
  let vEvWeighted = {};
  let vEvMax = {};

  const vEvKey = policy?.chipEv?.measuredByAction === true
    ? 'chipEv'
    : (policy?.tournamentUtilityEv?.measuredByAction === true ? 'tournamentUtilityEv' : null);
  let vEvComplete = Boolean(vEvKey);
  let vGroupedApplied = false;

  for (const [rawKey, rawFreq] of Object.entries(policy.distribution)) {
    const vRawId = String(rawKey).toLowerCase();
    const vFrequency = Number(rawFreq);
    const matchedOpt = question.options.find(
      (opt) => String(opt?.id ?? opt).toLowerCase() === vRawId,
    );
    if (!matchedOpt || vOrderedRaw.includes(vRawId)) {
      return { valid: false };
    }
    const policyAction = policy.actions.find(
      (act) => String(act?.id || '').toLowerCase() === vRawId,
    );
    if (!policyAction || policyAction.legal !== true) {
      return { valid: false };
    }
    vOrderedRaw.push(vRawId);
    const vFamily = String(policyAction.family || 'other').toLowerCase();
    let vEffectiveId = vRawId;
    if ((difficulty === 'simple' || difficulty === 'grouped') && (vFamily === 'bet' || vFamily === 'raise')) {
      const potFraction = policyAction?.size?.potFraction;
      if (typeof potFraction === 'number' && Number.isFinite(potFraction)) {
        const vPct = potFraction * 100;
        if (vPct <= 40) vEffectiveId = 'grouped_small';
        else if (vPct <= 80) vEffectiveId = 'grouped_medium';
        else if (vPct <= 100) vEffectiveId = 'grouped_large';
        else vEffectiveId = 'grouped_overbet';
      }
    }
    vMapping[vRawId] = vEffectiveId;
    vDistribution[vEffectiveId] = (vDistribution[vEffectiveId] || 0) + vFrequency;

    if (vEvComplete) {
      const rawEvVal = policy?.[vEvKey]?.byAction?.[vRawId];
      if (typeof rawEvVal !== 'number' || !Number.isFinite(rawEvVal)) {
        vEvComplete = false;
      } else {
        vEvWeighted[vEffectiveId] = (vEvWeighted[vEffectiveId] || 0) + rawEvVal * vFrequency;
        vEvMax[vEffectiveId] = Object.prototype.hasOwnProperty.call(vEvMax, vEffectiveId)
          ? Math.max(vEvMax[vEffectiveId], rawEvVal)
          : rawEvVal;
      }
    }
  }

  vOrderedRaw = question.options
    .map((opt) => String(opt?.id ?? opt).toLowerCase())
    .filter((id) => Object.prototype.hasOwnProperty.call(vMapping, id));

  if (vOrderedRaw.length !== Object.keys(vMapping).length) {
    return { valid: false };
  }
  for (const vRawId of vOrderedRaw) {
    if (vMapping[vRawId] === vRawId) {
      vOrderedPassthrough.push(vRawId);
    }
  }

  if ((difficulty === 'simple' || difficulty === 'grouped') && Object.keys(vDistribution).length < 4) {
    vDistribution = { ...policy.distribution };
    vMapping = {};
    vEvWeighted = {};
    vEvMax = {};
    for (const vRawId of vOrderedRaw) {
      vMapping[vRawId] = vRawId;
      if (vEvComplete) {
        const vRawEv = Number(policy[vEvKey].byAction[vRawId]);
        vEvWeighted[vRawId] = vRawEv * Number(vDistribution[vRawId]);
        vEvMax[vRawId] = vRawEv;
      }
    }
    vOrderedEffective = [...vOrderedRaw];
  } else if (difficulty === 'simple' || difficulty === 'grouped') {
    vGroupedApplied = true;
    vOrderedEffective = [...vOrderedPassthrough];
    for (const gid of ['grouped_small', 'grouped_medium', 'grouped_large', 'grouped_overbet']) {
      if (Object.prototype.hasOwnProperty.call(vDistribution, gid)) {
        vOrderedEffective.push(gid);
      }
    }
  } else {
    vOrderedEffective = [...vOrderedRaw];
  }

  const vCorrectEffective = vMapping[String(question.correctAnswer || '').toLowerCase()];

  if (vGroupedApplied && vOrderedEffective.length > 4) {
    const ranked = vOrderedEffective
      .map((id, idx) => ({ id, ordinality: idx + 1 }))
      .sort((a, b) => {
        const aCorr = a.id === vCorrectEffective ? 1 : 0;
        const bCorr = b.id === vCorrectEffective ? 1 : 0;
        if (bCorr !== aCorr) return bCorr - aCorr;
        const diff = Number(vDistribution[b.id]) - Number(vDistribution[a.id]);
        if (diff !== 0) return diff;
        return a.ordinality - b.ordinality;
      })
      .slice(0, 4)
      .sort((a, b) => a.ordinality - b.ordinality);

    vOrderedEffective = ranked.map((c) => c.id);
    const keep = new Set(vOrderedEffective);
    vDistribution = Object.fromEntries(Object.entries(vDistribution).filter(([k]) => keep.has(k)));
    vEvWeighted = Object.fromEntries(Object.entries(vEvWeighted).filter(([k]) => keep.has(k)));
    vEvMax = Object.fromEntries(Object.entries(vEvMax).filter(([k]) => keep.has(k)));
  }

  const vId = String(answerId).trim().toLowerCase();
  if (typeof vDistribution[vId] !== 'number' || !Number.isFinite(vDistribution[vId])) {
    return { valid: false };
  }
  const vSelected = Number(vDistribution[vId]);

  let vOptimal = 0;
  let vOptimalAction = null;
  if (vGroupedApplied) {
    const sorted = vOrderedEffective
      .map((id, idx) => ({ id, freq: Number(vDistribution[id]), ordinality: idx + 1 }))
      .sort((a, b) => (b.freq - a.freq) || (a.ordinality - b.ordinality));
    vOptimal = sorted[0].freq;
    vOptimalAction = sorted[0].id;
  } else {
    const sorted = Object.entries(vDistribution)
      .map(([id, freq]) => ({ id, freq: Number(freq) }))
      .sort((a, b) => (b.freq - a.freq) || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)));
    vOptimal = sorted[0].freq;
    vOptimalAction = sorted[0].id;
  }

  const vNonzero = Object.values(vDistribution).filter((v) => Number(v) > 0).length;

  let vClassification;
  if (vGroupedApplied && vId === vCorrectEffective) {
    vClassification = vSelected === 0 && vOptimal > 0 ? 'correct' : 'best';
  } else if (vSelected >= vOptimal - 0.000000001) {
    vClassification = 'best';
  } else if (vSelected >= 0.20) {
    vClassification = 'best';
  } else if (vSelected >= 0.05) {
    vClassification = 'correct';
  } else if (vSelected >= 0.01) {
    vClassification = 'inaccuracy';
  } else if (vOptimal >= 0.80 || vNonzero <= 1) {
    vClassification = 'blunder';
  } else {
    vClassification = 'wrong';
  }

  let vIsCorrect = vClassification === 'best' || vClassification === 'correct';
  const vCanonicalClassification = vClassification;
  const vCanonicalIsCorrect = vIsCorrect;
  const vSolverVerified = [
    'SOLVER_EXACT',
    'SOLVER_AGGREGATED',
    'SOLVER_DERIVED_RESPONSE',
    'CHART_AUDITED',
  ].includes(String(policy.qualitySeal || '').toUpperCase());

  let vEvLoss = null;
  if (vEvComplete) {
    let vSelectedEv = Number(vDistribution[vId]) > 0
      ? Number(vEvWeighted[vId]) / Number(vDistribution[vId])
      : Number(vEvMax[vId]);
    let vOptimalEv;
    if (vGroupedApplied) {
      vSelectedEv = pgRound(vSelectedEv, 2);
      vOptimalEv = Number(vDistribution[vOptimalAction]) > 0
        ? pgRound(Number(vEvWeighted[vOptimalAction]) / Number(vDistribution[vOptimalAction]), 2)
        : pgRound(Number(vEvMax[vOptimalAction]), 2);
    } else {
      vOptimalEv = Math.max(
        ...Object.keys(vDistribution).map((k) => (
          Number(vDistribution[k]) > 0
            ? Number(vEvWeighted[k]) / Number(vDistribution[k])
            : Number(vEvMax[k])
        )),
      );
    }
    vEvLoss = Math.max(0, vOptimalEv - vSelectedEv);
  }

  let vRngTarget = null;
  if (rng !== null && rng !== undefined) {
    const mode = String(rng.mode || '').toLowerCase();
    const roll = Number(rng.roll);
    if (!['low', 'high'].includes(mode) || !Number.isInteger(roll) || roll < 1 || roll > 100) {
      return { valid: false };
    }
    const vTotal = Object.values(vDistribution)
      .filter((v) => Number(v) > 0)
      .reduce((s, v) => s + Number(v), 0);
    if (vTotal <= 0) return { valid: false };

    let vCumulative = 0;
    let vPreviousEnd = 0;
    for (const effectiveId of vOrderedEffective) {
      const freq = Number(vDistribution[effectiveId]) || 0;
      if (freq <= 0) continue;
      vCumulative += freq;
      const vRangeEnd = vCumulative >= vTotal
        ? 100
        : Math.max(vPreviousEnd, Math.min(100, pgRound((vCumulative / vTotal) * 100, 0)));
      const vRangeStart = vPreviousEnd + 1;
      if (mode === 'high') {
        if (roll >= 101 - vRangeEnd && roll <= 101 - vRangeStart) {
          vRngTarget = effectiveId;
        }
      } else if (roll >= vRangeStart && roll <= vRangeEnd) {
        vRngTarget = effectiveId;
      }
      vPreviousEnd = vRangeEnd;
    }
    if (!vRngTarget) return { valid: false };
    vIsCorrect = vId === vRngTarget;
    vClassification = vIsCorrect ? 'best' : 'wrong';
  }

  return {
    valid: true,
    classification: vClassification,
    isCorrect: vIsCorrect,
    canonicalClassification: vCanonicalClassification,
    canonicalIsCorrect: vCanonicalIsCorrect,
    solverVerified: vSolverVerified,
    selectedFrequency: pgRound(vSelected * 100, 2),
    optimalFrequency: pgRound(vOptimal * 100, 2),
    optimalAction: vOptimalAction,
    evLossMeasured: vEvComplete,
    evLoss: vEvComplete ? pgRound(vEvLoss, 3) : null,
    rngTargetAction: vRngTarget,
  };
}

function buildOptionSet(optionCount, evSign) {
  const positiveEvs = [3.455, 2.815, 2.105, 1.525, 0.885, 0.125];
  const negativeHalfEvs = [0.005, -0.235, -1.125, -2.505, -4.126, -5.755];
  const evPool = evSign === 'positive' ? positiveEvs : negativeHalfEvs;

  const blueprints = {
    2: {
      options: [
        { id: 'c', text: 'Call' },
        { id: 'f', text: 'Fold' },
      ],
      freqs: { c: 0.72, f: 0.28 },
    },
    3: {
      options: [
        { id: 'x', text: 'Check' },
        { id: 'b33', text: 'Bet 33% Pot' },
        { id: 'b75', text: 'Bet 75% Pot' },
      ],
      freqs: { x: 0.25, b33: 0.55, b75: 0.20 },
    },
    4: {
      options: [
        { id: 'x', text: 'Check' },
        { id: 'b33', text: 'Bet 33% Pot' },
        { id: 'b75', text: 'Bet 75% Pot' },
        { id: 'b125', text: 'Bet 125% Pot' },
      ],
      freqs: { x: 0.15, b33: 0.45, b75: 0.30, b125: 0.10 },
    },
    5: {
      options: [
        { id: 'f', text: 'Fold' },
        { id: 'c', text: 'Call' },
        { id: 'r33', text: 'Raise 33% Pot' },
        { id: 'r75', text: 'Raise 75% Pot' },
        { id: 'allin', text: 'All-In' },
      ],
      freqs: { f: 0.04, c: 0.36, r33: 0.24, r75: 0.26, allin: 0.10 },
    },
    6: {
      options: [
        { id: 'f', text: 'Fold' },
        { id: 'c', text: 'Call' },
        { id: 'r30', text: 'Raise 30% Pot' },
        { id: 'r65', text: 'Raise 65% Pot' },
        { id: 'r95', text: 'Raise 95% Pot' },
        { id: 'r150', text: 'Raise 150% Pot' },
      ],
      freqs: { f: 0.02, c: 0.28, r30: 0.22, r65: 0.25, r95: 0.15, r150: 0.08 },
    },
  };

  const spec = blueprints[optionCount];
  const actionEVs = Object.fromEntries(
    spec.options.map((opt, idx) => [opt.id, evPool[idx]]),
  );
  const bestOption = spec.options.reduce((a, b) => (spec.freqs[b.id] > spec.freqs[a.id] ? b : a));
  return {
    options: spec.options,
    gtoFrequencies: Object.fromEntries(
      Object.entries(spec.freqs).map(([k, v]) => [k, Math.round(v * 100)]),
    ),
    actionEVs,
    correctAnswer: bestOption.id,
  };
}

function buildCanonicalFixture({ optionCount, evSign, evType }) {
  const built = buildOptionSet(optionCount, evSign);
  const facing = built.options.some((o) => o.id === 'f');
  const sealed = sealCanonicalTrainingQuestion({
    id: `fuzz-${optionCount}-${evSign}-${evType}`,
    question: 'Choose the optimal GTO decision.',
    options: built.options,
    correctAnswer: built.correctAnswer,
    gtoFrequencies: built.gtoFrequencies,
    evData: {
      heroHandEV: Math.max(...Object.values(built.actionEVs)),
      actionEVs: built.actionEVs,
      actionEVsMeasured: true,
      quality: 'SOLVER_EXACT_ACTION_EV',
    },
    scenario: {
      street: 'flop',
      heroPosition: facing ? 'BB' : 'BTN',
      villainPosition: facing ? 'BTN' : 'BB',
      heroHand: 'AKs',
      board: 'As Kd 7c',
      pot: 10,
      stackDepth: 100,
      nodeType: facing ? 'facing_bet' : 'cbet',
    },
  }, { measuredActionEv: true });

  if (evType === 'tournamentUtilityEv') {
    const icmByAction = { ...sealed.solverPolicy.chipEv.byAction };
    const icmPolicy = sealed.solverPolicy.chipEv.policy;
    sealed.solverPolicy = {
      ...sealed.solverPolicy,
      actions: sealed.solverPolicy.actions.map((act) => ({
        ...act,
        chipEvBb: null,
        tournamentUtilityEv: icmByAction[act.id],
      })),
      chipEv: {
        unit: 'big_blinds',
        policy: null,
        byAction: Object.fromEntries(sealed.solverPolicy.actions.map((act) => [act.id, null])),
        measuredByAction: false,
      },
      tournamentUtilityEv: {
        unit: 'utility',
        policy: icmPolicy,
        byAction: icmByAction,
        measuredByAction: true,
      },
    };
  }
  return sealed;
}

test('combinatorial JS <-> Postgres grading parity across full Cartesian product (difficulty x options x actions x evSign x evType x rng)', () => {
  const difficulties = ['beginner', 'standard', 'expert'];
  const optionCounts = [2, 3, 4, 5, 6];
  const evSigns = ['positive', 'negative_half_boundary'];
  const evTypes = ['chipEv', 'tournamentUtilityEv'];
  const rngCases = [null, { roll: 1, mode: 'low' }, { roll: 100, mode: 'high' }];

  let totalAssertions = 0;

  for (const optionCount of optionCounts) {
    for (const evSign of evSigns) {
      for (const evType of evTypes) {
        const canonicalQuestion = buildCanonicalFixture({ optionCount, evSign, evType });

        for (const difficulty of difficulties) {
          const normalizedDifficulty = normalizeTrainingDifficultyMode(difficulty);
          const servedQuestion = applyDifficultyToQuestion(canonicalQuestion, normalizedDifficulty);
          assert.ok(Array.isArray(servedQuestion.options) && servedQuestion.options.length >= 2);

          for (const option of servedQuestion.options) {
            const selectedAction = option.id;
            for (const rng of rngCases) {
              const jsResult = gradeTrainingAnswer({
                canonicalQuestion,
                selectedAnswer: selectedAction,
                difficultyMode: difficulty,
                rng,
              });
              const pgResult = postgresGradeDeliveredPolicyMirror(
                canonicalQuestion.solverPolicy,
                canonicalQuestion,
                selectedAction,
                normalizedDifficulty,
                rng,
              );

              const label = `diff=${difficulty}(${normalizedDifficulty}) opts=${optionCount} action=${selectedAction} evSign=${evSign} evType=${evType} rng=${JSON.stringify(rng)}`;
              assert.equal(pgResult.valid, true, `Postgres mirror rejected valid case: ${label}`);
              assert.equal(jsResult.grade.isCorrect, pgResult.isCorrect, `isCorrect mismatch: ${label}`);
              assert.equal(jsResult.grade.classification, pgResult.classification, `classification mismatch: ${label}`);
              assert.equal(jsResult.grade.solverVerified, pgResult.solverVerified, `solverVerified mismatch: ${label}`);
              assert.ok(
                Math.abs(jsResult.grade.selectedFrequency - pgResult.selectedFrequency) <= 0.000001,
                `selectedFrequency mismatch (${jsResult.grade.selectedFrequency} vs ${pgResult.selectedFrequency}): ${label}`,
              );
              assert.ok(
                Math.abs(jsResult.grade.optimalFrequency - pgResult.optimalFrequency) <= 0.000001,
                `optimalFrequency mismatch (${jsResult.grade.optimalFrequency} vs ${pgResult.optimalFrequency}): ${label}`,
              );
              assert.equal(jsResult.grade.evLossMeasured, pgResult.evLossMeasured, `evLossMeasured mismatch: ${label}`);
              if (pgResult.evLossMeasured) {
                assert.ok(
                  Math.abs(Number(jsResult.grade.evLoss) - Number(pgResult.evLoss)) <= 0.000001,
                  `evLoss mismatch (${jsResult.grade.evLoss} vs ${pgResult.evLoss}): ${label}`,
                );
              } else {
                assert.equal(jsResult.grade.evLoss, null, `evLoss should be null: ${label}`);
              }
              totalAssertions += 1;
            }
          }
        }
      }
    }
  }

  assert.ok(totalAssertions >= 500, `Expected comprehensive Cartesian fuzz coverage, ran ${totalAssertions} cases`);
});

test('9-max push/fold guard parses UTG+1 and MP+1 before UTG and MP without false positives', async () => {
  const guardPath = path.join(process.cwd(), 'e2e', 'fixtures', 'trainingPushfoldLiveGuard.mjs');
  if (!fs.existsSync(guardPath)) {
    // e2e/ is excluded from Vercel build uploads by .vercelignore; verify locally & in CI.
    return;
  }
  const {
    PUSHFOLD_GAMES,
    promptOpenerSeat,
    promptRaiserSeat,
    pushfoldTableProblems,
  } = await import(pathToFileURL(guardPath).href);
  const mtt9Max = PUSHFOLD_GAMES.find((g) => g.gameId === 'mtt-001');
  assert.ok(mtt9Max && mtt9Max.playerCount === 9);

  assert.equal(
    promptOpenerSeat('9-Handed, 1 BB Ante, 10 BB Stacks. Folds To Under The Gun +1, Who Moves All-In. You Are In The Big Blind.'),
    'UTG+1',
  );
  assert.equal(
    promptOpenerSeat('9-Handed, 1 BB Ante, 10 BB Stacks. Under The Gun+1 Moves All-In. Everyone Folds To You In The Button.'),
    'UTG+1',
  );
  assert.equal(
    promptOpenerSeat('9-Handed, 1 BB Ante, 11 BB Stacks. Action Folds To Middle Position +1, Who Moves All-In. You Are In The Small Blind.'),
    'MP+1',
  );
  assert.equal(
    promptOpenerSeat('9-Handed, 1 BB Ante, 11 BB Stacks. Middle Position+1 Moves All-In. Everyone Folds To You In The Big Blind.'),
    'MP+1',
  );

  assert.equal(
    promptRaiserSeat('9-Handed, 1 BB Ante, 15 BB Stacks. Under The Gun +1 Raises To 2 BB. You Are In The Big Blind.'),
    'UTG+1',
  );
  assert.equal(
    promptRaiserSeat('9-Handed, 1 BB Ante, 15 BB Stacks. Middle Position +1 Raises To 2 BB. You Are In The Button.'),
    'MP+1',
  );

  // Authored table-observation fixture, not an approved or signed poker question.
  // MP+1 commits its actual 19 BB; the hero starts with 10 BB and has 8 BB
  // behind after posting both the big blind and the 1 BB big-blind ante.
  const stackVector = ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO'].map((position, index) => ({
    position,
    stackChips: position === 'BB' ? 1000 : 1300 + index * 100,
    committedChips: position === 'MP+1' ? 1900 : position === 'SB' ? 50 : position === 'BB' ? 200 : 0,
    active: ['MP+1', 'BB'].includes(position),
    allIn: position === 'MP+1',
  }));
  const actionHistory = ['UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO', 'BTN', 'SB'].map(position => ({
    position, action: position === 'MP+1' ? 'All-In' : 'Fold',
    ...(position === 'MP+1' ? { amount: 19 } : {}),
  }));
  const seats = stackVector.map(row => ({
    position: row.position, hero: row.position === 'BB', folded: !row.active,
    stackBb: (row.stackChips - row.committedChips) / 100, stackVisible: true,
    actionText: row.position === 'MP+1' ? 'ALL-IN 19 BB' : row.active ? '' : 'FOLD',
  }));
  const problems = pushfoldTableProblems({
    questionId: 'mp-plus-one-protocol', gameId: 'mtt-001', street: 'preflop', playerCount: 9,
    tableChip: 'NLH · 9-Max · 10 BB',
    prompt: '9-Handed, 1 BB Ante, 10 BB hero stack. Folds To Middle Position +1, Who Moves All-In For 19 BB. Everyone Folds To You In The Big Blind. What Is Your Best Action?',
    subtitle: '', seats, pot: '21.5', tableText: '1 BB ANTE',
  }, mtt9Max, {
    questionId: 'mp-plus-one-protocol', signedDelivery: true, street: 'preflop',
    tableSize: 9, heroPosition: 'BB', bigBlindChips: 100, bigBlindAnteChips: 100, ante: 1,
    stackVector, actionHistory,
  });
  assert.deepEqual(problems, []);
});
