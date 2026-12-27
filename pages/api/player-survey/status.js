import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { checkSurveyDevice } from '../../../src/lib/playerSurvey/device.mjs';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { attemptGate, readSurveyRow, surveyReceipt } from '../../../src/lib/playerSurvey/server.mjs';
import { surveyIsOver } from '../../../src/lib/playerSurvey/constants.mjs';
import { featuredSurveyOffer } from '../../../src/lib/playerSurvey/featured.mjs';
import { settleSurveyReferralChips } from '../../../src/lib/playerSurvey/referralChips.mjs';

function getDb() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
    requireServiceRoleKey('player-survey/status'),
  );
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;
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
    const rewarded = Boolean(row?.rewarded_at);
    if (!surveyIsOver(row) && !await checkSurveyDevice(req, res, db, userId, false)) return;
    const { data: profile } = await db
      .from('profiles')
      .select('phone_verified, email_verified, referral_code, player_number')
      .eq('id', userId)
      .maybeSingle();

    let totalSeconds = null;
    let creditedDiamonds = null;
    if (rewarded) {
      const [attempt, receipt] = await Promise.all([
        db.from('player_profile_survey_attempts').select('total_seconds')
          .eq('user_id', userId).eq('attempt_number', row.attempt_count).maybeSingle(),
        surveyReceipt(db, userId),
      ]);
      if (attempt.error) throw attempt.error;
      totalSeconds = attempt.data?.total_seconds ?? null;
      creditedDiamonds = receipt.amount;
    }

    let referralChips = null;
    if (rewarded) {
      try {
        const { data: refs } = await db.from('referrals').select('referee_id').eq('referrer_id', userId).limit(20);
        for (const ref of refs || []) {
          referralChips = await settleSurveyReferralChips(db, ref.referee_id);
        }
      } catch (err) {
        console.warn('[player-survey/status] chips', err?.message || err);
      }
    }

    const gate = attemptGate(row);
    const over = surveyIsOver(row);
    return res.status(200).json({
      featured: featuredSurveyOffer({ userId, completed: over }),
      rewarded,
      totalSeconds,
      creditedDiamonds,
      over,
      rewardPending: Boolean(row?.quality_passed) && !rewarded,
      status: row?.status || 'none',
      qualityPassed: Boolean(row?.quality_passed),
      canStart: gate.ok,
      retakeReason: gate.ok ? null : gate.reason,
      retryAt: gate.retryAt || null,
      phoneVerified: profile?.phone_verified === true,
      emailVerified: profile?.email_verified === true,
      inviteCode: profile?.referral_code || profile?.player_number || null,
      referralChips,
    });
  } catch (error) {
    console.warn('[player-survey/status]', error?.message || error);
    return res.status(500).json({ error: 'Survey Status Could Not Be Loaded.' });
  }
}
