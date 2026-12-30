import { measuredActionFrequencies } from './decisionCoaching.mjs';
import { gradeRngAdherence, recordedRngFeedback } from './rngDecisionContract.mjs';
import { gradeSolverDecision } from './solverDecisionEvidence.js';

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
    evData: mix ? question.evData : null,
  }, selectedAnswer);
  const verdict = basis?.mode === 'rng-adherence'
    ? gradeRngAdherence(selectedAnswer, { id: basis.assignedAction })
    : grade;
  return {
    classification: verdict.classification,
    isCorrect: verdict.isCorrect,
    evLoss: grade.evLossMeasured ? grade.evLoss : null,
    frequencies: mix,
    frequencyGrade: basis ? { ...basis, isCorrect: verdict.isCorrect } : undefined,
  };
}
