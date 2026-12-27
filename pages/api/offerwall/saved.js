/**
 * POST /api/offerwall/saved { offerId, saved }
 * Saves or removes one Micro Task on the signed-in player's account and answers
 * with every task they have saved.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { setTaskSaved } from '../../../src/lib/offerwall/savedTasks.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/saved'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  const stableId = stableOfferwallUserId(userId);
  if (!stableId) return res.status(400).json({ ok: false, error: 'Account id cannot be used with offerwalls' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const result = await setTaskSaved(supabase, { userId: stableId, offerId: body.offerId, saved: body.saved });
  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(result.statusCode).json(result.body);
}
