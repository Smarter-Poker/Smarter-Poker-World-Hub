import { gradeSolverDecision } from './solverDecisionEvidence.js';
import {
  applyDifficultyToQuestion,
  normalizeTrainingDifficultyMode,
} from './difficultyQuestionContract.mjs';
import {
  gradeRngAdherence,
  normalizeRngMode,
  resolveRngTarget,
} from './rngDecisionContract.mjs';

export class TrainingAnswerContractError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'TrainingAnswerContractError';
    this.code = code;
  }
}

function sameId(left, right) {
  return String(left || '').toLowerCase() === String(right || '').toLowerCase();
}

/**
 * Grade exactly the question shape that the selected difficulty serves.
 * Browser-supplied correctness, classification and RNG targets are never
 * authoritative: the API derives all three from its sealed canonical row.
 */
export function gradeTrainingAnswer({
  canonicalQuestion,
  selectedAnswer,
  difficultyMode,
  rng = null,
}) {
  if (!canonicalQuestion || typeof canonicalQuestion !== 'object' || Array.isArray(canonicalQuestion)) {
    throw new TrainingAnswerContractError(
      'A canonical question object is required for grading.',
      'TRAINING_QUESTION_INVALID',
    );
  }
  const normalizedDifficulty = normalizeTrainingDifficultyMode(difficultyMode);
  const servedQuestion = applyDifficultyToQuestion(canonicalQuestion, normalizedDifficulty);
  const selectedOption = (servedQuestion?.options || []).find((option) => (
    sameId(option?.id ?? option, selectedAnswer)
  ));
  if (!selectedOption) {
    throw new TrainingAnswerContractError(
      'The selected answer is not part of the server-canonical question.',
      'TRAINING_ANSWER_NOT_CANONICAL',
    );
  }

  if (servedQuestion?.gtoFrequencies && typeof servedQuestion.gtoFrequencies === 'object') {
    for (const [key, rawVal] of Object.entries(servedQuestion.gtoFrequencies)) {
      const numeric = typeof rawVal === 'number' ? rawVal : Number(rawVal);
      if (rawVal === null || rawVal === '' || !Number.isFinite(numeric) || numeric < 0 || numeric > 100) {
        throw new TrainingAnswerContractError(
          `Canonical frequency for action "${key}" is non-finite or out of bounds.`,
          'TRAINING_FREQUENCIES_INVALID',
        );
      }
    }
  }

  const canonicalGrade = gradeSolverDecision(servedQuestion, String(selectedAnswer));
  if (
    canonicalGrade?.evLoss !== null
    && canonicalGrade?.evLoss !== undefined
    && (!Number.isFinite(canonicalGrade.evLoss) || canonicalGrade.evLoss < 0)
  ) {
    throw new TrainingAnswerContractError(
      'Computed EV loss must be a non-negative finite number.',
      'TRAINING_EV_LOSS_INVALID',
    );
  }
  if (
    canonicalGrade?.evLossMeasured === true
    && (canonicalGrade.evLoss === null || !Number.isFinite(canonicalGrade.evLoss) || canonicalGrade.evLoss < 0)
  ) {
    throw new TrainingAnswerContractError(
      'Measured EV loss must be a non-negative finite number.',
      'TRAINING_EV_LOSS_INVALID',
    );
  }
  for (const field of ['selectedFrequency', 'optimalFrequency']) {
    const val = canonicalGrade?.[field];
    if (val !== null && val !== undefined && (!Number.isFinite(val) || val < 0 || val > 100)) {
      throw new TrainingAnswerContractError(
        `Computed ${field} must be within [0, 100].`,
        'TRAINING_FREQUENCIES_INVALID',
      );
    }
  }
  let effectiveGrade = canonicalGrade;
  let rngEvidence = null;

  if (rng && typeof rng === 'object') {
    if (canonicalGrade.solverVerified !== true) {
      throw new TrainingAnswerContractError(
        'Randomizer grading requires a provenance-verified solver distribution.',
        'TRAINING_RNG_REQUIRES_VERIFIED_SOLVER',
      );
    }
    const roll = Number(rng.roll);
    const mode = normalizeRngMode(rng.mode);
    if (!Number.isInteger(roll) || roll < 1 || roll > 100 || !mode) {
      throw new TrainingAnswerContractError(
        'Randomizer evidence must include a roll from 1 to 100 and a valid mode.',
        'TRAINING_RNG_INVALID',
      );
    }
    const target = resolveRngTarget(
      servedQuestion.options,
      servedQuestion.gtoFrequencies,
      roll,
      mode,
    );
    if (!target) {
      throw new TrainingAnswerContractError(
        'Randomizer roll does not resolve to a server-derived solver band.',
        'TRAINING_RNG_TARGET_UNAVAILABLE',
      );
    }
    const adherence = gradeRngAdherence(selectedAnswer, target);
    effectiveGrade = {
      ...canonicalGrade,
      isCorrect: adherence.isCorrect,
      classification: adherence.classification,
    };
    rngEvidence = {
      roll,
      mode,
      targetActionId: target.id,
      targetActionText: target.text,
    };
  }

  return {
    servedQuestion,
    difficultyMode: normalizedDifficulty,
    difficultyMembers: servedQuestion?._difficultyMembers || null,
    gradeMode: rngEvidence ? 'rng-adherence' : 'solver-decision',
    grade: effectiveGrade,
    canonicalSolverGrade: canonicalGrade,
    rng: rngEvidence,
  };
}

const CONFIDENCE_LABEL_MAP = Object.freeze({
  low: 25,
  medium: 60,
  high: 90,
});

/**
 * Derive an educational severity tier from a server-authoritative grade without
 * mutating the canonical classification or fabricating EV when unmeasured.
 * Valid mixed strategies (>= 5% solver frequency) are never penalized.
 */
export function classifyDecisionSeverityTier(grade) {
  if (!grade || typeof grade !== 'object') {
    return {
      code: 'UNVERIFIED',
      label: 'Unverified',
      penalized: false,
      mixedStrategyValid: false,
      basis: 'unavailable',
    };
  }
  const isCorrect = Boolean(grade.isCorrect);
  if (grade.solverVerified !== true) {
    return {
      code: 'UNVERIFIED',
      label: isCorrect ? 'Correct Key' : 'Incorrect Key',
      penalized: !isCorrect,
      mixedStrategyValid: false,
      basis: 'authored_key',
    };
  }

  const cls = String(grade.classification || '').toLowerCase();
  const selFreq = Number.isFinite(Number(grade.selectedFrequency)) && grade.selectedFrequency !== null
    ? Number(grade.selectedFrequency)
    : null;
  const optFreq = Number.isFinite(Number(grade.optimalFrequency)) && grade.optimalFrequency !== null
    ? Number(grade.optimalFrequency)
    : null;
  const ev = grade.evLossMeasured === true && grade.evLoss !== null && Number.isFinite(Number(grade.evLoss))
    ? Math.max(0, Number(grade.evLoss))
    : null;
  const basis = ev !== null ? 'measured_ev_and_frequency' : 'frequency';

  if (cls === 'best' && (selFreq === null || optFreq === null || selFreq >= optFreq - 1e-6)) {
    return { code: 'OPTIMAL', label: 'Optimal', penalized: false, mixedStrategyValid: false, basis };
  }
  if ((cls === 'best' || cls === 'correct') && selFreq !== null && selFreq >= 5) {
    return { code: 'VALID_MIX', label: 'Valid Mix', penalized: false, mixedStrategyValid: true, basis };
  }
  if (ev !== null) {
    if (ev <= 0.05) {
      return { code: 'NEAR_OPTIMAL', label: 'Near Optimal', penalized: !isCorrect, mixedStrategyValid: false, basis: 'measured_ev' };
    }
    if (ev <= 0.25) {
      return { code: 'INACCURACY', label: 'Inaccuracy', penalized: true, mixedStrategyValid: false, basis: 'measured_ev' };
    }
    if (ev <= 0.75) {
      return { code: 'MISTAKE', label: 'Mistake', penalized: true, mixedStrategyValid: false, basis: 'measured_ev' };
    }
    return { code: 'BLUNDER', label: 'Blunder', penalized: true, mixedStrategyValid: false, basis: 'measured_ev' };
  }
  if (cls === 'best') {
    return { code: 'OPTIMAL', label: 'Optimal', penalized: false, mixedStrategyValid: false, basis: 'frequency' };
  }
  if (cls === 'correct') {
    return { code: 'VALID_MIX', label: 'Valid Mix', penalized: false, mixedStrategyValid: true, basis: 'frequency' };
  }
  if (cls === 'inaccuracy') {
    return { code: 'INACCURACY', label: 'Inaccuracy', penalized: true, mixedStrategyValid: false, basis: 'frequency' };
  }
  if (cls === 'wrong') {
    return { code: 'MISTAKE', label: 'Mistake', penalized: true, mixedStrategyValid: false, basis: 'frequency' };
  }
  if (cls === 'blunder') {
    return { code: 'BLUNDER', label: 'Blunder', penalized: true, mixedStrategyValid: false, basis: 'frequency' };
  }
  return { code: 'UNVERIFIED', label: 'Unverified', penalized: !isCorrect, mixedStrategyValid: false, basis: 'frequency' };
}

/**
 * Evaluate optional pre-answer player confidence calibration against the
 * server-authoritative correctness outcome (Brier score contribution).
 */
export function evaluateConfidenceCalibration({ confidencePct, isCorrect }) {
  if (confidencePct === null || confidencePct === undefined || confidencePct === '') return null;
  let parsed = null;
  if (typeof confidencePct === 'string') {
    const trimmed = confidencePct.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(CONFIDENCE_LABEL_MAP, trimmed)) {
      parsed = CONFIDENCE_LABEL_MAP[trimmed];
    } else if (trimmed !== '') {
      parsed = Number(trimmed);
    }
  } else if (typeof confidencePct === 'number') {
    parsed = confidencePct;
  }
  if (parsed === null || !Number.isFinite(parsed)) return null;

  const clampedPct = Math.max(0, Math.min(100, Math.round(parsed)));
  const probability = clampedPct / 100;
  const outcome = isCorrect ? 1 : 0;
  const brierScore = Number(((probability - outcome) ** 2).toFixed(4));

  let status = 'developing';
  let label = 'Developing Calibration';
  if (clampedPct >= 75 && !isCorrect) {
    status = 'overconfident_miss';
    label = 'Overconfident Miss';
  } else if (clampedPct <= 40 && isCorrect) {
    status = 'underconfident_hit';
    label = 'Underconfident Hit';
  } else if (brierScore <= 0.16) {
    status = 'well_calibrated';
    label = 'Well Calibrated';
  }

  return {
    confidencePct: clampedPct,
    isCorrect: Boolean(isCorrect),
    brierScore,
    status,
    label,
  };
}
