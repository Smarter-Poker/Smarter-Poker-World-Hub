import { ACADEMY_PHASES, ALL_LESSONS } from '../../content/academy/curriculum.js';

export const CHAPTER_NAMES = ['Cards & Hands', 'Table Rules', 'Starting Hands', 'After The Flop', 'Table Decisions'];

export const SUPPORTED_LAB_OVERRIDES = Object.freeze({
  'plo-variant-trap': 'PLO 2-Card Trap & Bomb Pot Lab',
  'villain-story': '3-Street Villain Story Hand-Reading Lab',
});

function lessonHref(lesson) {
  return `/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}`;
}

export function courseContinuation({ signedIn, progress, guestProgress, lastVisited }) {
  const first = ALL_LESSONS[0];
  const unlocked = ACADEMY_PHASES.find(phase => phase.number === progress?.enrollment?.highestUnlockedPhase) || ACADEMY_PHASES[0];
  const credits = signedIn
    ? new Set(progress?.completedLessonIds || [])
    : new Set(ALL_LESSONS.filter(lesson => lesson.previewFree && guestProgress?.previewedLessons?.includes(lesson.id)).map(lesson => lesson.id));

  if (signedIn && (progress?.summary?.capstonePassed || progress?.enrollment?.graduatedAt)) {
    return { title: 'Poker Academy Complete', copy: `You passed the final quiz. Review the course from ${first.title} whenever you like.`, label: 'Review The Course', href: lessonHref(first) };
  }
  const chapterComplete = unlocked.courses.every(course => course.lessons.every(lesson => credits.has(lesson.id)));
  if (signedIn && chapterComplete && !progress?.bestScoresByTarget?.[unlocked.examId]?.passed) {
    return { title: `Chapter ${unlocked.number} Quiz`, copy: `You finished the lessons in ${CHAPTER_NAMES[unlocked.number - 1]}. Take the quiz to check what you remember.`, label: `Take Chapter ${unlocked.number} Quiz`, href: `/hub/training/academy/exam/${unlocked.examId}` };
  }
  if (signedIn && ALL_LESSONS.every(lesson => credits.has(lesson.id))) {
    return { title: 'Final Quiz', copy: `You finished all ${ALL_LESSONS.length} lessons. Take the final quiz to complete Poker Academy.`, label: 'Take The Final Quiz', href: '/hub/training/academy/exam/capstone' };
  }
  const lastRead = lastVisited?.tab === 'lab'
    ? ALL_LESSONS.find(item => item.id === lastVisited.lastReadLessonId)
    : ALL_LESSONS.find(item => item.id === lastVisited?.lessonId &&
      item.phaseId === lastVisited.phaseId && item.courseId === lastVisited.courseId);
  const last = lastRead && lastRead.phaseNumber <= unlocked.number &&
    (signedIn || lastRead.previewFree) && !credits.has(lastRead.id) ? lastRead : null;
  const lesson = last || ALL_LESSONS.find(item => item.phaseNumber <= unlocked.number && !credits.has(item.id)) || first;
  const href = lessonHref(lesson);
  if (!signedIn && !lesson.previewFree) {
    return { title: 'Continue Your Course', copy: `You finished the opening lessons. Sign in to save your progress and start ${lesson.title}.`, label: 'Sign In To Continue', href: `/auth/login?redirect=${encodeURIComponent(href)}` };
  }
  if (!last && lesson.id === first.id && !credits.size) {
    return { title: 'Learn Your First Hand', copy: 'Start with the cards in your hand. We’ll teach the rest one step at a time.', label: 'Start My First Lesson', lesson, isFirstLesson: true, href };
  }
  return { title: `Chapter ${lesson.phaseNumber} · ${CHAPTER_NAMES[lesson.phaseNumber - 1]}`, copy: last ? `Continue reading ${lesson.title}.` : `Your next lesson is ${lesson.title}.`, label: 'Continue Learning', lesson, isFirstLesson: false, href };
}
