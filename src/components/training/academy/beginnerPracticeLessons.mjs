// Which lessons show a focused multi-round practice sequence from
// AcademyBeginnerPractice.jsx, by lesson topic (lessonRegistry.mjs): the
// card, deal and action lessons, the chip, stack and format lessons, and the
// starting-hand chart, opening, facing-raise and math lessons. A sequence
// follows its topic to whatever slot the registry gives it.
// __tests__/academy-phase3-practice-sequences.test.mjs and
// __tests__/academy-lesson-registry.law.test.mjs keep this list equal to the
// sequences that exist.
import { lessonSlotForId, slotIdsForTopics, topicForLessonId } from '../../../content/academy/lessonRegistry.mjs';

export const BEGINNER_PRACTICE_TOPICS = Object.freeze([
  'meet-the-cards',
  'how-a-hand-is-won',
  'find-button-and-blinds',
  'follow-the-deal',
  'the-five-actions',
  'count-your-chips',
  'read-a-stack',
  'choose-a-game-format',
  'read-a-starting-hand-chart',
  'compare-starting-hands',
  'open-early-position',
  'open-late-position',
  'opening-size',
  'face-an-opening-raise',
  'defend-the-big-blind',
  'count-helpful-cards',
  'estimate-a-draw',
  'price-of-a-call',
]);

const TOPIC_SET = new Set(BEGINNER_PRACTICE_TOPICS);

export const BEGINNER_PRACTICE_LESSON_IDS = Object.freeze(slotIdsForTopics(BEGINNER_PRACTICE_TOPICS));

// The sequences currently taught in Phase 3 (chart, opening, facing-raise and
// math lessons), by slot id.
export const PHASE3_PRACTICE_LESSON_IDS = Object.freeze(
  BEGINNER_PRACTICE_LESSON_IDS.filter((id) => lessonSlotForId(id).phaseNumber === 3)
);

export function lessonHasBeginnerPractice(lessonId) {
  return TOPIC_SET.has(topicForLessonId(String(lessonId || '')));
}
