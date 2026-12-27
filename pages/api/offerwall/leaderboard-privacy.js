/**
 * POST /api/offerwall/leaderboard-privacy { optOut }
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/leaderboard-privacy'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  const optOut = req.body?.optOut === true;
  const { error } = await supabase.from('earn_diamonds_consent').upsert({
    user_id: userId,
    leaderboard_opt_out: optOut,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' });
  res.setHeader('Cache-Control', 'private, no-store');
  if (error) return res.status(503).json({ ok: false, error: 'Privacy Choice Could Not Be Saved.' });
  return res.status(200).json({ ok: true, optedOut: optOut });
}
