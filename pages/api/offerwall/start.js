/**
 * POST /api/offerwall/start
 * Records that a signed-in player opened an offer or a hosted wall.
 * The quality gate reads these starts with later credits and reversals.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { recordOfferwallActivity } from '../../../src/lib/offerwall/qualityActivity.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/start'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const recorded = await recordOfferwallActivity(supabase, {
    userId,
    provider: body.provider,
    offerId: body.offerId || body.offer_id || 'wall',
    event: 'start',
    title: body.title || body.name || '',
    repeatable: Boolean(body.repeatable),
  });

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({ ok: recorded.ok === true });
}
