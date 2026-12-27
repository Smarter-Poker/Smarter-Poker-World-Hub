/**
 * GET /api/offerwall/spend-options
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { loadSpendOptions } from '../../../src/lib/offerwall/diamondSpendOptions.mjs';
import { DOCUMENTED_BRIDGE_RATE } from '../../../src/lib/offerwall/chipMilestones.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/spend-options'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  let rate = DOCUMENTED_BRIDGE_RATE;
  try {
    const { data } = await supabase.rpc('fn_ca_bridge_rate');
    if (Number(data) > 0) rate = Number(data);
  } catch { /* documented rate remains */ }
  const options = await loadSpendOptions(supabase, { rate });
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({ rate, options });
}
