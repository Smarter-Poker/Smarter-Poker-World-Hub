/**
 * POST /api/offerwall/offer-problem { provider, offerId, reason, note }
 * `reason` is one of OFFER_PROBLEMS. A report with none is refused (offerProblems.mjs).
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyDurableRateLimit, applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { bugReportLimit } from '../../../src/lib/security/crossServerCaps.mjs';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import { openOfferProblemTicket } from '../../../src/lib/offerwall/offerProblemTicket.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;
  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/offer-problem'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  const stableId = stableOfferwallUserId(userId);
  if (!stableId) return res.status(400).json({ ok: false, error: 'Account id cannot be used with offerwalls' });
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  res.setHeader('Cache-Control', 'private, no-store');
  const result = await openOfferProblemTicket(supabase, {
    userId: stableId,
    provider: body.provider,
    offerId: body.offerId || body.offer_id,
    reason: typeof body.reason === 'string' ? body.reason : '',
    note: typeof body.note === 'string' ? body.note : '',
    referer: req.headers?.referer,
  }, {
    mayOpen: () => applyDurableRateLimit(supabase, res, bugReportLimit({ userId: stableId })),
  });
  if (!result) return;
  return res.status(result.statusCode).json(result.body);
}
