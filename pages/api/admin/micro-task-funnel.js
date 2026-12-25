/**
 * GET /api/admin/micro-task-funnel
 * Players who opened Promotions, opened, started, finished and were paid for a
 * Micro Task, over 7 and 30 days, per partner and per task. Counts only.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { FUNNEL_NOTES, readFunnel } from '../../../src/lib/offerwall/funnel.mjs';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-funnel'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  const windows = await readFunnel(supabase);
  res.setHeader('Cache-Control', 'private, no-store');
  // A funnel of zeros is a claim. An unread one says so.
  if (!windows) return res.status(503).json({ error: 'The Funnel Could Not Be Read. Please Try Again.' });
  return res.status(200).json({ windows, notes: FUNNEL_NOTES });
}

export default withAdminSecondFactor(handler);
