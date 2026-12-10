// LAW (COVERAGE): no Poker Academy teaching page falls back to a weak
// generated activity. Every teaching page in Course 1 (English and Spanish)
// and Course 2 (English) must resolve to something stronger than 'recall'
// ("which point did this page make") or 'figure' (spot the altered number).
//
// EXPECTED TO FAIL UNTIL THE AUTHORED ACTIVITY FILES LAND
// (src/content/academy/activities/authored-*.mjs). On 2026-12-10, with the
// six files still empty stubs, 1,601 pages resolve to recall or figure: 881
// English (720 Course 1, 161 Course 2) and 720 Spanish Course 1. The failure
// message lists the count per group. This file is deliberately not in
// the academy regression gate's test list until the count reaches zero.

import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { createSpanishLoader, lessonForCourseLang } from '../src/content/academy/es/loadSpanish.mjs';
import { lessonTeachingActivities } from '../src/components/training/academy/teachingPageActivities.mjs';
import { authoredGroupFor } from '../src/content/academy/activities/index.mjs';

const WEAK = new Set(['recall', 'figure']);

function weakPages(lessons, lang, tally) {
  for (const lesson of lessons) {
    const pages = buildLessonReaderPages(lesson);
    lessonTeachingActivities(pages, lesson.id, lang).forEach((activity, index) => {
      if (!activity || !WEAK.has(activity.kind)) return;
      const key = `${authoredGroupFor(lesson.id)} (${lang})`;
      tally[key] ||= [];
      tally[key].push(`${lesson.id} page ${index}`);
    });
  }
}

test('COVERAGE: no teaching page in Course 1 (en, es) or Course 2 (en) resolves to recall or figure', async () => {
  const loader = createSpanishLoader();
  const byTopic = {};
  for (const phase of [1, 2, 3, 4, 5]) Object.assign(byTopic, await loader.lessonsForPhase('phase-' + phase));
  const course1 = Object.values(ALL_LESSON_CONTENT);
  const tally = {};
  weakPages(course1, 'en', tally);
  weakPages(course1.map((lesson) => lessonForCourseLang(lesson, 'es', byTopic)), 'es', tally);
  weakPages(Object.values(COURSE2_LESSON_CONTENT), 'en', tally);
  const total = Object.values(tally).reduce((sum, list) => sum + list.length, 0);
  const english = Object.entries(tally).filter(([key]) => key.endsWith('(en)')).reduce((sum, [, list]) => sum + list.length, 0);
  const summary = Object.entries(tally).map(([key, list]) => `${key}: ${list.length} (first: ${list[0]})`).join('\n');
  console.log(`weak activity pages: ${total} total, ${english} English\n${summary}`);
  assert.equal(total, 0, `${total} teaching pages (${english} English) still resolve to recall or figure (0-based page index):\n${summary}`);
});
