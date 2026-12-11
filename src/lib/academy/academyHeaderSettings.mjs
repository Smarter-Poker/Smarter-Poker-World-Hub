/**
 * Poker Academy settings in the shared global header menu.
 * ===========================================================================
 * Pure, dependency-free helpers shared by the header menu
 * (src/components/training/academy/AcademyHeaderSettings.jsx), the course
 * language hook (useCourseLanguage.js), the preference store
 * (academyPrefs.js) and the offline reader manifest. This module must stay
 * light: the hamburger menu imports it on every world to decide whether the
 * Academy settings belong on the current page, so it never imports lesson
 * content, React or browser storage.
 *
 * Single source of truth: the saved Academy preferences
 * (`sp_academy_prefs_v1`: `courseLang`, `activeCourse`). An explicit
 * `?lang=en|es` in the address wins for that view, exactly as before, and the
 * course of a course-specific page wins over the saved course.
 * ===========================================================================
 */

export const ACADEMY_COURSE_IDS = Object.freeze(['course-1', 'course-2']);

export const ACADEMY_COURSES = Object.freeze([
  Object.freeze({ id: 'course-1', number: 1, href: '/hub/poker-academy' }),
  Object.freeze({ id: 'course-2', number: 2, href: '/hub/training/academy/course-2' }),
]);

const COURSE_LANGS = Object.freeze(['en', 'es']);

/**
 * Lesson text sizes, saved as `fontSize` in the Academy preferences. The
 * reader's own A- / A / A+ / A++ buttons offer all four; the header's Text
 * Size setting offers the three a new player needs (Standard, Large, Extra
 * Large). 'sm' stays valid for learners who chose it in the reader.
 */
export const ACADEMY_FONT_SIZES = Object.freeze(['sm', 'md', 'lg', 'xl']);
export const ACADEMY_TEXT_SIZE_CHOICES = Object.freeze(['md', 'lg', 'xl']);

export function normalizeFontSize(value) {
  const size = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return ACADEMY_FONT_SIZES.includes(size) ? size : null;
}

/** Every page that shows the Poker Academy shell. */
const ACADEMY_ROUTE = /^\/(?:hub\/poker-academy|hub\/training\/academy|learn\/roadmaps)(?:\/|$)/;
const COURSE_2_ROUTE = /^\/hub\/training\/academy\/course-2(?:\/|$)/;
// Course 1 is the 100 lesson Zero-To-Hero course: the Academy home, its five
// chapters (phase readers) and their quizzes and exams.
const COURSE_1_ROUTE = /^\/(?:hub\/poker-academy|hub\/training\/academy(?:\/phase-[1-5](?:\/[^/]+)?|\/exam\/[^/]+)?)\/?$/;

export function academyRoutePath(asPath) {
  if (typeof asPath !== 'string') return '';
  const path = asPath.split(/[?#]/, 1)[0] || '';
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

/** True only on Poker Academy pages: the header shows Academy settings there and nowhere else. */
export function isAcademyRoute(asPath) {
  return ACADEMY_ROUTE.test(academyRoutePath(asPath));
}

export function normalizeActiveCourse(value) {
  const id = typeof value === 'string' ? value.trim().toLowerCase() : '';
  return ACADEMY_COURSE_IDS.includes(id) ? id : null;
}

/** The course a page belongs to, or null for pages shared by both courses (glossary, roadmaps, labs). */
export function routeCourse(asPath) {
  const path = academyRoutePath(asPath);
  if (COURSE_2_ROUTE.test(path)) return 'course-2';
  if (COURSE_1_ROUTE.test(path)) return 'course-1';
  return null;
}

/** The course shown as selected: the page's own course, then the saved course, then Course 1. */
export function resolveActiveCourse(asPath, prefs) {
  return routeCourse(asPath) || normalizeActiveCourse(prefs?.activeCourse) || 'course-1';
}

export function academyCourseHref(courseId) {
  return ACADEMY_COURSES.find((course) => course.id === courseId)?.href || ACADEMY_COURSES[0].href;
}

/**
 * Where choosing a course in the header goes. Staying on a page that already
 * belongs to the chosen course keeps the learner's place (null: no navigation).
 */
export function courseSwitchHref(asPath, courseId) {
  const next = normalizeActiveCourse(courseId);
  if (!next) return null;
  return routeCourse(asPath) === next ? null : academyCourseHref(next);
}

/**
 * The address query after a course language change. Only an explicit
 * `?lang=` is rewritten, and every other key (dynamic route params, `lesson`,
 * `step`, `tab`) is kept, so the learner stays on the same lesson page.
 * Returns null when the address does not need to change.
 */
export function courseLangQueryRewrite(query, nextLang) {
  const lang = typeof nextLang === 'string' ? nextLang.trim().toLowerCase() : '';
  if (!COURSE_LANGS.includes(lang) || !query || typeof query !== 'object') return null;
  const raw = Array.isArray(query.lang) ? query.lang[0] : query.lang;
  const pinned = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (!COURSE_LANGS.includes(pinned) || pinned === lang) return null;
  return { ...query, lang };
}

const TEXT_SIZE_COPY = Object.freeze({
  textSize: 'Text Size',
  textSizeHint: 'Lesson Pages And Questions',
  textSizes: Object.freeze({ md: 'Standard', lg: 'Large', xl: 'Extra Large' }),
});

/** Header menu copy, in the course language. */
const COPY = Object.freeze({
  en: Object.freeze({
    section: 'Poker Academy Settings',
    language: 'Course Language',
    languageHint: 'Lessons, Practice And Quizzes',
    course: 'Course',
    courseName: (number) => `Course ${number}`,
    english: 'English',
    spanish: 'Español',
    ...TEXT_SIZE_COPY,
  }),
  es: Object.freeze({
    section: 'Ajustes De La Academia',
    language: 'Idioma Del Curso',
    languageHint: 'Lecciones, Práctica Y Cuestionarios',
    course: 'Curso',
    courseName: (number) => `Curso ${number}`,
    english: 'English',
    spanish: 'Español',
    // The Text Size labels are not translated yet: the Spanish menu shows
    // the English words until the Spanish edition adds them.
    ...TEXT_SIZE_COPY,
  }),
});

export function academyHeaderSettingsCopy(lang) {
  return lang === 'es' ? COPY.es : COPY.en;
}
