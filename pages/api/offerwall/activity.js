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
import { listedTermsFor } from '../../../src/lib/offerwall/listedTerms.mjs';
import { evaluateMicroTaskFraud, startBlockedResponse } from '../../../src/lib/offerwall/fraudGate.mjs';
import { CLOSED_HERE, TASK_ENDED, taskStanding } from '../../../src/lib/offerwall/taskStanding.mjs';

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
  // The listed amount is never read from the request: see listedTerms.mjs.
  const terms = await listedTermsFor(supabase, {
    userId: stableId,
    provider: body.provider,
    offerId: body.offerId || body.offer_id,
    proof: body.listingProof,
  });

  const country = String(req.headers?.['x-vercel-ip-country'] || '').trim().toUpperCase();
  const standing = await taskStanding(supabase, {
    provider: terms.provider,
    offerId: terms.offerId,
    country,
    review: 'start',
  });
  if (standing === 'ended') return res.status(410).json(TASK_ENDED);
  if (standing === 'closed_here') return res.status(403).json(CLOSED_HERE);

  const fraud = await evaluateMicroTaskFraud(supabase, {
    userId: stableId,
    req,
    stage: 'start',
    provider: terms.provider,
    offerId: terms.offerId,
  });
  if (fraud.action === 'block_start') {
    return res.status(403).json(startBlockedResponse(fraud));
  }

  const recorded = await recordOfferwallClickOrStart(supabase, {
    userId: stableId,
    provider: terms.provider,
    offerId: terms.offerId,
    event: body.event,
    title: terms.title || body.title || body.name || '',
    category: terms.category || body.category || '',
    claimedMinutes: terms.claimedMinutes,
    listedDiamonds: terms.listedDiamonds,
    diamonds: terms.listedDiamonds ?? 0,
    repeatable: terms.repeatable,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  if (!recorded.ok) {
    return res.status(recorded.skipped ? 400 : 500).json({ ok: false });
  }
  return res.status(200).json({ ok: true, duplicate: recorded.duplicate === true });
}
