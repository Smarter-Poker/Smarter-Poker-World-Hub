/**
 * POKER ACADEMY SPACED REVIEW: THE SCHEDULE (pure, client-safe)
 * ===========================================================================
 * Every graded question a learner misses (course quiz, test-out, chapter quiz,
 * final quiz, warm-up) and every practice-table hand they misplay (the end of
 * chapter practice session, phasePracticeVault.server.mjs) is stored in
 * public.academy_review_queue, one row per question, with its Leitner box and
 * next_review_at. The grader (pages/api/training/academy/grade.js) moves the
 * row with nextLeitnerState() in academyEngine.server.js, which reads the
 * intervals below:
 *
 *   a miss                       -> box 1, back in 1 day
 *   correct from box 1           -> box 2, back in 7 days (a week later)
 *   correct from box 2           -> box 3, back in 21 days
 *   correct from box 3           -> box 4, back in 60 days
 *   correct from box 4           -> mastered, leaves the queue
 *   a miss at any box            -> box 1 again, back in 1 day
 *
 * summarizeReviewSchedule() turns the learner's rows into what the Academy
 * home Review queue shows: due now, due tomorrow, due this week, later, and
 * mastered, with one line per lesson. It never reads the clock itself.
 * ===========================================================================
 */

export const REVIEW_INTERVAL_DAYS = Object.freeze({
  1: 1,
  2: 7,
  3: 21,
  4: 60,
});

const DAY_MS = 86_400_000;

/** "Back In 1 Day", "Back In 1 Week" ... for a box number. */
export function reviewIntervalLabel(box) {
  const safe = Math.min(4, Math.max(1, Number(box) || 1));
  const days = REVIEW_INTERVAL_DAYS[safe];
  if (days === 1) return '1 Day';
  if (days % 7 === 0 && days < 60) return days === 7 ? '1 Week' : `${days / 7} Weeks`;
  if (days === 60) return '2 Months';
  return `${days} Days`;
}

function timeOf(value) {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

/**
 * @param {object[]} rows academy_review_queue rows: question_id,
 *   review_lesson_id, leitner_box, miss_count, next_review_at, mastered_at
 * @param {object} options
 *   now        Date
 *   lessonInfo (lessonId) => { title, href } | null, supplied by the caller
 *              so this module never loads the curriculum.
 *   maxLessons most lesson lines to return (default 6)
 */
export function summarizeReviewSchedule(rows, { now = new Date(), lessonInfo = () => null, maxLessons = 6 } = {}) {
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const tomorrowEnd = nowMs + DAY_MS;
  const weekEnd = nowMs + 7 * DAY_MS;
  const counts = { dueNow: 0, dueTomorrow: 0, dueThisWeek: 0, later: 0, mastered: 0 };
  const byLesson = new Map();
  let nextDueAt = null;
  const seen = new Set();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;
    const id = typeof row.question_id === 'string' ? row.question_id : null;
    if (id) {
      if (seen.has(id)) continue;
      seen.add(id);
    }
    if (row.mastered_at) { counts.mastered += 1; continue; }
    // A row with no date was written before next_review_at was required: due.
    const dueMs = row.next_review_at ? timeOf(row.next_review_at) : nowMs;
    if (dueMs === null) continue;
    let bucket;
    if (dueMs <= nowMs) bucket = 'dueNow';
    else if (dueMs <= tomorrowEnd) bucket = 'dueTomorrow';
    else if (dueMs <= weekEnd) bucket = 'dueThisWeek';
    else bucket = 'later';
    counts[bucket] += 1;
    if (dueMs > nowMs && (nextDueAt === null || dueMs < nextDueAt)) nextDueAt = dueMs;

    const lessonId = typeof row.review_lesson_id === 'string' && row.review_lesson_id ? row.review_lesson_id : null;
    const key = lessonId || 'unlinked';
    const line = byLesson.get(key) || { lessonId, dueNow: 0, upcoming: 0, nextDueAt: null, box: 4, missCount: 0 };
    if (bucket === 'dueNow') line.dueNow += 1;
    else line.upcoming += 1;
    if (line.nextDueAt === null || dueMs < line.nextDueAt) line.nextDueAt = dueMs;
    line.box = Math.min(line.box, Math.min(4, Math.max(1, Number(row.leitner_box) || 1)));
    line.missCount += Math.max(0, Number(row.miss_count) || 0);
    byLesson.set(key, line);
  }
  const lessons = [...byLesson.values()]
    .sort((a, b) => (b.dueNow - a.dueNow) || (a.nextDueAt - b.nextDueAt) || (b.missCount - a.missCount))
    .slice(0, Math.max(0, maxLessons))
    .map((line) => {
      const info = line.lessonId ? lessonInfo(line.lessonId) : null;
      return {
        lessonId: line.lessonId,
        title: info?.title || 'Review Core Concept',
        href: info?.href || null,
        dueNow: line.dueNow,
        upcoming: line.upcoming,
        nextDueAt: new Date(line.nextDueAt).toISOString(),
        box: line.box,
        missCount: line.missCount,
      };
    });
  const active = counts.dueNow + counts.dueTomorrow + counts.dueThisWeek + counts.later;
  return {
    ...counts,
    active,
    nextDueAt: nextDueAt === null ? null : new Date(nextDueAt).toISOString(),
    intervalsDays: [1, 2, 3, 4].map((box) => REVIEW_INTERVAL_DAYS[box]),
    lessons,
  };
}

/** "Due Now", "Tomorrow", "In 5 Days" for one lesson line, against now. */
export function reviewDueLabel(isoOrMs, now = new Date()) {
  const ms = typeof isoOrMs === 'number' ? isoOrMs : timeOf(isoOrMs);
  if (ms === null) return 'Due Now';
  const delta = ms - (now instanceof Date ? now.getTime() : Number(now));
  if (delta <= 0) return 'Due Now';
  const days = Math.ceil(delta / DAY_MS);
  if (days <= 1) return 'Tomorrow';
  return `In ${days} Days`;
}
