/**
 * POST /api/offerwall/start
 * Records a start or click for a signed-in player with full category,
 * claimed_minutes, listed_diamonds, title, and repeatable metadata.
 * Does not record anything typed inside a partner page or iframe.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { recordOfferwallActivity } from '../../../src/lib/offerwall/qualityActivity.mjs';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { listedTermsFor } from '../../../src/lib/offerwall/listedTerms.mjs';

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

  const stableId = stableOfferwallUserId(userId) || String(userId).trim();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const event = body.event === 'click' ? 'click' : 'start';
  // The listed amount is never read from the request: see listedTerms.mjs.
  const terms = await listedTermsFor(supabase, {
    userId: stableId,
    provider: body.provider,
    offerId: body.offerId || body.offer_id || 'wall',
    proof: body.listingProof,
  });

  const recorded = await recordOfferwallActivity(supabase, {
    userId: stableId,
    provider: terms.provider,
    offerId: terms.offerId,
    event,
    title: terms.title || body.title || body.name || '',
    category: terms.category || body.category || '',
    claimedMinutes: terms.claimedMinutes,
    listedDiamonds: terms.listedDiamonds,
    diamonds: terms.listedDiamonds ?? 0,
    repeatable: Boolean(body.repeatable),
  });

  res.setHeader('Cache-Control', 'private, no-store');
  if (recorded.ok !== true) {
    return res.status(500).json({ ok: false, duplicate: false, error: 'Could Not Record Activity' });
  }
  return res.status(200).json({ ok: true, duplicate: recorded.duplicate === true });
}
