import { ACADEMY_PHASES, CAPSTONE_EXAM, getLessonMetaById } from '../../content/academy/curriculum.js';

const units = [];
for (const phase of ACADEMY_PHASES) {
  for (const course of phase.courses) {
    for (const lesson of course.lessons) {
      units.push({ kind: 'lesson', id: lesson.id, title: lesson.title, phaseNumber: phase.number, lesson: getLessonMetaById(lesson.id),
        href: `/hub/training/academy/${phase.id}/${course.id}?lesson=${lesson.id}` });
    }
    units.push({ kind: 'course_quiz', id: course.id, title: `Course ${course.number} Quiz`, phaseNumber: phase.number,
      href: `/hub/training/academy/exam/${course.id}` });
  }
  units.push({ kind: 'phase_exam', id: phase.examId, title: `Chapter ${phase.number} Quiz`, phaseNumber: phase.number,
    href: `/hub/training/academy/exam/${phase.examId}` });
}
units.push({ kind: 'capstone', id: CAPSTONE_EXAM.id, title: 'Final Quiz', phaseNumber: ACADEMY_PHASES.length,
  href: `/hub/training/academy/exam/${CAPSTONE_EXAM.id}` });

export function academyCourseOrder(completedLessonIds = [], bestScoresByTarget = {}) {
  const completed = new Set(completedLessonIds || []);
  const passed = id => bestScoresByTarget?.[id]?.passed === true && !bestScoresByTarget[id].pendingFinalization;
  const next = units.find(unit => unit.kind === 'lesson' ? !completed.has(unit.id) : !passed(unit.id))
    || { kind: 'complete', id: 'complete', title: 'Poker Academy Complete', href: '/hub/poker-academy?tab=study' };
  const available = unit => unit && (unit.id === next.id || (unit.kind === 'lesson' ? completed.has(unit.id) : passed(unit.id)));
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
  };
}
