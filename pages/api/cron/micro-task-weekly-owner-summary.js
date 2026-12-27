/**
 * GET/POST /api/cron/micro-task-weekly-owner-summary
 * Monday Chicago: store last week's owner summary and email daniel@smarter.poker.
 * force=1 runs now.
 */
import { validateCronAuth } from '../../../src/utils/cron-auth';
import { withCronHealth } from '../../../src/lib/cronHealth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { isChicagoMonday, previousChicagoWeekStart } from '../../../src/lib/offerwall/chicagoWeek.mjs';
import { runWeeklyOwnerSummary } from '../../../src/lib/offerwall/runWeeklyOwnerSummary.mjs';

export const config = { maxDuration: 60 };

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ success: false, error: 'Method not allowed' });
  }
  let authorized = false;
  try {
    authorized = validateCronAuth(req);
  } catch (error) {
    return res.status(500).json({ success: false, error: error?.message || 'CRON_SECRET not configured' });
  }
  if (!authorized) return res.status(401).json({ success: false, error: 'Unauthorized' });

  const force = String(req.query?.force || '') === '1';
  if (!force && !isChicagoMonday()) {
    return res.status(200).json({ success: true, skipped: true, reason: 'outside_chicago_monday' });
  }

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('cron/micro-task-weekly-owner-summary'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  try {
    const weekStart = String(req.query?.weekStart || previousChicagoWeekStart(Date.now()));
    const result = await runWeeklyOwnerSummary(supabase, { weekStart });
    if (!result.ok) return res.status(503).json({ success: false, ...result });
    return res.status(200).json({ success: true, ...result });
  } catch (error) {
    return res.status(500).json({ success: false, error: error?.message || 'weekly_owner_summary_failed' });
  }
}

export default withCronHealth('micro-task-weekly-owner-summary', handler);
