/**
 * GET/POST /api/offerwall/profile
 * Optional consented first-party profile for Suggested For You ranking.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import {
  PROFILE_BONUS_ACTION,
  loadPlayerProfile,
  savePlayerProfile,
} from '../../../src/lib/offerwall/playerProfile.mjs';
import { safeAward } from '../../../src/lib/rewards/awardGuard';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/profile'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;

  if (req.method === 'GET') {
    const profile = await loadPlayerProfile(supabase, userId);
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({ profile });
  }

  const saved = await savePlayerProfile(supabase, userId, req.body || {});
  if (!saved.ok) {
    return res.status(400).json({ error: saved.error || 'Profile Could Not Be Saved' });
  }

  let bonus = { paid: false, diamonds: 0 };
  try {
    const awarded = await safeAward(supabase, {
      p_user_id: userId,
      p_action_key: PROFILE_BONUS_ACTION,
      p_reference_id: `${PROFILE_BONUS_ACTION}:${userId}`,
      p_target_id: userId,
      p_metadata: { source: 'offerwall_profile' },
    });
    const data = awarded?.data;
    if (data?.success) {
      bonus = { paid: true, diamonds: Number(data.awarded || 0) };
      await supabase
        .from('offerwall_player_profile')
        .update({ bonus_paid_at: new Date().toISOString() })
        .eq('user_id', userId);
    }
  } catch {
    bonus = { paid: false, diamonds: 0 };
  }

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({ ok: true, profile: saved.profile, bonus });
}
