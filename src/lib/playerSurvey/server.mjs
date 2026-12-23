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
import { buildAttemptOrder, publicQuestion, QUESTION_BY_ID } from './questions.mjs';
import { scoreSurveyQuality, typedColumnsFromAnswers } from './quality.mjs';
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

export function sessionPayload(row, attempt) {
  const seed = attempt.shuffle_seed;
  const order = Array.isArray(attempt.question_order) ? attempt.question_order : buildAttemptOrder(seed).map((q) => q.id);
  const questions = order.map((id) => publicQuestion(QUESTION_BY_ID[id], seed)).filter(Boolean);
  return {
    surveyVersion: SURVEY_VERSION,
    status: row?.status || 'in_progress',
    rewarded: Boolean(row?.rewarded_at),
    qualityPassed: Boolean(row?.quality_passed),
    answers: attempt.answers || {},
    questions,
    startedAt: attempt.started_at,
    attemptNumber: attempt.attempt_number,
  };
}

export async function awardSurveyDiamonds(db, userId) {
  const { ok, data, migrationMissing, error } = await safeAward(db, {
    p_user_id: userId,
    p_action_key: SURVEY_REWARD_KEY,
    p_reference_id: `${SURVEY_REWARD_KEY}_${userId}`,
    p_target_id: userId,
    p_metadata: { source: 'player_profile_survey', diamonds: SURVEY_REWARD_DIAMONDS },
  });
  if (!ok) return { ok: false, migrationMissing, error };
  return { ok: true, result: data || {} };
}

export { typedColumnsFromAnswers, scoreSurveyQuality };
