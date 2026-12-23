/**
 * POST /api/offerwalls/start
 * Record that the signed-in player started an offer.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { stableOfferwallUserId } from '../../../src/lib/offerwall/providers.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write || LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwalls/start'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  const stableId = stableOfferwallUserId(userId);
  if (!stableId) return res.status(400).json({ error: 'Account Id Cannot Be Used With Offerwalls' });

  const provider = String(req.body?.provider || '').trim();
  const offerId = String(req.body?.offerId || '').trim();
  const title = String(req.body?.title || '').trim().slice(0, 180);
  if (!provider || !offerId) return res.status(400).json({ error: 'Offer Is Required' });

  const { error } = await supabase.from('offerwall_user_activity').insert({
    user_id: stableId,
    provider,
    offer_id: offerId,
    event: 'start',
    title,
    repeatable: Boolean(req.body?.repeatable),
  });
  if (error) {
    console.warn('[offerwall] start record failed', error.message);
    return res.status(500).json({ error: 'Offer Start Could Not Be Saved' });
  }
  return res.status(200).json({ ok: true });
}
