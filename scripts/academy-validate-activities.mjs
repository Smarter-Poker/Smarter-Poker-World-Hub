#!/usr/bin/env node
// Validates the hand-authored Poker Academy page activities
// (src/content/academy/activities/authored-*.mjs) and reports, per group,
// how many teaching pages still fall back to a generated activity.
//
//   node scripts/academy-validate-activities.mjs            all groups
//   node scripts/academy-validate-activities.mjs phase-3    one group
//
// Exits non-zero when any group has a problem.

import { ALL_LESSON_CONTENT } from '../src/content/academy/lessonsIndex.js';
import { COURSE2_LESSON_CONTENT } from '../src/content/academy/course2/course2Lessons.mjs';
import { buildLessonReaderPages } from '../src/components/training/academy/lessonReaderPages.mjs';
import { AUTHORED_ACTIVITY_GROUPS, authoredGroupFor, authoredKeyFor } from '../src/content/academy/activities/index.mjs';
import { validateAuthoredFile } from '../src/content/academy/activities/validateAuthored.mjs';

const lessonsById = { ...ALL_LESSON_CONTENT, ...COURSE2_LESSON_CONTENT };
const only = process.argv.slice(2).filter(arg => !arg.startsWith('-'));
const groups = Object.keys(AUTHORED_ACTIVITY_GROUPS).filter(group => !only.length || only.includes(group));
if (only.length && !groups.length) {
  console.error(`Unknown group ${only.join(', ')}. Groups: ${Object.keys(AUTHORED_ACTIVITY_GROUPS).join(', ')}`);
  process.exit(2);
}

let failed = false;
for (const group of groups) {
  const map = AUTHORED_ACTIVITY_GROUPS[group];
  const problems = validateAuthoredFile(map, lessonsById, { group });
  let teaching = 0;
  let authored = 0;
  for (const lesson of Object.values(lessonsById)) {
    if (authoredGroupFor(lesson.id) !== group) continue;
    buildLessonReaderPages(lesson).forEach((page, index) => {
      if (page.kind !== 'teaching') return;
      teaching++;
      if (map?.[authoredKeyFor(lesson.id)]?.[String(index)]?.en) authored++;
    });
  }
  const status = problems.length ? `${problems.length} problem${problems.length === 1 ? '' : 's'}` : 'valid';
  console.log(`authored-${group}.mjs: ${status}; ${authored} of ${teaching} teaching pages authored`);
  for (const problem of problems) console.log('  - ' + problem);
  if (problems.length) failed = true;
}
process.exit(failed ? 1 : 0);
