/**
 * POKER ACADEMY: ASK ABOUT THIS PAGE QUESTION LOG (server only, 2026-12-11)
 * ===========================================================================
 * Records what learners ask through "Ask About This Page", so the owner can
 * see which reader pages confuse people (admin: Top Questions By Page).
 *
 * NO PERSONAL DATA. A row holds only: the lesson id, the reader page index,
 * the question text (emails, links, @handles and phone numbers removed, then
 * cut to QUESTION_MAX_CHARS), whether the tutor found an answer, the kind of
 * answer, and the time. Never a user id, email, name, IP address or session.
 * Rows older than PAGE_QUESTION_RETENTION_DAYS (90 days) are pruned in bounded
 * batches via pruneOldPageQuestions.
 * Table: public.academy_page_questions (service role only, RLS on, no
 * policies; migration 20261211142646_academy_page_questions.sql).
 * ===========================================================================
 */

export const QUESTION_MAX_CHARS = 160;
export const PAGE_QUESTION_RETENTION_DAYS = 90;
export const PRUNE_BATCH_LIMIT = 500;
export const PRUNE_ID_CHUNK = 100;
export const PAGE_QUESTION_KINDS = Object.freeze(['specific', 'page', 'lesson_summary', 'none']);
const ANSWERED_KINDS = new Set(['specific', 'page']);
const LESSON_ID = /^(?:lesson-[1-5]-[1-4]-[1-5]|lesson-c2-[a-d]-[1-5])$/;
const LOG_TIMEOUT_MS = 1500;

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL_LIKE = /\b(?:https?:\/\/|www\.)\S+/gi;
// Social handles (@name, @first.last, @poker_pro) scrubbed after emails and
// links so addresses like foo@bar.com become [email] and URLs become [link].
const HANDLE = /\B@[a-zA-Z0-9_.-]{2,32}\b/g;
// Phone numbers as people type them (555-123-4567, (555) 123 4567,
// +44 20 7946 0958) and any run of nine or more digits. Poker numbers such as
// "2,000 / 100" or "30 big blinds" stay readable.
const PHONE = /(?:\+\d{1,3}[\s.-]?)?\b\(?\d{2,4}\)?[\s.-]\d{3,4}[\s.-]\d{4}\b|\(\d{3}\)\s?\d{3}[\s.-]?\d{4}\b|\+?\b\d{9,}\b/g;

/** The question as it may be stored: no emails, links, @handles or phone numbers, one line, bounded. */
export function scrubQuestionText(text) {
  // Bounded first, so a very long message costs nothing to scrub.
  const cleaned = String(text ?? '').slice(0, 1000)
    .replace(EMAIL, '[email]')
    .replace(URL_LIKE, '[link]')
    .replace(HANDLE, '[handle]')
    .replace(PHONE, '[number]')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (cleaned.length <= QUESTION_MAX_CHARS) return cleaned;
  return cleaned.slice(0, QUESTION_MAX_CHARS - 1).trimEnd() + '…';
}

/** The row to store, or null when the request is not an Ask About This Page question. */
export function pageQuestionRow({ question, lessonId, pageIndex, answerKind }) {
  if (typeof lessonId !== 'string' || !LESSON_ID.test(lessonId)) return null;
  if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex > 200) return null;
  const text = scrubQuestionText(question);
  if (text.length < 2) return null;
  const kind = PAGE_QUESTION_KINDS.includes(answerKind) ? answerKind : 'none';
  return { lesson_id: lessonId, page_index: pageIndex, question: text, answered: ANSWERED_KINDS.has(kind), answer_kind: kind };
}

/**
 * Stores one row. Never throws and never holds the reply for long: a missing
 * table, a database error or a slow insert is logged and ignored.
 */
export async function logPageQuestion(supabase, row, { timeoutMs = LOG_TIMEOUT_MS } = {}) {
  if (!supabase || !row) return false;
  let timer;
  try {
    const insert = Promise.resolve(supabase.from('academy_page_questions').insert(row));
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve({ error: { message: 'timeout' } }), timeoutMs); });
    const { error } = (await Promise.race([insert, timeout])) || {};
    if (error) {
      console.warn('[AcademyPageQuestions] not stored:', error.code || error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn('[AcademyPageQuestions] not stored:', err?.message || err);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Fire and forget: starts the insert and returns at once, so the tutor reply
 * never waits on the question log. `defer` (Vercel waitUntil in production)
 * keeps the function alive until the insert settles. Nothing here can throw:
 * a missing service key, a failed client or a refused defer is logged and
 * ignored.
 */
export function queuePageQuestionLog(getSupabase, row, { defer, timeoutMs } = {}) {
  if (!row) return false;
  try {
    const supabase = typeof getSupabase === 'function' ? getSupabase() : getSupabase;
    if (!supabase) return false;
    const pending = logPageQuestion(supabase, row, { timeoutMs }).catch(() => false);
    if (typeof defer === 'function') {
      try { defer(pending); } catch { /* not inside a request context: the insert still runs */ }
    }
    return true;
  } catch (err) {
    console.warn('[AcademyPageQuestions] not queued:', err?.message || err);
    return false;
  }
}

async function runWithTimeout(buildPromise, timeoutMs) {
  let timer;
  try {
    const query = Promise.resolve(buildPromise());
    const timeout = new Promise((resolve) => {
      timer = setTimeout(() => resolve({ data: null, error: { message: 'timeout' } }), timeoutMs);
    });
    return (await Promise.race([query, timeout])) || {};
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Deletes expired rows from public.academy_page_questions older than
 * `retentionDays` (default 90) in one bounded pass. Never throws and never
 * holds its caller open past `timeoutMs` per step.
 */
export async function pruneOldPageQuestions(
  supabase,
  {
    retentionDays = PAGE_QUESTION_RETENTION_DAYS,
    now = Date.now(),
    batchLimit = PRUNE_BATCH_LIMIT,
    timeoutMs = LOG_TIMEOUT_MS,
  } = {},
) {
  if (!supabase || typeof supabase.from !== 'function') {
    return { ok: false, deleted: 0, cutoffIso: null, truncated: false };
  }
  const days = Number.isFinite(Number(retentionDays))
    ? Math.max(1, Math.min(3650, Math.floor(Number(retentionDays))))
    : PAGE_QUESTION_RETENTION_DAYS;
  const rawNow = now instanceof Date ? now.getTime() : Number(now);
  const nowMs = Number.isFinite(rawNow) ? rawNow : Date.now();
  const limit = Number.isFinite(Number(batchLimit))
    ? Math.max(1, Math.min(1000, Math.floor(Number(batchLimit))))
    : PRUNE_BATCH_LIMIT;
  const cutoffIso = new Date(nowMs - days * 86_400_000).toISOString();

  try {
    const { data: expiredRows, error: selectErr } = await runWithTimeout(
      () => supabase
        .from('academy_page_questions')
        .select('id')
        .lt('created_at', cutoffIso)
        .order('created_at', { ascending: true })
        .limit(limit),
      timeoutMs,
    );
    if (selectErr) {
      console.warn('[AcademyPageQuestions] prune read skipped:', selectErr.code || selectErr.message);
      return { ok: false, deleted: 0, cutoffIso, truncated: false };
    }
    const ids = (Array.isArray(expiredRows) ? expiredRows : [])
      .map((row) => row?.id)
      .filter((id) => id !== null && id !== undefined);
    if (ids.length === 0) {
      return { ok: true, deleted: 0, cutoffIso, truncated: false };
    }

    let deleted = 0;
    for (let i = 0; i < ids.length; i += PRUNE_ID_CHUNK) {
      const idChunk = ids.slice(i, i + PRUNE_ID_CHUNK);
      const { data: removedRows, error: deleteErr } = await runWithTimeout(
        () => supabase
          .from('academy_page_questions')
          .delete()
          // in-list: bounded by PRUNE_ID_CHUNK (100)
          .in('id', idChunk)
          .select('id'),
        timeoutMs,
      );
      if (deleteErr) {
        console.warn('[AcademyPageQuestions] prune delete skipped:', deleteErr.code || deleteErr.message);
        return { ok: false, deleted, cutoffIso, truncated: true };
      }
      deleted += Array.isArray(removedRows) ? removedRows.length : idChunk.length;
    }

    return { ok: true, deleted, cutoffIso, truncated: ids.length >= limit };
  } catch (err) {
    console.warn('[AcademyPageQuestions] prune skipped:', err?.message || err);
    return { ok: false, deleted: 0, cutoffIso, truncated: false };
  }
}

function normalizedQuestion(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9#%]+/g, ' ').trim();
}

/**
 * Top Questions By Page: reader pages ranked by how many questions were asked
 * on them, each with its most asked questions (case and punctuation folded).
 */
export function buildTopQuestionsByPage(rows, { describe, pageLimit = 15, questionsPerPage = 5 } = {}) {
  const pages = new Map();
  let total = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const lessonId = typeof row?.lesson_id === 'string' ? row.lesson_id : '';
    const index = Number(row?.page_index);
    const text = typeof row?.question === 'string' ? row.question.trim() : '';
    if (!lessonId || !Number.isInteger(index) || index < 0 || !text) continue;
    total += 1;
    const key = `${lessonId}\u0000${index}`;
    const entry = pages.get(key) || { lessonId, page: index + 1, asked: 0, unanswered: 0, questions: new Map() };
    entry.asked += 1;
    if (row.answered === false) entry.unanswered += 1;
    const norm = normalizedQuestion(text) || text;
    const q = entry.questions.get(norm) || { text, count: 0, unanswered: 0 };
    q.count += 1;
    if (row.answered === false) q.unanswered += 1;
    entry.questions.set(norm, q);
    pages.set(key, entry);
  }
  const ranked = [...pages.values()]
    .sort((a, b) => b.asked - a.asked || b.unanswered - a.unanswered || a.lessonId.localeCompare(b.lessonId) || a.page - b.page)
    .slice(0, Math.max(0, pageLimit))
    .map((entry) => ({
      ...(describe ? describe(entry.lessonId, entry.page) : { lessonId: entry.lessonId, page: entry.page }),
      asked: entry.asked,
      unanswered: entry.unanswered,
      questions: [...entry.questions.values()]
        .sort((a, b) => b.count - a.count || b.unanswered - a.unanswered || a.text.localeCompare(b.text))
        .slice(0, Math.max(0, questionsPerPage)),
    }));
  return { pages: ranked, pageCount: pages.size, totalQuestions: total };
}
