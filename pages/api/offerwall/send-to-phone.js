/**
 * POST /api/offerwall/send-to-phone { offerId } -> { ok, sent, link }
 * Sends the signed-in player's own devices a push that opens one Micro Task.
 * The player comes from the session. A device or a number is never accepted.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyDurableRateLimit, applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { TO_PHONE_PER_HOUR, sendTaskToPhone } from '../../../src/lib/offerwall/sendToPhone.mjs';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/send-to-phone'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;

  res.setHeader('Cache-Control', 'private, no-store');
  const result = await sendTaskToPhone(supabase, { userId, offerId: req.body?.offerId }, {
    maySend: () => applyDurableRateLimit(supabase, res, { key: `micro-task-to-phone:u:${userId}`, max: TO_PHONE_PER_HOUR, windowSeconds: 3600 }),
  });
  if (!result) return undefined;
  return res.status(result.statusCode).json(result.body);
}
