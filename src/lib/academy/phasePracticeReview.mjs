/**
 * END-OF-PHASE PRACTICE SESSION REVIEW (pure, shared by the page and the server)
 * ===========================================================================
 * Grades the decisions a learner made in a Phase 1 to 4 practice session
 * against what that phase taught. The learner's record is only which action
 * they chose on which street of which hand: correctness, the lesson that
 * teaches the spot and the lesson link are always re-derived here from the
 * scripted pack (phasePracticePacks.js), never taken from the client.
 *
 * The Personal Assistant review analyses Club Arena hand histories; it only
 * receives a one-hand Felt Lab summary for lesson suggestions. These sessions
 * are therefore graded by the Academy's own scripted answers below.
 * ===========================================================================
 */

import {
  getPhasePracticeHands,
  isPhasePracticePackId,
  phasePracticePackIdFor,
  PHASE_PRACTICE_HAND_COUNT,
} from '../../components/training/academy/labs/phasePracticePacks.js';
import { lessonHrefForId, lessonSlotForId } from '../../content/academy/lessonRegistry.mjs';
import { getLessonMetaById } from '../../content/academy/curriculum.js';

export const PHASE_PRACTICE_ACTIONS = Object.freeze(['fold', 'check', 'call', 'bet', 'raise']);
const STREETS = ['preflop', 'flop', 'turn', 'river'];
const MAX_DECISIONS = 200;

/**
 * Keeps only well-formed records that name a real decision in the session:
 * { handId, street, action }. The first record for a hand and street wins,
 * so a replayed hand cannot change a graded answer.
 */
export function normalizePhasePracticeDecisions(packId, rawDecisions) {
  if (!isPhasePracticePackId(packId) || !Array.isArray(rawDecisions)) return [];
  const hands = new Map(getPhasePracticeHands(packId).map((hand) => [hand.id, hand]));
  const seen = new Set();
  const out = [];
  for (const raw of rawDecisions.slice(0, MAX_DECISIONS)) {
    if (!raw || typeof raw !== 'object') continue;
    const handId = typeof raw.handId === 'string' ? raw.handId : '';
    const street = typeof raw.street === 'string' ? raw.street : '';
    const action = typeof raw.action === 'string' ? raw.action.toLowerCase() : '';
    const hand = hands.get(handId);
    if (!hand || !STREETS.includes(street) || !hand.streets[street]) continue;
    if (!PHASE_PRACTICE_ACTIONS.includes(action)) continue;
    const key = `${handId}|${street}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ handId, street, action });
  }
  return out;
}

function lessonLink(lessonId) {
  const meta = getLessonMetaById(lessonId);
  const slot = lessonSlotForId(lessonId);
  return {
    lessonId,
    lessonTitle: meta?.title || 'Review This Lesson',
    courseNumber: meta?.courseNumber || null,
    lessonHref: lessonHrefForId(lessonId),
    phaseId: slot?.phaseId || null,
  };
}

/**
 * Grades a session. Returns per-decision results in play order, the score, the
 * hands played, and the mistakes grouped by the lesson that teaches them.
 */
export function gradePhasePracticeSession(packId, rawDecisions) {
  const decisions = normalizePhasePracticeDecisions(packId, rawDecisions);
  const hands = new Map(getPhasePracticeHands(packId).map((hand) => [hand.id, hand]));
  const results = decisions.map(({ handId, street, action }) => {
    const hand = hands.get(handId);
    const cfg = hand.streets[street];
    return {
      handId,
      handTitle: hand.title,
      street,
      action,
      goodActions: [...cfg.goodActions],
      isCorrect: cfg.goodActions.includes(action),
      feedback: cfg.goodActions.includes(action) ? cfg.feedbackGood : cfg.feedbackBad,
      ...lessonLink(cfg.lessonId),
    };
  });
  const correctCount = results.filter((r) => r.isCorrect).length;
  const totalCount = results.length;
  const byLesson = new Map();
  for (const r of results) {
    if (r.isCorrect) continue;
    const entry = byLesson.get(r.lessonId) || {
      lessonId: r.lessonId,
      lessonTitle: r.lessonTitle,
      courseNumber: r.courseNumber,
      lessonHref: r.lessonHref,
      missCount: 0,
      handIds: [],
    };
    entry.missCount += 1;
    if (!entry.handIds.includes(r.handId)) entry.handIds.push(r.handId);
    byLesson.set(r.lessonId, entry);
  }
  return {
    packId,
    phase: Number(String(packId).slice(-1)) || null,
    handsPlayed: new Set(results.map((r) => r.handId)).size,
    handsInSession: PHASE_PRACTICE_HAND_COUNT,
    correctCount,
    totalCount,
    scorePct: totalCount > 0 ? Math.round((correctCount / totalCount) * 100) : 0,
    results,
    mistakesByLesson: [...byLesson.values()].sort((a, b) => b.missCount - a.missCount),
  };
}

/** The Felt Lab link that starts a phase session, or null for a phase without one. */
export function phasePracticeSessionHref(phase) {
  const packId = phasePracticePackIdFor(phase);
  return packId ? `/hub/training/academy/felt-lab?session=${packId}` : null;
}
