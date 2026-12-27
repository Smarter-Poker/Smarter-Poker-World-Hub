/**
 * GET /api/admin/micro-task-weekly-summary
 * Last stored Monday owner summary, or a live build of the requested week.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { ACTIVITY_OWNER_SELECT, LEDGER_OWNER_SELECT, readAllOrNull, selectOrNull } from '../../../src/lib/offerwall/ownerOpsRead.mjs';
import { previousChicagoWeekStart } from '../../../src/lib/offerwall/chicagoWeek.mjs';
import { WEEKLY_REPORT_SELECT, buildWeeklyPayoutMatch } from '../../../src/lib/offerwall/weeklyPayoutMatch.mjs';
import { KILL_SELECT } from '../../../src/lib/offerwall/partnerKillSwitch.mjs';
import { SUMMARY_SELECT, buildWeeklyOwnerSummary } from '../../../src/lib/offerwall/weeklyOwnerSummary.mjs';

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-weekly-summary'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  const weekStart = String(req.query?.weekStart || previousChicagoWeekStart(Date.now()));
  const stored = await supabase
    .from('offerwall_weekly_owner_summaries')
    .select(SUMMARY_SELECT)
    .eq('week_start', weekStart)
    .maybeSingle();

  const [ledgerRows, activityRows, offers, weeklyReports, killRows] = await Promise.all([
    readAllOrNull(() => supabase.from('offerwall_ledger').select(LEDGER_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_user_activity').select(ACTIVITY_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('micro_task_offers').select('id,provider,offer_id,title,status,hidden_reason,updated_at,last_seen_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_partner_weekly_reports').select(WEEKLY_REPORT_SELECT).order('week_start').order('provider')),
    selectOrNull(supabase.from('micro_task_partner_kills').select(KILL_SELECT)),
  ]);
  res.setHeader('Cache-Control', 'private, no-store');
  if (ledgerRows === null || activityRows === null) {
    return res.status(503).json({ error: 'The Payment Ledger Could Not Be Read', summary: null });
  }
  const matchReport = await buildWeeklyPayoutMatch({
    ledgerRows,
    weeklyReports: weeklyReports || [],
    weekStart,
  });
  const live = buildWeeklyOwnerSummary({
    ledgerRows,
    activityRows,
    offers: offers || [],
    matchReport,
    killRows: killRows || [],
    weekStart,
  });
  if (live.error) return res.status(400).json({ error: live.error, summary: null });
  return res.status(200).json({
    summary: live,
    stored: stored.error ? null : stored.data,
    storedReadable: !stored.error,
  });
}

export default withAdminSecondFactor(handler);
