import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { requireAuth } from '../../../src/lib/rewards/auth';
import {
  awardSurveyDiamonds,
  medianCompletionSeconds,
  readSurveyRow,
} from '../../../src/lib/playerSurvey/server.mjs';
import { scoreSurveyQuality, typedColumnsFromAnswers } from '../../../src/lib/playerSurvey/quality.mjs';
import {
  MAX_ATTEMPTS,
  QUALITY_FAIL_FINAL_MESSAGE,
  QUALITY_FAIL_MESSAGE,
} from '../../../src/lib/playerSurvey/constants.mjs';
import { settleSurveyReferralChips } from '../../../src/lib/playerSurvey/referralChips.mjs';

function getDb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
    requireServiceRoleKey('player-survey/complete'),
  );
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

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

    const answers = attempt.answers || {};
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

    await db.from('player_profile_survey_attempts').update({
      answers,
      completed_at: now,
      total_seconds: totalSeconds,
      quality_score: quality.score,
      quality_flags: quality.flags,
      quality_passed: quality.passed,
    }).eq('id', attempt.id);

    if (!quality.passed) {
      const attempts = Number(row.attempt_count || 1);
      await db.from('player_profile_survey').update({
        ...typed,
        answers,
        status: 'failed',
        quality_score: quality.score,
        quality_flags: quality.flags,
        quality_passed: false,
        flagged_for_review: true,
        last_failed_at: now,
        completed_at: now,
        updated_at: now,
      }).eq('user_id', userId);
      return res.status(200).json({
        passed: false,
        paid: false,
        diamondsAwarded: 0,
        score: quality.score,
        canRetake: attempts < MAX_ATTEMPTS,
        message: attempts < MAX_ATTEMPTS ? QUALITY_FAIL_MESSAGE : QUALITY_FAIL_FINAL_MESSAGE,
      });
    }

    const award = await awardSurveyDiamonds(db, userId);
    const paid = award.ok && (award.result?.success === true || award.result?.reason === 'duplicate' || Number(award.result?.awarded || 0) > 0);
    const diamondsAwarded = Number(award.result?.awarded || 0);

    await db.from('player_profile_survey').update({
      ...typed,
      answers,
      status: paid || row.rewarded_at ? 'rewarded' : 'passed',
      quality_score: quality.score,
      quality_flags: quality.flags,
      quality_passed: true,
      flagged_for_review: flagged,
      rewarded_at: paid ? now : row.rewarded_at,
      completed_at: now,
      updated_at: now,
    }).eq('user_id', userId);

    if (paid) {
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

    return res.status(200).json({
      passed: true,
      paid,
      diamondsAwarded,
      score: quality.score,
      phoneVerified: profile?.phone_verified === true,
      emailVerified: profile?.email_verified === true,
      inviteCode: profile?.referral_code || profile?.player_number || null,
      message: paid ? 'Survey complete. 1,000 Diamonds credited.' : 'Survey saved.',
    });
  } catch (error) {
    console.warn('[player-survey/complete]', error?.message || error);
    return res.status(500).json({ error: 'Survey Could Not Be Completed.' });
  }
}
