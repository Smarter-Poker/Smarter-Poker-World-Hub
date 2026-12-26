import { randomUUID } from 'node:crypto';
import {
  MAX_ATTEMPTS,
  QUALITY_FAIL_FINAL_MESSAGE,
  QUALITY_FAIL_MESSAGE,
  RETAKE_WAIT_MS,
  SURVEY_REWARD_DIAMONDS,
  SURVEY_REWARD_KEY,
  SURVEY_VERSION,
} from './constants.mjs';
import { buildAttemptOrder, currentQuestionOrder, publicQuestion, QUESTION_BY_ID } from './questions.mjs';
import { isWholeAnswer, scoreSurveyQuality, typedColumnsFromAnswers } from './quality.mjs';
import { safeAward } from '../rewards/awardGuard.js';

export function newSeed() {
  return randomUUID();
}

export async function readSurveyRow(db, userId) {
  const { data, error } = await db
    .from('player_profile_survey')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data || null;
}

export async function medianCompletionSeconds(db) {
  const { data, error } = await db
    .from('player_profile_survey_attempts')
    .select('total_seconds')
    .eq('quality_passed', true)
    .not('total_seconds', 'is', null)
    .order('completed_at', { ascending: false })
    .limit(200);
  if (error || !Array.isArray(data) || data.length < 20) return null;
  const values = data.map((row) => Number(row.total_seconds)).filter((n) => Number.isFinite(n) && n > 0).sort((a, b) => a - b);
  if (values.length < 20) return null;
  return values[Math.floor(values.length / 2)];
}

export function attemptGate(row, now = Date.now()) {
  if (!row) return { ok: true, retake: false };
  if (row.rewarded_at) return { ok: false, reason: 'already_rewarded' };
  if (row.quality_passed) return { ok: false, reason: 'already_passed' };
  const attempts = Number(row.attempt_count || 0);
  if (attempts >= MAX_ATTEMPTS && row.status === 'failed') {
    return { ok: false, reason: 'no_retake_left', message: QUALITY_FAIL_FINAL_MESSAGE };
  }
  if (row.status === 'failed' && row.last_failed_at) {
    const waitUntil = new Date(row.last_failed_at).getTime() + RETAKE_WAIT_MS;
    if (now < waitUntil) {
      return { ok: false, reason: 'retake_wait', retryAt: new Date(waitUntil).toISOString(), message: QUALITY_FAIL_MESSAGE };
    }
    return { ok: true, retake: true };
  }
  return { ok: true, retake: false };
}

/** The draft is the only player-readable copy. Retired questions never become new answers. */
export function currentDraft(attempt) {
  const savedOrder = Array.isArray(attempt.question_order) && attempt.question_order.length
    ? attempt.question_order
    : buildAttemptOrder(attempt.shuffle_seed).map((q) => q.id);
  const order = currentQuestionOrder(savedOrder);
  const answers = Object.fromEntries(order.filter((id) => Object.hasOwn(attempt.answers || {}, id))
    .map((id) => [id, attempt.answers[id]]));
  // A removed option needs a fresh choice, never a silent partial answer.
  if (answers.sites_apps && !isWholeAnswer(QUESTION_BY_ID.sites_apps, answers.sites_apps)) {
    delete answers.sites_apps;
  }
  return { order, answers };
}

export function sessionPayload(row, attempt) {
  if (row.status !== 'in_progress' || row.rewarded_at || row.quality_passed ||
      attempt.completed_at || attempt.quality_passed != null || attempt.attempt_number !== row.attempt_count) {
    return { started: false, status: row.status, rewarded: Boolean(row.rewarded_at),
      completionPending: row.status === 'in_progress' && Boolean(attempt.completed_at),
      rewardPending: Boolean(attempt.quality_passed) && !row.rewarded_at };
  }
  const seed = attempt.shuffle_seed;
  const { order, answers } = currentDraft(attempt);
  const questions = order.map((id) => publicQuestion(QUESTION_BY_ID[id], seed)).filter(Boolean);
  return {
    surveyVersion: SURVEY_VERSION,
    status: row?.status || 'in_progress',
    rewarded: Boolean(row?.rewarded_at),
    qualityPassed: Boolean(row?.quality_passed),
    answers,
    questions,
    startedAt: attempt.started_at,
    attemptNumber: attempt.attempt_number,
  };
}

/** Use the actual receipt for past awards, even if a catalog value changed. */
export async function surveyReceipt(db, userId) {
  const { data, error } = await db
    .from('diamond_transactions')
    .select('amount')
    .eq('user_id', userId)
    .eq('transaction_type', SURVEY_REWARD_KEY)
    .gt('amount', 0)
    .limit(1);
  if (error) return { error, amount: null };
  return { amount: Number(data?.[0]?.amount) || null };
}

/**
 * Pay the survey reward once, and say what happened.
 *
 * award_diamonds_v2 books it as transaction_type 'player_profile_survey'. A
 * repeat call is answered 'action_limit' or 'already_claimed', and a refused
 * one can look the same from here, so the journal decides whether the player
 * was paid. Only a journal row counts as paid.
 *
 * @returns {Promise<{ paid: boolean, awarded: number, creditedDiamonds?: number, reason: string }>}
 *   awarded is what this call credited, 0 when it was paid before
 */
export async function awardSurveyDiamonds(db, userId) {
  const { ok, data, error } = await safeAward(db, {
    p_user_id: userId,
    p_action_key: SURVEY_REWARD_KEY,
    p_reference_id: `${SURVEY_REWARD_KEY}_${userId}`,
    p_target_id: userId,
    p_metadata: { source: 'player_profile_survey', diamonds: SURVEY_REWARD_DIAMONDS },
  });
  const awarded = Math.floor(Number(data?.awarded) || 0);
  if (ok && data?.success === true && awarded > 0) return { paid: true, awarded, reason: 'ok' };

  const receipt = await surveyReceipt(db, userId);
  if (receipt.error) return { paid: false, awarded: 0, reason: `journal unreadable: ${receipt.error.message}` };
  if (receipt.amount) return { paid: true, awarded: 0, creditedDiamonds: receipt.amount, reason: 'already_paid' };
  return { paid: false, awarded: 0, reason: String(error?.message || data?.reason || 'no answer').slice(0, 300) };
}

export { typedColumnsFromAnswers, scoreSurveyQuality };
