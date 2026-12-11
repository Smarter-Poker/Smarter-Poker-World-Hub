/**
 * COURSE 2 LESSON CONTENT, keyed by slot id ('lesson-c2-<unit>-<n>').
 * ===========================================================================
 * Each unit file holds its lesson text keyed by topic. This module places
 * every topic in the slot course2Curriculum.mjs gives it, in exactly the
 * lesson shape Course 1 uses (phases/phaseN.js after withTransferExamples):
 * id, phaseNumber, headline, summary, workedExample, durationMin, sections,
 * keyTakeaways, mythBuster, beginnerTrap, proTip, lingoSlugs, quickCheck,
 * transferExample, and optional actionLinks. phaseNumber is 6: Course 2
 * follows Course 1's five phases.
 *
 * Server and test import only: the reader receives one unit at a time from
 * /api/training/academy/course2, and only for graduates.
 * ===========================================================================
 */

import { COURSE2_LESSONS as COURSE2_LESSON_META } from './course2Curriculum.mjs';
import { UNIT_A_LESSONS } from './unitA.mjs';
import { UNIT_B_LESSONS } from './unitB.mjs';
import { UNIT_C_LESSONS } from './unitC.mjs';
import { UNIT_D_LESSONS } from './unitD.mjs';
import { COURSE_2_CHOICE_WHY } from '../choiceWhy/course2.mjs';
import { withOptionWhy } from '../choiceWhy/withOptionWhy.mjs';

export const COURSE2_PHASE_NUMBER = 6;

const BY_TOPIC = { ...UNIT_A_LESSONS, ...UNIT_B_LESSONS, ...UNIT_C_LESSONS, ...UNIT_D_LESSONS };

function place() {
  const topics = new Set(COURSE2_LESSON_META.map((meta) => meta.topic));
  for (const topic of Object.keys(BY_TOPIC)) {
    if (!topics.has(topic)) throw new Error(`course2Lessons: no slot for topic ${topic}`);
  }
  return Object.freeze(Object.fromEntries(COURSE2_LESSON_META.map((meta) => {
    const lesson = BY_TOPIC[meta.topic];
    if (!lesson) throw new Error(`course2Lessons: no lesson text for topic ${meta.topic}`);
    const { transferExample, ...rest } = lesson;
    const why = Object.hasOwn(COURSE_2_CHOICE_WHY, meta.topic) ? COURSE_2_CHOICE_WHY[meta.topic] : null;
    return [meta.id, Object.freeze({
      id: meta.id, phaseNumber: COURSE2_PHASE_NUMBER, ...rest,
      ...(rest.quickCheck ? { quickCheck: withOptionWhy(rest.quickCheck, why?.check) } : {}),
      transferExample: withOptionWhy(transferExample, why?.practice),
    })];
  })));
}

export const COURSE2_LESSON_CONTENT = place();

export function getCourse2LessonContent(lessonId) {
  return (typeof lessonId === 'string' && COURSE2_LESSON_CONTENT[lessonId]) || null;
}

/** The five lessons of one unit, keyed by slot id. */
export function course2UnitLessonMap(unitId) {
  return Object.fromEntries(COURSE2_LESSON_META.filter((meta) => meta.unitId === unitId)
    .map((meta) => [meta.id, COURSE2_LESSON_CONTENT[meta.id]]));
}
