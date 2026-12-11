/**
 * POKER ACADEMY: SERVER-ISSUED ASSESSMENT ATTEMPTS
 * ===========================================================================
 * Every graded Academy assessment (course quiz, test-out, chapter exam,
 * capstone and the Course 2 unit quizzes and final) is issued as an attempt.
 * The assessment API signs one attempt per delivery: the learner, the
 * assessment, the question bank version and a digest of the exact question
 * revisions delivered. The grader accepts a submission only with a genuine
 * attempt for the same learner, assessment and question revisions, so:
 *   - a stale draft (the bank or a question changed) is refused as
 *     ACADEMY_ASSESSMENT_VERSION_CHANGED and reopened, never graded against
 *     different questions;
 *   - an attempt opened under one account is refused under another
 *     (ACADEMY_ATTEMPT_ACCOUNT_CHANGED), even if a delayed request arrives
 *     after the browser switched accounts;
 *   - a language switch or reload reuses the same attempt (resume), so the
 *     answers already entered and the replay-safe receipt stay the same.
 *
 * The attempt id is also the submission identity: the grader derives the
 * stored receipt id from it, so a lost response can be retried and a second
 * different answer set for the same attempt is refused.
 *
 * Tokens carry no answer data. They are HMAC-signed with the server receipt
 * secret under their own domain prefix and expire after ATTEMPT_TTL_MS
 * unless resumed. Server-only module.
 * ===========================================================================
 */

import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const TOKEN_PREFIX = 'academy-assessment-attempt-v1:';
export const ATTEMPT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The question ids a genuine, unexpired warm-up attempt of this learner
 * delivered, or null.
 */
export function resumableWarmupQuestionIds(token, { secret, userId, now = Date.now() }) {
  const claims = readAssessmentAttempt(token, secret);
  if (!claims || claims.uid !== userId || claims.typ !== 'warmup' || claims.exp <= now || !Array.isArray(claims.qids)) return null;
  const ids = claims.qids.filter((id) => typeof id === 'string' && id.length > 0 && id.length <= 100);
  return ids.length && ids.length <= 15 ? ids : null;
}

/** Types whose grading changes progress or pays rewards: an attempt is required. */
export const ATTEMPT_REQUIRED_TYPES = Object.freeze(['course_quiz', 'course_testout', 'phase_exam', 'capstone']);

export function assessmentAttemptSecret(env = process.env) {
  const value = env.TRAINING_RECEIPT_SECRET || env.SUPABASE_SERVICE_ROLE_KEY || '';
  return typeof value === 'string' && value.length >= 16 ? value : '';
}

function sign(payload, secret) {
  return createHmac('sha256', secret).update(TOKEN_PREFIX + payload).digest();
}

/**
 * Digest of the exact question revisions delivered. Order-free: a learner's
 * screen may order a warm-up differently from the server, the set is what
 * the attempt is.
 */
export function questionSetDigest(questions) {
  const parts = (Array.isArray(questions) ? questions : []).map((q) => `${q?.id}@${q?.versionId ?? ''}`).sort();
  return createHash('sha256').update(parts.join('|')).digest('hex').slice(0, 32);
}

/** The claims of a genuine token, or null for anything altered or malformed. */
export function readAssessmentAttempt(token, secret) {
  if (!secret || typeof token !== 'string' || token.length > 2048) return null;
  const [payload, encodedSig, extra] = token.split('.');
  if (!payload || !encodedSig || extra !== undefined) return null;
  try {
    // Compared as the exact canonical text: base64url's last character carries
    // two unused bits, so decoding first would accept four spellings of one
    // signature (and a test that "forged" a token by changing it passed about
    // one run in sixteen).
    const expected = Buffer.from(sign(payload, secret).toString('base64url'), 'utf8');
    const received = Buffer.from(encodedSig, 'utf8');
    if (received.length !== expected.length || !timingSafeEqual(received, expected)) return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (claims?.v !== 1 || !UUID_RE.test(String(claims.aid)) || typeof claims.uid !== 'string' || !claims.uid
      || typeof claims.typ !== 'string' || typeof claims.tgt !== 'string' || typeof claims.qs !== 'string'
      || !Number.isFinite(claims.iat) || !Number.isFinite(claims.exp)) return null;
    return claims;
  } catch {
    return null;
  }
}

function refusal(status, code, error) {
  return { ok: false, status, data: { success: false, code, error } };
}

/**
 * Checks a submitted attempt against the learner and the authoritative
 * questions being graded. Returns { ok: true, claims } or a refusal
 * { ok: false, status, data } ready to send.
 */
export function verifyAssessmentAttempt(token, { secret, userId, assessmentType, targetId, bankVersion, questions, now = Date.now() }) {
  const claims = readAssessmentAttempt(token, secret);
  if (!claims) {
    return refusal(409, 'ACADEMY_ATTEMPT_INVALID', 'Reopen this assessment to start a fresh attempt.');
  }
  if (claims.uid !== userId) {
    return refusal(409, 'ACADEMY_ATTEMPT_ACCOUNT_CHANGED', 'This attempt belongs to another account. Reopen it under the current account.');
  }
  if (claims.typ !== assessmentType || claims.tgt !== targetId) {
    return refusal(409, 'ACADEMY_ATTEMPT_INVALID', 'Reopen this assessment to start a fresh attempt.');
  }
  if (claims.bank !== bankVersion || claims.qs !== questionSetDigest(questions)) {
    return refusal(409, 'ACADEMY_ASSESSMENT_VERSION_CHANGED', 'Reopen the updated questions before submitting.');
  }
  if (claims.exp <= now) {
    return refusal(409, 'ACADEMY_ATTEMPT_EXPIRED', 'This attempt expired. Reopen the assessment to continue.');
  }
  return { ok: true, claims };
}

/**
 * Signs an attempt for one delivery. `resumeToken`, when it is a genuine,
 * unexpired attempt for the same learner, assessment and questions, keeps
 * its attempt id (a language switch or reload continues the same attempt);
 * anything else starts a new attempt.
 */
export function issueAssessmentAttempt({ secret, userId, assessmentType, targetId, bankVersion, questions, resumeToken = null, now = Date.now() }) {
  if (!secret) return null;
  let attemptId = null;
  let resumed = false;
  if (resumeToken) {
    const check = verifyAssessmentAttempt(resumeToken, { secret, userId, assessmentType, targetId, bankVersion, questions, now });
    if (check.ok) { attemptId = check.claims.aid; resumed = true; }
  }
  attemptId = attemptId || randomUUID();
  const claims = { v: 1, aid: attemptId, uid: userId, typ: assessmentType, tgt: targetId,
    bank: bankVersion, qs: questionSetDigest(questions), iat: now, exp: now + ATTEMPT_TTL_MS };
  // A warm-up is drawn from the learner's due cards, which change over time;
  // its attempt names its question ids so a language switch reissues the same
  // cards. Ids are not answers.
  if (assessmentType === 'warmup') claims.qids = questions.map((q) => String(q.id)).slice(0, 15);
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  return { id: attemptId, token: `${payload}.${sign(payload, secret).toString('base64url')}`,
    expiresAt: new Date(claims.exp).toISOString(), resumed };
}
