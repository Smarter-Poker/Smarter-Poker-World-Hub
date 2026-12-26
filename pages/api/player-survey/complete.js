import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { requireAuth } from '../../../src/lib/rewards/auth';
import {
  awardSurveyDiamonds,
  medianCompletionSeconds,
  readSurveyRow,
} from '../../../src/lib/playerSurvey/server.mjs';
import { firstAnswerToFix, scoreSurveyQuality, typedColumnsFromAnswers } from '../../../src/lib/playerSurvey/quality.mjs';
import {
  MAX_ATTEMPTS,
  QUALITY_FAIL_FINAL_MESSAGE,
  QUALITY_FAIL_MESSAGE,
  SURVEY_REWARD_DIAMONDS,
} from '../../../src/lib/playerSurvey/constants.mjs';
import { reportSurveyReward } from '../../../src/lib/offerwall/settlementAlert.mjs';
import { settleSurveyReferralChips } from '../../../src/lib/playerSurvey/referralChips.mjs';

function getDb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
    requireServiceRoleKey('player-survey/complete'),
  );
}

async function failAndAnswer(res, db, { userId, row, score, columns = {} }) {
  const attempts = Number(row.attempt_count || 1);
  if (row.status !== 'failed') {
    const now = new Date().toISOString();
    const { error } = await db.from('player_profile_survey').update({
      ...columns,
      status: 'failed',
      quality_passed: false,
      flagged_for_review: true,
      last_failed_at: now,
      completed_at: now,
      updated_at: now,
    }).eq('user_id', userId);
    if (error) throw error;
  }
  return res.status(200).json({
    passed: false,
    paid: false,
    diamondsAwarded: 0,
    score,
    canRetake: attempts < MAX_ATTEMPTS,
    message: attempts < MAX_ATTEMPTS ? QUALITY_FAIL_MESSAGE : QUALITY_FAIL_FINAL_MESSAGE,
  });
}

async function payAndAnswer(res, db, { userId, attempt, score }) {
  const reward = await awardSurveyDiamonds(db, userId);
  await reportSurveyReward({ userId }, reward);
  if (reward.paid) {
    const now = new Date().toISOString();
    const { error } = await db.from('player_profile_survey')
      .update({ status: 'rewarded', rewarded_at: now, updated_at: now })
      .eq('user_id', userId);
    // Paid is paid. The next visit reads the journal again and stores this.
    if (error) console.warn('[player-survey/complete] paid, not marked', error.message);
    await db.from('player_profile_survey_attempts').update({ paid: true }).eq('id', attempt.id);
  }

  const { data: profile } = await db
    .from('profiles')
    .select('phone_verified, email_verified, referral_code, player_number')
    .eq('id', userId)
    .maybeSingle();

  try {
    await settleSurveyReferralChips(db, userId);
  } catch (settleErr) {
    console.warn('[player-survey/complete] referral chips', settleErr?.message || settleErr);
  }

  const listed = SURVEY_REWARD_DIAMONDS.toLocaleString('en-US');
  return res.status(200).json({
    passed: true,
    paid: reward.paid,
    alreadyPaid: reward.paid && reward.awarded === 0,
    rewardPending: !reward.paid,
    diamondsAwarded: reward.awarded,
    score,
    phoneVerified: profile?.phone_verified === true,
    emailVerified: profile?.email_verified === true,
    inviteCode: profile?.referral_code || profile?.player_number || null,
    message: reward.paid
      ? `Survey Complete. ${(reward.awarded || SURVEY_REWARD_DIAMONDS).toLocaleString('en-US')} Diamonds Credited.`
      : `Your Survey Passed. Your ${listed} Diamonds Have Not Been Credited Yet. Collect Them Here.`,
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  res.setHeader('Cache-Control', 'private, no-store');

  let db;
  try {
    db = getDb();
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, db);
  if (!userId) return;

  try {
    const row = await readSurveyRow(db, userId);
    if (!row) return res.status(409).json({ error: 'No survey is in progress.' });
    if (row.rewarded_at) {
      return res.status(200).json({
        passed: true,
        paid: true,
        alreadyPaid: true,
        diamondsAwarded: 0,
        message: 'This survey was already paid.',
      });
    }

    const { data: attempt, error } = await db
      .from('player_profile_survey_attempts')
      .select('*')
      .eq('user_id', userId)
      .eq('attempt_number', row.attempt_count)
      .maybeSingle();
    if (error) throw error;
    if (!attempt) return res.status(409).json({ error: 'No survey is in progress.' });

    // Passed before, and the credit did not go through. Collect it; the answers
    // were already checked and are not scored again.
    // Read from the attempt, which only the server can write. The player's own
    // survey row is theirs to update, so it never proves a pass.
    if (attempt.quality_passed === true) {
      return await payAndAnswer(res, db, { userId, attempt, score: attempt.quality_score });
    }

    // An attempt is scored once. Sending it again does not buy more time.
    if (attempt.quality_passed === false) {
      return await failAndAnswer(res, db, { userId, row, score: attempt.quality_score });
    }

    const answers = attempt.answers || {};
    // Something the player can still put right is shown to them. It is not a
    // failed attempt.
    const fix = firstAnswerToFix(answers, Array.isArray(attempt.question_order) ? attempt.question_order : undefined);
    if (fix) return res.status(422).json({ error: fix.message, questionId: fix.questionId });

    const started = new Date(attempt.started_at).getTime();
    const totalSeconds = Math.max(0, Math.round((Date.now() - started) / 1000));
    const medianSeconds = await medianCompletionSeconds(db);
    const quality = scoreSurveyQuality({
      answers,
      timingsMs: attempt.timings_ms || {},
      totalSeconds,
      medianSeconds,
    });

    const now = new Date().toISOString();
    const typed = typedColumnsFromAnswers(answers);
    const flagged = !quality.passed || (quality.flags || []).length > 0;

    // A pass is proved from this row later, so a write that failed is an error,
    // not something to pay past.
    const { error: scoreError } = await db.from('player_profile_survey_attempts').update({
      answers,
      completed_at: now,
      total_seconds: totalSeconds,
      quality_score: quality.score,
      quality_flags: quality.flags,
      quality_passed: quality.passed,
    }).eq('id', attempt.id);
    if (scoreError) throw scoreError;

    if (!quality.passed) {
      return await failAndAnswer(res, db, {
        userId,
        row,
        score: quality.score,
        columns: { ...typed, answers, quality_score: quality.score, quality_flags: quality.flags },
      });
    }

    // The pass is stored before the payment, so a refused or interrupted
    // payment leaves a reward the player can still collect.
    const { error: passError } = await db.from('player_profile_survey').update({
      ...typed,
      answers,
      status: 'passed',
      quality_score: quality.score,
      quality_flags: quality.flags,
      quality_passed: true,
      flagged_for_review: flagged,
      completed_at: now,
      updated_at: now,
    }).eq('user_id', userId);
    if (passError) throw passError;

    return await payAndAnswer(res, db, { userId, attempt, score: quality.score });
  } catch (error) {
    console.warn('[player-survey/complete]', error?.message || error);
    return res.status(500).json({ error: 'Survey Could Not Be Completed.' });
  }
}
