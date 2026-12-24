/**
 * POST /api/offerwall/activity
 * Records a click or start for the signed-in player with unified category,
 * claimed_minutes, listed_diamonds, title, and repeatable metadata.
 * Credits still arrive through /api/offerwall/<provider>.
 * This route never reads partner pages.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { recordOfferwallClickOrStart } from '../../../src/lib/offerwall/activity.mjs';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/activity'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;

  const stableId = stableOfferwallUserId(userId);
  if (!stableId) return res.status(400).json({ error: 'Account id cannot be used with offerwalls' });

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const listedDiamonds = body.listedDiamonds ?? body.listed_diamonds ?? body.payoutDiamonds ?? body.payout_diamonds ?? body.diamonds ?? null;
  const claimedMinutes = body.claimedMinutes ?? body.claimed_minutes ?? body.estimatedMinutes ?? body.minutes ?? null;

  const recorded = await recordOfferwallClickOrStart(supabase, {
    userId: stableId,
    provider: body.provider,
    offerId: body.offerId || body.offer_id,
    event: body.event,
    title: body.title || body.name || '',
    category: body.category || '',
    claimedMinutes,
    listedDiamonds,
    diamonds: body.diamonds ?? listedDiamonds ?? 0,
    repeatable: Boolean(body.repeatable),
  });

  res.setHeader('Cache-Control', 'private, no-store');
  if (!recorded.ok) {
    return res.status(recorded.skipped ? 400 : 500).json({ ok: false });
  }
  return res.status(200).json({ ok: true, duplicate: recorded.duplicate === true });
}
