// Hand-authored page activities for the Poker Academy reader.
//
// One file per group, each a dependency-free module exporting
// AUTHORED_ACTIVITIES:
//   { '<lessonId>': { '<pageIndex>': { en: Activity, es: Activity } } }
// pageIndex is the 0-based index into buildLessonReaderPages(lesson) and only
// teaching pages carry one. Course 2 has no Spanish edition, so it holds en
// only. Activity:
//   { type: 'choice' | 'multi' | 'order' | 'truefalse' | 'scenario',
//     prompt, scenario?: { position, heroCards, board, villainCards, pot, toCall, stack, note },
//     options: [{ id, label, cards? }], answer: id | id[], explain, wrong?: { [id]: text } }
//
// teachingPageActivities.mjs uses an authored activity when one exists for
// the page and language, and the generated activity otherwise. The files are
// imported statically so they ship in the offline reader bundle.
// Validate them with: node scripts/academy-validate-activities.mjs

import { AUTHORED_ACTIVITIES as PHASE_1 } from './authored-phase-1.mjs';
import { AUTHORED_ACTIVITIES as PHASE_2 } from './authored-phase-2.mjs';
import { AUTHORED_ACTIVITIES as PHASE_3 } from './authored-phase-3.mjs';
import { AUTHORED_ACTIVITIES as PHASE_4 } from './authored-phase-4.mjs';
import { AUTHORED_ACTIVITIES as PHASE_5 } from './authored-phase-5.mjs';
import { AUTHORED_ACTIVITIES as COURSE_2 } from './authored-course-2.mjs';

export const AUTHORED_ACTIVITY_GROUPS = Object.freeze({
  'phase-1': PHASE_1 || {},
  'phase-2': PHASE_2 || {},
  'phase-3': PHASE_3 || {},
  'phase-4': PHASE_4 || {},
  'phase-5': PHASE_5 || {},
  'course-2': COURSE_2 || {},
});

export const AUTHORED_ACTIVITY_TYPES = Object.freeze(['choice', 'multi', 'order', 'truefalse', 'scenario']);

/** The group a lesson's authored activities live in, or null. */
export function authoredGroupFor(lessonId) {
  const id = String(lessonId || '');
  if (id.startsWith('lesson-c2-')) return 'course-2';
  const match = id.match(/^lesson-([1-5])-\d+-\d+$/);
  return match ? 'phase-' + match[1] : null;
}

/**
 * The authored activity for a page in a language, or null. Course 1 Spanish
 * uses only its own Spanish activity; Course 2 has no Spanish edition, so it
 * falls back to English.
 */
export function authoredActivityFor(lessonId, pageIndex, lang = 'en') {
  const group = authoredGroupFor(lessonId);
  if (!group) return null;
  const entry = AUTHORED_ACTIVITY_GROUPS[group]?.[lessonId]?.[String(pageIndex)];
  if (!entry || typeof entry !== 'object') return null;
  const language = lang === 'es' ? 'es' : 'en';
  if (entry[language]) return entry[language];
  return group === 'course-2' ? entry.en || null : null;
}
