/**
 * ZERO-TO-HERO POKER ACADEMY — UNIFIED LESSON CONTENT INDEX
 * ═══════════════════════════════════════════════════════════════════════════
 * Aggregates all 100 lessons across Phases 1 through 5 into a single
 * immutable lookup map. Plain JS, no JSX, safe to import from Next.js pages,
 * API routes, and Node law tests.
 *
 * PROVENANCE:
 *   Authored Poker Foundations Curriculum. Smarter.Poker is play-credit only
 *   with no real-money gambling. Progress is tracked with Mastery %, Badges,
 *   Streaks, Certificates, and Server-Awarded Diamonds.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { PHASE_1_LESSONS } from './phases/phase1.js';
import { PHASE_2_LESSONS } from './phases/phase2.js';
import { PHASE_3_LESSONS } from './phases/phase3.js';
import { PHASE_4_LESSONS } from './phases/phase4.js';
import { PHASE_5_LESSONS } from './phases/phase5.js';

export const ALL_LESSON_CONTENT = Object.freeze({
  ...PHASE_1_LESSONS,
  ...PHASE_2_LESSONS,
  ...PHASE_3_LESSONS,
  ...PHASE_4_LESSONS,
  ...PHASE_5_LESSONS,
});

export function getLessonContent(lessonId) {
  if (!lessonId || typeof lessonId !== 'string') return null;
  return ALL_LESSON_CONTENT[lessonId] || null;
}
