import { measuredActionFrequencies } from './decisionCoaching.mjs';
import { gradeRngAdherence, recordedRngFeedback } from './rngDecisionContract.mjs';
import { gradeSolverDecision } from './solverDecisionEvidence.js';
import { roundMeasuredEvLoss } from './cacheTruthContract.mjs';

// Match the sealed policy's EV comparison. Frequency determines acceptance,
// but a less frequent action can have the highest measured return.
function measuredLoss({ options, evData }, selected) {
  if (evData?.actionEVsMeasured !== true && evData?.quality !== 'SOLVER_EXACT_ACTION_EV') return null;
  const map = evData.actionEVs ?? evData.action_evs ?? evData.evByAction;
  if (!map || typeof map !== 'object' || Array.isArray(map)) return null;
  const entries = Object.entries(map);
  if (entries.length !== options.length) return null;
  const values = new Map();
  for (const [id, value] of entries) {
    if ((typeof value !== 'number' && !(typeof value === 'string' && value.trim())) || !Number.isFinite(Number(value))) return null;
    values.set(id.toUpperCase(), Number(value));
  }
  const ids = new Set(options.map(option => option?.id?.toUpperCase?.()));
  if (ids.size !== entries.length || [...ids].some(id => !values.has(id))) return null;
  return roundMeasuredEvLoss(Math.max(...values.values()), values.get(selected.toUpperCase()));
}

// Only a previously revealed question may be practiced. This projection never
// changes the saved answer, a score, or the original receipt.
export function practiceDecision(question, selectedAnswer) {
  const offered = id => typeof id === 'string' && question?.options?.some(option => option.id === id);
  if (!offered(question?.correctAnswer) || !offered(selectedAnswer)) return null;

  const basis = question.frequencyGrade;
  const verified = question.solverVerified === true;
  const mix = measuredActionFrequencies(question, verified);
  if (basis && (!verified || !mix || typeof basis.isCorrect !== 'boolean')) return null;
  if (basis?.mode === 'rng-adherence') {
    if (!recordedRngFeedback(question)) return null;
  } else if (basis && basis.mode !== 'solver-decision') return null;

  // Never borrow another decision's frequencies or interpret a correct answer
  // as zero BB lost. Only exact action EVs carry measurement authority.
  const grade = gradeSolverDecision({
    correctAnswer: question.correctAnswer,
    gtoFrequencies: mix,
  }, selectedAnswer);
  const verdict = basis?.mode === 'rng-adherence'
    ? gradeRngAdherence(selectedAnswer, { id: basis.assignedAction })
    : grade;
  return {
    classification: verdict.classification,
    isCorrect: verdict.isCorrect,
    evLoss: mix ? measuredLoss(question, selectedAnswer) : null,
    frequencies: mix,
    frequencyGrade: basis ? { ...basis, isCorrect: verdict.isCorrect } : undefined,
  };
}
