/**
 * POST /api/offerwall/missing-claim
 *
 * Allows a signed-in player who started an Earn Diamonds offer >= 24h ago
 * (`offerwall_user_activity`) with no credit yet to submit a 1-tap Missing
 * Diamonds support claim, deduplicated per `(user_id, provider, offer_id)`.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyDurableRateLimit, applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { missingCreditClaimLimit } from '../../../src/lib/security/crossServerCaps.mjs';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';
import {
  MISSING_CLAIM_MIN_AGE_MS,
  submitMissingDiamondsClaim,
} from '../../../src/lib/offerwall/missingClaim.mjs';

export { MISSING_CLAIM_MIN_AGE_MS, submitMissingDiamondsClaim };

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      requireServiceRoleKey('offerwall/missing-claim'),
    );
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;

  const stableId = stableOfferwallUserId(userId);
  if (!stableId) {
    return res.status(400).json({ error: 'Account id cannot be used with offerwalls' });
  }

  // A claim opens a ticket a person reads. The count lives in the database so a
  // new server cannot start the same account at zero. A repeat press of the
  // same task is answered as a duplicate and is still counted here only when
  // the route is asked; the ticket writer itself opens nothing twice.
  if (!(await applyDurableRateLimit(supabase, res, missingCreditClaimLimit({ userId: stableId })))) return;

  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const result = await submitMissingDiamondsClaim(supabase, {
    userId: stableId,
    provider: body.provider,
    offerId: body.offerId || body.offer_id,
    title: body.title || '',
    category: body.category || '',
  });

  res.setHeader('Cache-Control', 'private, no-store');
  return res.status(result.statusCode).json(result.body);
}
