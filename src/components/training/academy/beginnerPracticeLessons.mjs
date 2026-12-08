// Which lessons show a focused multi-round practice sequence from
// AcademyBeginnerPractice.jsx. Phase 1 keeps its course-level rule (course 1.1
// and course 1.3, where a lesson without a sequence renders nothing). Phase 3
// lists every lesson by id so a sequence never appears on a lesson that does
// not teach it. __tests__/academy-phase3-practice-sequences.test.mjs keeps this
// list equal to the Phase 3 sequences that exist.
export const PHASE3_PRACTICE_LESSON_IDS = Object.freeze([
  'lesson-3-1-1',
  'lesson-3-1-2',
  'lesson-3-2-2',
  'lesson-3-2-4',
  'lesson-3-2-5',
  'lesson-3-3-1',
  'lesson-3-3-3',
  'lesson-3-4-1',
  'lesson-3-4-2',
  'lesson-3-4-3',
]);

const PHASE3_SET = new Set(PHASE3_PRACTICE_LESSON_IDS);

export function lessonHasBeginnerPractice(lessonId) {
  const id = String(lessonId || '');
  return id.startsWith('lesson-1-1-') || id.startsWith('lesson-1-3-') || PHASE3_SET.has(id);
}
