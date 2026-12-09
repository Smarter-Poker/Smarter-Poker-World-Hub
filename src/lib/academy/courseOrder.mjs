import { ACADEMY_PHASES, CAPSTONE_EXAM, getLessonMetaById } from '../../content/academy/curriculum.js';

const units = [];
for (const phase of ACADEMY_PHASES) {
  for (const course of phase.courses) {
    for (const lesson of course.lessons) {
      units.push({ kind: 'lesson', id: lesson.id, title: lesson.title, phaseNumber: phase.number, courseId: course.id, lesson: getLessonMetaById(lesson.id),
        href: `/hub/training/academy/${phase.id}/${course.id}?lesson=${lesson.id}` });
    }
    units.push({ kind: 'course_quiz', id: course.id, title: `Course ${course.number} Quiz`, phaseNumber: phase.number, courseId: course.id,
      href: `/hub/training/academy/exam/${course.id}` });
  }
  units.push({ kind: 'phase_exam', id: phase.examId, title: `Chapter ${phase.number} Quiz`, phaseNumber: phase.number,
    href: `/hub/training/academy/exam/${phase.examId}` });
}
units.push({ kind: 'capstone', id: CAPSTONE_EXAM.id, title: 'Final Quiz', phaseNumber: ACADEMY_PHASES.length,
  href: `/hub/training/academy/exam/${CAPSTONE_EXAM.id}` });

// A course test-out is the same official course quiz graded at a higher bar.
// It is offered only for the course the learner is reading now, so passing it
// skips exactly that course's lessons and never jumps past a quiz or exam.
export const ACADEMY_TESTOUT_PASS_PCT = 90;
export function academyTestOutHref(courseId) {
  return `/hub/training/academy/exam/${courseId}?mode=testout`;
}

export function academyCourseOrder(completedLessonIds = [], bestScoresByTarget = {}) {
  const completed = new Set(completedLessonIds || []);
  const passed = id => bestScoresByTarget?.[id]?.passed === true && !bestScoresByTarget[id].pendingFinalization;
  const next = units.find(unit => unit.kind === 'lesson' ? !completed.has(unit.id) : !passed(unit.id))
    || { kind: 'complete', id: 'complete', title: 'Poker Academy Complete', href: '/hub/poker-academy?tab=study' };
  const available = unit => unit && (unit.id === next.id || (unit.kind === 'lesson' ? completed.has(unit.id) : passed(unit.id)));
  function testOutStatus(courseId) {
    if (!units.some(unit => unit.kind === 'course_quiz' && unit.id === courseId)) return 'locked';
    if (passed(courseId)) return 'passed';
    return next.kind === 'lesson' && next.courseId === courseId ? 'eligible' : 'locked';
  }
  return {
    next,
    hasCompletedLesson: id => completed.has(id),
    previousUnit(id) {
      const index = units.findIndex(unit => unit.id === id);
      const previous = units[index - 1];
      return available(previous) ? previous : null;
    },
    nextAfter(id) {
      const index = units.findIndex(unit => unit.id === id);
      const following = index >= 0 && units[index + 1];
      return available(following) ? following : next;
    },
    canReadLesson: id => completed.has(id) || (next.kind === 'lesson' && next.id === id),
    canTakeAssessment: id => passed(id) || (next.kind !== 'complete' && next.kind !== 'lesson' && next.id === id),
    // 'eligible' while the learner's next unit is an unread lesson of this
    // course; 'passed' once its quiz or test-out is passed; otherwise 'locked'.
    testOutStatus,
    canTestOut: courseId => testOutStatus(courseId) === 'eligible',
  };
}
