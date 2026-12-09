/**
 * End-of-phase table hand-off (Phases 1 to 4 to a Felt Lab practice session,
 * Phase 5 to Club Arena graduation). Pure and dependency-free, so the Felt Lab
 * page and the exam runner can read it without loading the Academy device
 * preferences that graduationHandoff.mjs needs. graduationHandoff.mjs
 * re-exports everything here.
 */

// ============================================================================
// END-OF-PHASE TABLE HAND-OFF (Phases 1 to 4)
// Every phase now ends at a table. Phases 1 to 4 hand off to a 20-hand practice
// session at the Felt Lab practice table (play credits, practice opponents);
// Phase 5 keeps the Club Arena First 20 Hands graduation hand-off above.
// ============================================================================

export const PHASE_PRACTICE_SESSION_HANDS = 20;
export const FELT_LAB_PRACTICE_PATH = '/hub/training/academy/felt-lab';

/** The Felt Lab URL for a phase's practice session, or null when the phase has none (Phase 5). */
export function buildPhasePracticeSessionHref(phase) {
  const match = /^(?:phase-)?([1-4])$/.exec(String(phase ?? '').trim());
  return match ? `${FELT_LAB_PRACTICE_PATH}?session=phase-${match[1]}` : null;
}

/** Where a phase hands the learner to a table: a practice session (1 to 4) or graduation (5). */
export function phaseTableHandoff(phase) {
  const match = /^(?:phase-)?([1-5])$/.exec(String(phase ?? '').trim());
  if (!match) return null;
  const number = Number(match[1]);
  if (number === 5) {
    return { phase: 5, kind: 'graduation', hands: 20, label: 'Play Your First 20 Hands In Club Arena', href: null };
  }
  return {
    phase: number,
    kind: 'practice',
    hands: PHASE_PRACTICE_SESSION_HANDS,
    label: 'Play 20 Practice Hands',
    href: buildPhasePracticeSessionHref(number),
  };
}

/**
 * The call to action shown on an exam result screen: only after a PASSED
 * phase exam for Phases 1 to 4. Course quizzes, failed attempts, the Phase 5
 * exam and the final exam (which has the graduation card) get none.
 */
export function phaseExamPracticeCta({ assessmentType, targetId, passed } = {}) {
  if (assessmentType !== 'phase_exam' || passed !== true) return null;
  const handoff = phaseTableHandoff(targetId);
  return handoff?.kind === 'practice' ? handoff : null;
}
