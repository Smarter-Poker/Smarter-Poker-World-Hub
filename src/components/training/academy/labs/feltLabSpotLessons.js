/**
 * Lessons that have a matching hand in the Felt Lab practice packs.
 * Kept apart from the pack data so a lesson page can offer the link
 * without downloading the hands. A test keeps this list equal to the
 * keys of LESSON_SPOT_MAP in feltLabPracticePacks.js.
 */
export const FELT_LAB_SPOT_LESSON_IDS = Object.freeze([
  'lesson-1-4-1',
  'lesson-1-4-4',
  'lesson-2-1-2',
  'lesson-2-2-1',
  'lesson-2-2-2',
  'lesson-2-2-3',
  'lesson-2-3-1',
  'lesson-2-3-3',
  'lesson-2-4-3',
  'lesson-2-4-4',
  'lesson-3-1-4',
  'lesson-3-2-1',
  'lesson-3-4-1',
  'lesson-3-4-4',
  'lesson-4-2-5',
  'lesson-4-4-1',
  'lesson-5-2-2',
  'lesson-5-2-3',
  'lesson-5-2-4',
  'lesson-5-4-5',
]);

export function lessonHasFeltSpot(lessonId) {
  return FELT_LAB_SPOT_LESSON_IDS.includes(String(lessonId || '').trim().toLowerCase());
}
