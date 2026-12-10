/**
 * POKER ACADEMY EXAM: REQUEST SEQUENCE GUARD AND LANGUAGE SWITCH MERGE
 * ===========================================================================
 * Pure and client-safe. The exam page can have several requests in flight:
 * the first load, a language switch (English and Spanish), a submission. A
 * response may arrive late or out of order, after the learner switched the
 * language again or signed in as someone else. Each request takes a ticket;
 * a response is applied only when its ticket is still the latest one and the
 * account, language and attempt it was made for are still current.
 *
 * A language switch fetches the same attempt in the other language (the page
 * passes its attempt token, so the server resumes the same attempt) and
 * swaps only the text: the order, the option ids, the entered answers, the
 * flags and the attempt stay as they are.
 * ===========================================================================
 */

import { relabelQuestions } from '../../content/academy/es/overlay.mjs';

export function createExamRequestGuard() {
  let latest = 0;
  return {
    /** A ticket for one request made under this account, language and attempt. */
    begin({ accountId = null, language = 'en', attemptId = null } = {}) {
      latest += 1;
      return Object.freeze({ seq: latest, accountId, language, attemptId });
    },
    /** True only for the latest ticket whose context is still current. */
    accepts(ticket, { accountId = null, language = 'en', attemptId = null } = {}) {
      return Boolean(ticket) && ticket.seq === latest && ticket.accountId === accountId && ticket.language === language &&
        (ticket.attemptId == null || ticket.attemptId === attemptId);
    },
    /** Retire every outstanding ticket (account change, exam change). */
    invalidate() { latest += 1; },
  };
}

function revisionKey(questions) {
  return (Array.isArray(questions) ? questions : []).map((q) => `${q?.id}@${q?.versionId ?? ''}`).sort().join('|');
}

/**
 * The assessment after a language switch, or null when the fetched payload
 * must not be applied: another owner, another language than requested,
 * different questions, or a different attempt.
 */
export function applyLanguageSwitch(current, fetched, { accountId, language }) {
  if (!current || current.ownerId !== accountId || !fetched?.success) return null;
  if ((fetched.lang || 'en') !== language) return null;
  if (revisionKey(current.questions) !== revisionKey(fetched.questions)) return null;
  const currentAttemptId = current.attempt?.id || null;
  const fetchedAttemptId = fetched.attempt?.id || null;
  if (currentAttemptId && fetchedAttemptId !== currentAttemptId) return null;
  return {
    ...current,
    lang: fetched.lang || language,
    title: fetched.title ?? current.title,
    questions: relabelQuestions(current.questions, fetched.questions),
    attempt: fetched.attempt || current.attempt || null,
  };
}

/** Grade responses that mean: reopen this assessment, the answers stay saved. */
export const REOPEN_ATTEMPT_CODES = Object.freeze([
  'ACADEMY_ASSESSMENT_VERSION_CHANGED', 'ACADEMY_ATTEMPT_INVALID', 'ACADEMY_ATTEMPT_EXPIRED',
  'ACADEMY_ATTEMPT_REQUIRED', 'ACADEMY_ATTEMPT_ACCOUNT_CHANGED',
]);
