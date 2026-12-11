/**
 * POKER ACADEMY: SIGNUP FUNNEL AND MOST CONFUSING PAGES (admin, 2026-12-10)
 * ===========================================================================
 * Server-only. Two owner views for /admin/academy-analytics, computed from
 * data the platform actually records:
 *
 * 1. Signup funnel. The cohort is every account created in the period
 *    (profiles.created_at). Each step counts cohort members who reached it:
 *      signed up -> started Lesson 1 -> finished Lesson 1
 *      -> finished Chapter 1 ... Chapter 5      (passed phase-N exam)
 *      -> finished Course 1                     (graduated_at, or a passed capstone)
 *      -> started Course 2                      (any lesson-c2-* progress row)
 *      -> finished Course 2                     (passed c2-final)
 *    Sources: academy_lesson_progress, academy_assessment_attempts (passed),
 *    academy_enrollments. Step conversion is this step over the step before;
 *    overall conversion is this step over signups. A learner can test out of a
 *    chapter, so a later step can exceed an earlier one; nothing is clamped.
 *
 * 2. Most confusing pages.
 *    a) Wrong answers: anonymous reader_answer telemetry (the FIRST answer to
 *       each reader page's question or activity, readerTelemetry.mjs) in the
 *       period, ranked by incorrect share. A page needs
 *       CONFUSING_MIN_ANSWERS answers before it ranks.
 *    b) Where learners stop: from academy_lesson_progress, a learner whose
 *       latest Academy row is older than STOP_AFTER_DAYS has stopped; the
 *       spot is that row's lesson and reader page (or the end of the lesson
 *       when the row is completed). Learners who finished the course that
 *       lesson belongs to are not stops. The rate is stops over learners who
 *       reached that page; a page needs CONFUSING_MIN_REACHED learners.
 *       Progress rows carry no history, so this view is all learners to date,
 *       not the selected period.
 * 3. Top questions by page: what learners asked through "Ask About This
 *    Page" in the period (academy_page_questions, no personal data), ranked
 *    by page, with each page's most asked questions and how many the tutor
 *    could not answer. A missing table or a failed read leaves this view
 *    empty with a warning; it never fails the rest of the report.
 * Horses do not sign up or study, and nothing here filters by is_horse.
 * ===========================================================================
 */

import { ACADEMY_PHASES, ALL_LESSONS, CAPSTONE_EXAM, getLessonMetaById } from '../../content/academy/curriculum.js';
import { COURSE2_FINAL_EXAM_ID, COURSE2_LESSONS, getCourse2LessonMeta, isCourse2LessonId } from '../../content/academy/course2/course2Curriculum.mjs';
import { readerTopics } from './readerCheckpoint.server.mjs';
import { course2ReaderPages } from './course2.server.mjs';
import { READER_ANSWER_EVENT, READER_PAGE_VIEW_EVENT, parseReaderResult } from './readerTelemetry.mjs';
import { buildTopQuestionsByPage } from './pageQuestionLog.server.mjs';

export const FIRST_LESSON_ID = ALL_LESSONS[0].id;
export const STOP_AFTER_DAYS = 7;
export const CONFUSING_MIN_ANSWERS = 10;
export const CONFUSING_MIN_REACHED = 5;
export const CONFUSING_LIMIT = 15;
export const FUNNEL_READ_SIZE = 1000;
export const FUNNEL_MAX_PAGES = 20;

const PHASE_EXAMS = ACADEMY_PHASES.map((phase) => ({ number: phase.number, examId: phase.examId }));
const FUNNEL_TARGETS = [...PHASE_EXAMS.map((p) => p.examId), CAPSTONE_EXAM.id, COURSE2_FINAL_EXAM_ID];

export const FUNNEL_STEP_DEFS = Object.freeze([
  { key: 'signed_up', label: 'Signed Up' },
  { key: 'started_lesson_1', label: 'Started Lesson 1' },
  { key: 'finished_lesson_1', label: 'Finished Lesson 1' },
  ...PHASE_EXAMS.map((p) => ({ key: `finished_chapter_${p.number}`, label: `Finished Chapter ${p.number}` })),
  { key: 'finished_course_1', label: 'Finished Course 1' },
  { key: 'started_course_2', label: 'Started Course 2' },
  { key: 'finished_course_2', label: 'Finished Course 2' },
]);

function pct(part, whole) {
  return whole > 0 ? Math.round((part / whole) * 1000) / 10 : 0;
}

function addTo(map, key, userId) {
  if (!map.has(key)) map.set(key, new Set());
  map.get(key).add(userId);
}

/**
 * Pure funnel from raw rows. `signupIds` is the cohort; rows for anyone else
 * are ignored.
 */
export function buildSignupFunnel({ signupIds = [], progressRows = [], passedAttempts = [], enrollments = [] } = {}) {
  const cohort = new Set((Array.isArray(signupIds) ? signupIds : []).filter((id) => typeof id === 'string' && id));
  const reached = new Map(FUNNEL_STEP_DEFS.map((step) => [step.key, new Set()]));
  for (const id of cohort) reached.get('signed_up').add(id);
  for (const row of Array.isArray(progressRows) ? progressRows : []) {
    const uid = row?.user_id;
    if (!cohort.has(uid) || typeof row.lesson_id !== 'string') continue;
    if (row.lesson_id === FIRST_LESSON_ID) {
      reached.get('started_lesson_1').add(uid);
      if (row.status === 'completed') reached.get('finished_lesson_1').add(uid);
    }
    if (isCourse2LessonId(row.lesson_id)) reached.get('started_course_2').add(uid);
  }
  for (const row of Array.isArray(passedAttempts) ? passedAttempts : []) {
    const uid = row?.user_id;
    if (!cohort.has(uid) || row.passed === false) continue;
    const phase = PHASE_EXAMS.find((p) => p.examId === row.target_id);
    if (phase) reached.get(`finished_chapter_${phase.number}`).add(uid);
    if (row.target_id === CAPSTONE_EXAM.id) reached.get('finished_course_1').add(uid);
    if (row.target_id === COURSE2_FINAL_EXAM_ID) reached.get('finished_course_2').add(uid);
  }
  for (const row of Array.isArray(enrollments) ? enrollments : []) {
    if (cohort.has(row?.user_id) && row.graduated_at) reached.get('finished_course_1').add(row.user_id);
  }
  const signups = cohort.size;
  let previous = signups;
  return FUNNEL_STEP_DEFS.map((step, index) => {
    const count = reached.get(step.key).size;
    const row = {
      order: index + 1,
      key: step.key,
      label: step.label,
      count,
      stepConversionPct: index === 0 ? 100 : pct(count, previous),
      overallConversionPct: index === 0 ? (signups > 0 ? 100 : 0) : pct(count, signups),
    };
    previous = count;
    return row;
  });
}

function lessonPages(lessonId) {
  try {
    const pages = isCourse2LessonId(lessonId) ? course2ReaderPages(lessonId) : readerTopics(lessonId);
    return Array.isArray(pages) ? pages : [];
  } catch {
    return [];
  }
}

function lessonOrder(lessonId) {
  const c1 = ALL_LESSONS.findIndex((l) => l.id === lessonId);
  if (c1 >= 0) return c1;
  const c2 = COURSE2_LESSONS.findIndex((l) => l.id === lessonId);
  return c2 >= 0 ? ALL_LESSONS.length + c2 : Number.MAX_SAFE_INTEGER;
}

/** Display fields for a (lesson, page); never answer keys. */
export function describeReaderPage(lessonId, page, { pagesFor = lessonPages } = {}) {
  const meta = isCourse2LessonId(lessonId) ? getCourse2LessonMeta(lessonId) : getLessonMetaById(lessonId);
  const pages = pagesFor(lessonId);
  const entry = Number.isInteger(page) && page >= 1 ? pages[page - 1] : null;
  return {
    lessonId,
    lessonTitle: meta?.title || lessonId,
    course: isCourse2LessonId(lessonId) ? 'Course 2' : 'Course 1',
    page,
    pageCount: pages.length || null,
    pageTitle: entry ? String(entry.topicHeading || entry.title || '').slice(0, 140) || null : null,
  };
}

/** Wrong-answer ranking from anonymous reader telemetry rows. */
export function buildWrongAnswerPages(events, { minAnswers = CONFUSING_MIN_ANSWERS, limit = CONFUSING_LIMIT, describe = describeReaderPage } = {}) {
  const byPage = new Map();
  for (const row of Array.isArray(events) ? events : []) {
    const type = String(row?.event_type || '');
    if (type !== READER_ANSWER_EVENT && type !== READER_PAGE_VIEW_EVENT) continue;
    const lessonId = typeof row.lesson_id === 'string' ? row.lesson_id : '';
    const parsed = parseReaderResult(row.result);
    if (!lessonId || !parsed) continue;
    const key = `${lessonId}\u0000${parsed.page}`;
    const entry = byPage.get(key) || { lessonId, page: parsed.page, views: 0, answers: 0, incorrect: 0 };
    if (type === READER_PAGE_VIEW_EVENT && parsed.outcome === 'view') entry.views += 1;
    if (type === READER_ANSWER_EVENT && parsed.outcome !== 'view') {
      entry.answers += 1;
      if (parsed.outcome === 'incorrect') entry.incorrect += 1;
    }
    byPage.set(key, entry);
  }
  const floor = Math.max(1, Math.floor(Number(minAnswers)) || 1);
  const all = [...byPage.values()];
  const ranked = all
    .filter((e) => e.answers >= floor)
    .map((e) => ({ ...describe(e.lessonId, e.page), views: e.views, answers: e.answers, incorrect: e.incorrect,
      wrongRatePct: pct(e.incorrect, e.answers) }))
    .sort((a, b) => b.wrongRatePct - a.wrongRatePct || b.incorrect - a.incorrect
      || lessonOrder(a.lessonId) - lessonOrder(b.lessonId) || a.page - b.page);
  return {
    pages: ranked.slice(0, Math.max(0, limit)),
    rankedCount: ranked.length,
    belowSampleCount: all.filter((e) => e.answers > 0 && e.answers < floor).length,
    totalAnswers: all.reduce((sum, e) => sum + e.answers, 0),
    minAnswers: floor,
  };
}

function rowTime(row) {
  const times = [row?.updated_at, row?.completed_at].map((t) => Date.parse(t || '')).filter(Number.isFinite);
  return times.length ? Math.max(...times) : NaN;
}

/**
 * Where learners stop, from progress rows. `finishedCourse1` and
 * `finishedCourse2` are user-id sets whose stops in that course do not count.
 */
export function buildStopPages(progressRows, {
  now = Date.now(),
  stopAfterDays = STOP_AFTER_DAYS,
  minReached = CONFUSING_MIN_REACHED,
  limit = CONFUSING_LIMIT,
  finishedCourse1 = new Set(),
  finishedCourse2 = new Set(),
  pagesFor = lessonPages,
  describe = (lessonId, page) => describeReaderPage(lessonId, page, { pagesFor }),
} = {}) {
  const pageCount = new Map();
  const countFor = (lessonId) => {
    if (!pageCount.has(lessonId)) pageCount.set(lessonId, Math.max(1, pagesFor(lessonId).length || 1));
    return pageCount.get(lessonId);
  };
  const reached = new Map();
  const latest = new Map();
  for (const row of Array.isArray(progressRows) ? progressRows : []) {
    const uid = row?.user_id;
    const lessonId = typeof row?.lesson_id === 'string' ? row.lesson_id : '';
    if (typeof uid !== 'string' || !uid || !lessonId) continue;
    const total = countFor(lessonId);
    const furthest = row.status === 'completed' ? total : Math.min(total, Math.max(1, Math.floor(Number(row.reader_page)) || 1));
    for (let page = 1; page <= furthest; page += 1) addTo(reached, `${lessonId}\u0000${page}\u00000`, uid);
    if (row.status === 'completed') addTo(reached, `${lessonId}\u0000${total}\u00001`, uid);
    const at = rowTime(row);
    const current = latest.get(uid);
    if (Number.isFinite(at) && (!current || at > current.at)) latest.set(uid, { at, lessonId, page: furthest, completed: row.status === 'completed' });
  }
  const cutoff = now - stopAfterDays * 86_400_000;
  const stops = new Map();
  let stoppedLearners = 0;
  for (const [uid, spot] of latest) {
    if (spot.at > cutoff) continue;
    // A completed row means the learner finished that lesson and never opened
    // the next one: the stop is "after the last page", a separate spot.
    const course2 = isCourse2LessonId(spot.lessonId);
    if (course2 ? finishedCourse2.has(uid) : finishedCourse1.has(uid)) continue;
    stoppedLearners += 1;
    addTo(stops, `${spot.lessonId}\u0000${spot.page}\u0000${spot.completed ? 1 : 0}`, uid);
  }
  const floor = Math.max(1, Math.floor(Number(minReached)) || 1);
  const all = [...stops.entries()].map(([key, users]) => {
    const [lessonId, page, end] = key.split('\u0000');
    return { lessonId, page: Number(page), endOfLesson: end === '1', stopped: users.size, reached: reached.get(key)?.size || users.size };
  });
  const ranked = all
    .filter((e) => e.reached >= floor)
    .map((e) => ({ ...describe(e.lessonId, e.page), stopped: e.stopped, reached: e.reached,
      endOfLesson: e.endOfLesson, stopRatePct: pct(e.stopped, e.reached) }))
    .sort((a, b) => b.stopRatePct - a.stopRatePct || b.stopped - a.stopped
      || lessonOrder(a.lessonId) - lessonOrder(b.lessonId) || a.page - b.page || Number(a.endOfLesson) - Number(b.endOfLesson));
  return {
    pages: ranked.slice(0, Math.max(0, limit)),
    rankedCount: ranked.length,
    belowSampleCount: all.filter((e) => e.reached < floor).length,
    stoppedLearners,
    learnersWithProgress: latest.size,
    stopAfterDays,
    minReached: floor,
  };
}

async function readPaged(build, pageSize = FUNNEL_READ_SIZE, maxPages = FUNNEL_MAX_PAGES) {
  const rows = [];
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const { data, error } = await build().range(from, from + pageSize - 1);
    if (error) return { rows, error, capped: false };
    const batch = Array.isArray(data) ? data : [];
    rows.push(...batch);
    if (batch.length < pageSize) return { rows, error: null, capped: false };
  }
  return { rows, error: null, capped: true };
}

/**
 * Loads both views with bounded, paged reads. Throws on a real database
 * error; the admin route reports it as a warning without failing the page.
 */
export async function loadAcademyFunnelReport(supabase, { cutoffIso, now = Date.now() } = {}) {
  const [signups, progress, attempts, enrollments, readerEvents] = await Promise.all([
    readPaged(() => supabase.from('profiles').select('id').gte('created_at', cutoffIso).order('id', { ascending: true })),
    readPaged(() => supabase.from('academy_lesson_progress')
      .select('user_id, lesson_id, status, reader_page, updated_at, completed_at').order('id', { ascending: true })),
    readPaged(() => supabase.from('academy_assessment_attempts')
      .select('user_id, target_id, passed').eq('passed', true)
      // in-list: bounded to the seven fixed funnel targets (five chapter quizzes, capstone, Course 2 final).
      .in('target_id', FUNNEL_TARGETS).order('id', { ascending: true })),
    readPaged(() => supabase.from('academy_enrollments').select('user_id, graduated_at').order('user_id', { ascending: true })),
    // Reader telemetry on its own read: the route's general event read stops
    // at 5,000 rows, and page views alone can fill that.
    readPaged(() => supabase.from('academy_funnel_events').select('event_type, lesson_id, result')
      // in-list: the two reader event types.
      .in('event_type', [READER_ANSWER_EVENT, READER_PAGE_VIEW_EVENT])
      .gte('created_at', cutoffIso).order('created_at', { ascending: false })),
  ]);
  const reads = [signups, progress, attempts, enrollments, readerEvents];
  for (const result of reads) if (result.error) throw result.error;
  // Read on its own so a missing or unreadable question log costs only its view.
  const pageQuestions = await readPaged(() => supabase.from('academy_page_questions')
    .select('lesson_id, page_index, question, answered')
    .gte('created_at', cutoffIso).order('created_at', { ascending: false }));
  const sampled = reads.some((r) => r.capped) || pageQuestions.capped;
  const finishedCourse1 = new Set(enrollments.rows.filter((r) => r.graduated_at).map((r) => r.user_id));
  const finishedCourse2 = new Set();
  for (const row of attempts.rows) {
    if (row.target_id === CAPSTONE_EXAM.id) finishedCourse1.add(row.user_id);
    if (row.target_id === COURSE2_FINAL_EXAM_ID) finishedCourse2.add(row.user_id);
  }
  return {
    sampled,
    funnel: {
      cohort: 'accounts created in the period',
      steps: buildSignupFunnel({
        signupIds: signups.rows.map((r) => r.id),
        progressRows: progress.rows,
        passedAttempts: attempts.rows,
        enrollments: enrollments.rows,
      }),
    },
    confusingPages: {
      wrongAnswers: buildWrongAnswerPages(readerEvents.rows),
      stops: buildStopPages(progress.rows, { now, finishedCourse1, finishedCourse2 }),
      topQuestions: {
        ...buildTopQuestionsByPage(pageQuestions.rows, { describe: describeReaderPage }),
        unavailable: pageQuestions.error ? 'question log could not be read' : null,
      },
    },
  };
}
