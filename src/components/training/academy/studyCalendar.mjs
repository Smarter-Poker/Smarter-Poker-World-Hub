import { ACADEMY_PHASES, CAPSTONE_EXAM, getCourseById, getLessonsForDay } from '../../../content/academy/curriculum.js';

const finalDay = ACADEMY_PHASES.at(-1).dayRange[1];

// Both the interactive calendar and the printout follow the same lesson,
// course quiz, chapter exam and capstone order as academyCourseOrder.
export const studyDays = Array.from({ length: finalDay }, (_, index) => {
  const day = index + 1;
  const lessons = getLessonsForDay(day);
  const phase = ACADEMY_PHASES.find(p => day >= p.dayRange[0] && day <= p.dayRange[1]);
  const exams = lessons.flatMap(lesson => {
    const course = getCourseById(lesson.courseId);
    return course?.lessons.at(-1)?.id === lesson.id ? [{ id: course.id, title: `Course ${course.number} Quiz` }] : [];
  });
  if (day === phase.dayRange[1]) exams.push({ id: phase.examId, title: `Chapter ${phase.number} Quiz` });
  if (day === finalDay) exams.push({ id: CAPSTONE_EXAM.id, title: CAPSTONE_EXAM.title });
  return { day, lessons, exams, phase };
});

export function assessmentComplete(score) {
  return score?.passed === true && !score.pendingFinalization;
}

export function studyDayComplete({ lessons, exams }, completed, scores) {
  return (lessons.length > 0 || exams.length > 0) &&
    lessons.every(lesson => completed.has(lesson.id)) &&
    exams.every(exam => assessmentComplete(scores?.[exam.id]));
}
