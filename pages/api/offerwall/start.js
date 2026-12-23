/**
 * POST /api/offerwall/start
 * Records a start or click for a signed-in player. Does not record
 * anything typed inside a partner page or iframe.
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
  const event = body.event === 'click' ? 'click' : 'start';
  const recorded = await recordOfferwallActivity(supabase, {
    userId,
    provider: body.provider,
    offerId: body.offerId || body.offer_id || 'wall',
    event,
    title: body.title || body.name || '',
    category: body.category || '',
    claimedMinutes: body.claimedMinutes || body.minutes || null,
    repeatable: Boolean(body.repeatable),
  });

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(200).json({ ok: recorded.ok === true });
}
