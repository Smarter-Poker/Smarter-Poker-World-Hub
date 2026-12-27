/**
 * GET /api/offerwall/comeback
 * POST /api/offerwall/comeback { optOut }
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { requireAuth } from '../../../src/lib/rewards/auth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { readComebackOptOut, saveComebackOptOut } from '../../../src/lib/offerwall/comebackNudges.mjs';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;
  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('offerwall/comeback'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const userId = await requireAuth(req, res, supabase);
  if (!userId) return;
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method === 'GET') {
    return res.status(200).json({ optOut: await readComebackOptOut(supabase, userId) });
  }
  const saved = await saveComebackOptOut(supabase, userId, req.body?.optOut === true);
  if (!saved.ok) return res.status(503).json({ ok: false, error: 'Comeback Choice Could Not Be Saved.' });
  return res.status(200).json(saved);
}
