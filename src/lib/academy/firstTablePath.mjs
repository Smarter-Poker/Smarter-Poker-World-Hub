import { getLessonMetaById } from '../../content/academy/curriculum.js';
import { requireLessonIdForTopic } from '../../content/academy/lessonRegistry.mjs';

export const FIRST_TABLE_HOME = '/hub/poker-academy#first-table';
// The first-table path, in path order. Each step names its lesson by topic
// (lessonRegistry.mjs), so it follows the lesson to any slot.
export const FIRST_TABLE_SKILLS = Object.freeze([
  { id: requireLessonIdForTopic('find-button-and-blinds'), label: 'Find the dealer button and blinds' },
  { id: requireLessonIdForTopic('whose-turn-is-it'), label: 'Know when it is your turn' },
  { id: requireLessonIdForTopic('the-five-actions'), label: 'Choose a legal action' },
  { id: requireLessonIdForTopic('follow-the-deal'), label: 'Follow the community cards' },
  { id: requireLessonIdForTopic('best-five-cards'), label: 'Identify the winning hand' },
]);

export function firstTableLessonHref(id) {
  const lesson = getLessonMetaById(id);
  if (!FIRST_TABLE_SKILLS.some(skill => skill.id === id) || !lesson) return FIRST_TABLE_HOME;
  return `/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}&path=first-table`;
}

export function firstTableFreePlayHref(id = FIRST_TABLE_SKILLS.at(-1).id) {
  const skill = FIRST_TABLE_SKILLS.find(candidate => candidate.id === id) || FIRST_TABLE_SKILLS.at(-1);
  return `/hub/training/academy/felt-lab?path=first-table&mode=free&lesson=${skill.id}`;
}

export function firstTableProgress(completedLessonIds = []) {
  const completed = new Set(completedLessonIds);
  const saved = FIRST_TABLE_SKILLS.filter(skill => completed.has(skill.id));
  const next = FIRST_TABLE_SKILLS.find(skill => !completed.has(skill.id));
  return { saved, next, finished: !next };
}
