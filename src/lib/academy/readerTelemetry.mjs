/**
 * POKER ACADEMY READER TELEMETRY (2026-12-10)
 * ===========================================================================
 * Two anonymous, zero-PII events the admin "Most Confusing Pages" report needs
 * and nothing else recorded:
 *
 *   reader_page_view  a reader page was shown         result 'page-<n>'
 *   reader_answer     the FIRST answer to that page's  result 'page-<n>-correct'
 *                     question or activity                    'page-<n>-incorrect'
 *
 * Both carry lessonId (a Course 1 or Course 2 lesson id).
 * The page number rides in `result` so academy_funnel_events needs no new
 * column. Each (lesson, page) is reported at most once per reader mount, so a
 * learner flipping back and forth, or retrying an answer, never inflates a
 * count: the first answer is the one that says whether the page was clear.
 * ===========================================================================
 */

export const READER_PAGE_VIEW_EVENT = 'reader_page_view';
export const READER_ANSWER_EVENT = 'reader_answer';
export const READER_MAX_PAGE = 99;

const LESSON_ID = /^(?:lesson-[1-5]-[1-4]-[1-5]|lesson-c2-[a-d]-[1-5])$/;
const RESULT = /^page-([1-9]\d?)(?:-(correct|incorrect))?$/;

function validPage(page) {
  return Number.isInteger(page) && page >= 1 && page <= READER_MAX_PAGE;
}

export function isReaderLessonId(lessonId) {
  return typeof lessonId === 'string' && LESSON_ID.test(lessonId);
}

export function readerPageViewEvent(lessonId, page) {
  if (!isReaderLessonId(lessonId) || !validPage(page)) return null;
  return { eventType: READER_PAGE_VIEW_EVENT, lessonId, result: `page-${page}` };
}

export function readerAnswerEvent(lessonId, page, correct) {
  if (!isReaderLessonId(lessonId) || !validPage(page) || typeof correct !== 'boolean') return null;
  return { eventType: READER_ANSWER_EVENT, lessonId, result: `page-${page}-${correct ? 'correct' : 'incorrect'}` };
}

/** { page, outcome: 'view' | 'correct' | 'incorrect' } from a stored result, or null. */
export function parseReaderResult(result) {
  const match = typeof result === 'string' ? RESULT.exec(result) : null;
  if (!match) return null;
  return { page: Number(match[1]), outcome: match[2] || 'view' };
}

/**
 * A per-reader recorder that sends each page view and each page's first
 * answer once. `record` is recordAcademyFunnelEvent (injected for tests).
 */
export function createReaderTelemetry(record) {
  const seen = new Set();
  const send = (key, event) => {
    if (!event || seen.has(key)) return false;
    seen.add(key);
    try { record?.(event); } catch { /* telemetry never interrupts reading */ }
    return true;
  };
  return {
    pageViewed(lessonId, page) {
      return send(`v:${lessonId}:${page}`, readerPageViewEvent(lessonId, page));
    },
    answered(lessonId, page, correct) {
      return send(`a:${lessonId}:${page}`, readerAnswerEvent(lessonId, page, correct));
    },
  };
}
