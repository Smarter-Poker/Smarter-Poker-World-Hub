/**
 * GET /api/admin/micro-task-postback-health
 * Per-partner postback rate, silence, overdue credits and unsettled inbox rows.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { runPostbackHealthCheck } from '../../../src/lib/offerwall/runPostbackHealthCheck.mjs';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-postback-health'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const result = await runPostbackHealthCheck(supabase, { recordAlerts: false });
  res.setHeader('Cache-Control', 'private, no-store');
  if (!result.ok) {
    return res.status(503).json({ error: 'Postback Health Could Not Be Read', health: null });
  }
  return res.status(200).json(result.health);
}

export default withAdminSecondFactor(handler);
