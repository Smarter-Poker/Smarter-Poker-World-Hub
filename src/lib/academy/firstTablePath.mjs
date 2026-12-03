import { getLessonMetaById } from '../../content/academy/curriculum.js';

export const FIRST_TABLE_HOME = '/hub/poker-academy#first-table';
export const FIRST_TABLE_SKILLS = Object.freeze([
  { id: 'lesson-1-3-1', label: 'Find the dealer button and blinds' },
  { id: 'lesson-1-4-2', label: 'Know when it is your turn' },
  { id: 'lesson-1-3-3', label: 'Choose a legal action' },
  { id: 'lesson-1-3-2', label: 'Follow the community cards' },
  { id: 'lesson-1-2-3', label: 'Identify the winning hand' },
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
