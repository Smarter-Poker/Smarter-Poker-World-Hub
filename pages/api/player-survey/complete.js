import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { checkSurveyDevice } from '../../../src/lib/playerSurvey/device.mjs';
import { requireAuth } from '../../../src/lib/rewards/auth';
import {
  awardSurveyDiamonds,
  currentDraft,
  surveyReceipt,
  medianCompletionSeconds,
  readSurveyRow,
} from '../../../src/lib/playerSurvey/server.mjs';
import { firstAnswerToFix, scoreSurveyQuality, typedColumnsFromAnswers } from '../../../src/lib/playerSurvey/quality.mjs';
import {
  MAX_ATTEMPTS,
  SURVEY_VERSION,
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

function failAndAnswer(res, row, attempt) {
  const attempts = Number(row.attempt_count || 1);
  return res.status(200).json({
    passed: false,
    paid: false,
    diamondsAwarded: 0,
    score: attempt.quality_score,
    totalSeconds: attempt.total_seconds,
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

  const creditedDiamonds = reward.creditedDiamonds ?? reward.awarded;
  const listed = SURVEY_REWARD_DIAMONDS.toLocaleString('en-US');
  return res.status(200).json({
    passed: true,
    paid: reward.paid,
    alreadyPaid: reward.paid && reward.awarded === 0,
    rewardPending: !reward.paid,
    diamondsAwarded: reward.awarded,
    creditedDiamonds,
    totalSeconds: attempt.total_seconds,
    score,
    phoneVerified: profile?.phone_verified === true,
    emailVerified: profile?.email_verified === true,
    inviteCode: profile?.referral_code || profile?.player_number || null,
    message: reward.paid
      ? `Survey Complete. ${creditedDiamonds.toLocaleString('en-US')} Diamonds Credited.`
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
    if (req.body?.attemptNumber != null && req.body.attemptNumber !== row.attempt_count) {
      return res.status(409).json({ error: 'Survey Changed. Reload To Resume.' });
    }
    const { data: attempt, error } = await db
      .from('player_profile_survey_attempts')
      .select('*')
      .eq('user_id', userId)
      .eq('attempt_number', row.attempt_count)
      .maybeSingle();
    if (error) throw error;
    if (!attempt) return res.status(409).json({ error: 'No survey is in progress.' });

    if (row.rewarded_at) {
      return res.status(200).json({
        passed: true,
        paid: true,
        alreadyPaid: true,
        diamondsAwarded: 0,
        creditedDiamonds: (await surveyReceipt(db, userId)).amount,
        totalSeconds: attempt.total_seconds,
        message: 'This survey was already paid.',
      });
    }

    if (!await checkSurveyDevice(req, res, db, userId, true)) return;
    // Score the exact snapshot once. An overlapping edit or submission invalidates
    // the write before any payment. Never send private answers in URL filters.
    if (attempt.quality_passed == null) {
      const { order, answers } = currentDraft(attempt);
      const fix = firstAnswerToFix(answers, order);
      if (fix) return res.status(422).json({ error: fix.message, questionId: fix.questionId });

      const now = Date.now();
      const totalSeconds = Math.max(0, Math.round((now - Date.parse(attempt.started_at)) / 1000));
      const quality = scoreSurveyQuality({
        answers,
        timingsMs: attempt.timings_ms || {},
        totalSeconds,
        medianSeconds: await medianCompletionSeconds(db),
      });
      const scored = {
        survey_version: SURVEY_VERSION,
        question_order: order,
        answers,
        completed_at: new Date(now).toISOString(),
        total_seconds: totalSeconds,
        quality_score: quality.score,
        quality_flags: quality.flags,
        quality_passed: quality.passed,
      };
      const { data: saved, error: scoreError } = await db.from('player_profile_survey_attempts').update(scored)
        .eq('id', attempt.id).eq('user_id', userId).is('completed_at', null)
        .eq('timings_ms', JSON.stringify(attempt.timings_ms || {})).select('id');
      if (scoreError) throw scoreError;
      if (!saved?.length) return res.status(409).json({ error: 'Survey Changed. Reload To See Your Result.' });
      Object.assign(attempt, scored);
    }

    // Resume here after an interruption between saving the immutable attempt
    // and attaching its result to the account. Never restart a failed wait.
    if (row.status === 'in_progress') {
      const { answers, quality_passed: passed, completed_at: completedAt } = attempt;
      const { data: saved, error: accountError } = await db.from('player_profile_survey').update({
        ...typedColumnsFromAnswers(answers),
        answers,
        survey_version: attempt.survey_version,
        status: passed ? 'passed' : 'failed',
        quality_score: attempt.quality_score,
        quality_flags: attempt.quality_flags,
        quality_passed: passed,
        flagged_for_review: !passed || Boolean(attempt.quality_flags?.length),
        ...(!passed && { last_failed_at: completedAt }),
        completed_at: completedAt,
        updated_at: completedAt,
      }).eq('user_id', userId).eq('status', 'in_progress').eq('attempt_count', attempt.attempt_number).select('user_id');
      if (accountError) throw accountError;
      if (!saved?.length) return res.status(409).json({ error: 'Survey Changed. Reload To See Your Result.' });
    }
    if (!attempt.quality_passed) return failAndAnswer(res, row, attempt);
    return await payAndAnswer(res, db, { userId, attempt, score: attempt.quality_score });
  } catch (error) {
    console.warn('[player-survey/complete]', error?.message || error);
    return res.status(500).json({ error: 'Survey Could Not Be Completed.' });
  }
}
