// The key an authored activity file uses for a lesson, and the public URL of
// that lesson's activity file. Kept apart from index.mjs so the reader can
// find a lesson's activities without bundling every authored file.
import { lessonIdForTopic, topicForLessonId } from '../lessonRegistry.mjs';

/** Course 1 is keyed by the lesson's permanent topic, Course 2 by its lesson id. */
export function authoredKeyFor(lessonId) {
  const id = String(lessonId || '');
  if (id.startsWith('lesson-c2-')) return id;
  return topicForLessonId(id) || null;
}

/** The lesson id an authored file key names, or null. */
export function lessonIdForAuthoredKey(key) {
  const text = String(key || '');
  if (text.startsWith('lesson-c2-')) return text;
  return lessonIdForTopic(text) || null;
}

/**
 * The authored group a lesson's activities are filed under, read from the
 * lesson id alone: Course 1 lessons by their phase, Course 2 as one group.
 * The reader uses it to ask for the lesson's activity file at once, before the
 * activity index (authoredActivityCards.mjs) has loaded; the index stays the
 * authority, and __tests__/academy-authored-activities.test.mjs proves the two
 * agree for every lesson.
 */
export function authoredGroupForLesson(lessonId) {
  const id = String(lessonId || '');
  if (id.startsWith('lesson-c2-')) return 'course-2';
  const match = /^lesson-([1-5])-\d+-\d+$/.exec(id);
  return match ? 'phase-' + match[1] : null;
}

export const AUTHORED_ACTIVITY_PATH = '/academy/activities/';

/** The same-origin JSON file holding one authored group (phase-1 .. phase-5, course-2). */
export function authoredActivityUrl(group) {
  return group && /^(?:phase-[1-5]|course-2)$/.test(group) ? AUTHORED_ACTIVITY_PATH + group + '.json' : null;
}
