/**
 * POST /api/offerwall/start
 * Records a start or click for a signed-in player with full category,
 * claimed_minutes, listed_diamonds, title, and repeatable metadata.
 * A task the partner no longer lists answers 410 and records nothing.
 * Does not record anything typed inside a partner page or iframe.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { recordOfferwallActivity } from '../../../src/lib/offerwall/qualityActivity.mjs';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { CLOSED_HERE, TASK_ENDED, taskStanding } from '../../../src/lib/offerwall/taskStanding.mjs';
import { listedTermsFor } from '../../../src/lib/offerwall/listedTerms.mjs';
import { refuseOfferLaunch } from '../../../src/lib/offerwall/offerLaunchGate.mjs';
import { evaluateMicroTaskFraud, startBlockedResponse } from '../../../src/lib/offerwall/fraudGate.mjs';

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
  const offerId = body.offerId || body.offer_id || 'wall';
  const country = String(req.headers?.['x-vercel-ip-country'] || '').trim().toUpperCase();
  const [terms, standing] = await Promise.all([
    listedTermsFor(supabase, { userId: stableId, provider: body.provider, offerId, proof: body.listingProof }),
    taskStanding(supabase, { provider: body.provider, offerId, country, review: 'start' }),
  ]);
  if (standing === 'ended') return res.status(410).json(TASK_ENDED);
  if (standing === 'closed_here') return res.status(403).json(CLOSED_HERE);

  const blocked = await refuseOfferLaunch(supabase, req, {
    userId: stableId,
    provider: body.provider,
    offerId,
  });
  if (blocked) return res.status(blocked.status).json(blocked.body);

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
    repeatable: terms.repeatable,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  if (recorded.ok !== true) {
    const status = recorded.skipped ? 400 : 500;
    const error = recorded.skipped ? 'Missing provider or offerId' : 'Could Not Record Activity';
    return res.status(status).json({ ok: false, duplicate: false, error });
  }
  return res.status(200).json({ ok: true, duplicate: recorded.duplicate === true });
}
