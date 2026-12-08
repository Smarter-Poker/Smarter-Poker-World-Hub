import { ALL_COURSES, ALL_LESSONS } from '../../content/academy/curriculum.js';

import { academyCourseOrder } from './courseOrder.mjs';
import { readerPageSuffix } from './readerPage.mjs';

export const CHAPTER_NAMES = ['Cards & Hands', 'Table Rules', 'Starting Hands', 'After The Flop', 'Table Decisions'];

export const SUPPORTED_LAB_OVERRIDES = Object.freeze({
  'plo-variant-trap': 'PLO 2-Card Trap & Bomb Pot Lab',
  'villain-story': '3-Street Villain Story Hand-Reading Lab',
});

export function lastPractice(visit) {
  if (visit?.tab !== 'lab') return null;
  const course = ALL_COURSES.find(item => item.id === visit.courseId && item.phaseId === visit.phaseId);
  if (!course?.labId) return null;
  const override = Object.hasOwn(SUPPORTED_LAB_OVERRIDES, visit.labId) ? visit.labId : '';
  return {
    title: SUPPORTED_LAB_OVERRIDES[override] || course.labTitle,
    href: `/hub/training/academy/${course.phaseId}/${course.id}?tab=lab${override ? '&lab=' + encodeURIComponent(override) : ''}`,
  };
}

function lessonHref(lesson) {
  return `/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}`;
}

export function courseContinuation({ signedIn, progress, guestProgress, lastVisited }) {
  const first = ALL_LESSONS[0];
  const credits = signedIn
    ? new Set(progress?.completedLessonIds || [])
    : new Set(ALL_LESSONS.filter(lesson => lesson.previewFree && guestProgress?.previewedLessons?.includes(lesson.id)).map(lesson => lesson.id));
  const { next } = academyCourseOrder(credits, signedIn ? progress?.bestScoresByTarget : {});
  if (next.kind === 'complete') {
    return { title: 'Poker Academy Complete', copy: 'You completed the lessons and passed the final quiz.', label: 'Review The Course', href: lessonHref(first) };
  }
  if (next.kind !== 'lesson') {
    return { title: next.title, copy: 'Your next step is ready.', label: next.kind === 'phase_exam' ? `Take Chapter ${next.phaseNumber} Quiz` : next.kind === 'capstone' ? 'Take The Final Quiz' : `Take ${next.title}`, href: next.href };
  }
  const lastRead = lastVisited?.tab === 'lab'
    ? ALL_LESSONS.find(item => item.id === lastVisited.lastReadLessonId)
    : ALL_LESSONS.find(item => item.id === lastVisited?.lessonId &&
      item.phaseId === lastVisited.phaseId && item.courseId === lastVisited.courseId);
  const lesson = next.lesson;
  const last = lastRead?.id === lesson.id ? lastRead : null;
  const lastPage = lastVisited?.tab === 'lab' ? lastVisited.lastReadPage : lastVisited?.readerPage;
  const earnedPage = signedIn ? Number(progress?.readerPages?.[lesson.id]) || 1 : 1;
  const href = lessonHref(lesson) + readerPageSuffix(last ? lastPage : earnedPage);
  if (!signedIn && !lesson.previewFree) {
    return { title: 'Continue Your Course', copy: `You finished the opening lessons. Sign in to save your progress and start ${lesson.title}.`, label: 'Sign In To Continue', href: `/auth/login?redirect=${encodeURIComponent(href)}` };
  }
  if (!last && earnedPage <= 1 && lesson.id === first.id && !credits.size) {
    return { title: 'Learn Your First Hand', copy: 'Start with the cards in your hand. We’ll teach the rest one step at a time.', label: 'Start My First Lesson', lesson, isFirstLesson: true, href };
  }
  return { title: `Chapter ${lesson.phaseNumber} · ${CHAPTER_NAMES[lesson.phaseNumber - 1]}`, copy: last ? `Continue reading ${lesson.title}.` : `Your next lesson is ${lesson.title}.`, label: 'Continue Learning', lesson, isFirstLesson: false, href };
}
