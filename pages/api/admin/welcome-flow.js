/**
 * GET /api/admin/welcome-flow
 * How many new players reached each first-sign-in screen, by lane, over 7 and
 * 30 days (public.fn_welcome_flow_summary). Counts only, never who.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/welcome-flow'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }
  res.setHeader('Cache-Control', 'private, no-store');
  const windows = await Promise.all([7, 30].map(async (days) => {
    const { data, error } = await supabase.rpc('fn_welcome_flow_summary', { p_days: days });
    return error || !data ? null : { days, lanes: data };
  }));
  // Zeros are a claim. An unread count says so.
  if (windows.includes(null)) return res.status(503).json({ error: 'The Counts Could Not Be Read. Please Try Again.' });
  return res.status(200).json({ windows });
}

export default withAdminSecondFactor(handler);
