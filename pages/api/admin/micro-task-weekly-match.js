/**
 * GET/POST /api/admin/micro-task-weekly-match
 * Weekly ledger vs partner report. POST stores an owner-entered weekly report.
 * Monthly reconciliation is unchanged. The ledger is never rewritten.
 */
import { withAdminSecondFactor } from '../../../src/lib/adminSecondFactor.js';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { LEDGER_OWNER_SELECT, readAllOrNull } from '../../../src/lib/offerwall/ownerOpsRead.mjs';
import { previousChicagoWeekStart } from '../../../src/lib/offerwall/chicagoWeek.mjs';
import {
  WEEKLY_REPORT_SELECT,
  buildWeeklyPayoutMatch,
  parseWeeklyReportInput,
} from '../../../src/lib/offerwall/weeklyPayoutMatch.mjs';

async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

  let supabase;
  try {
    supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('admin/micro-task-weekly-match'));
  } catch (error) {
    return sendServiceKeyMissing(res, error);
  }

  if (req.method === 'POST') {
    const parsed = parseWeeklyReportInput(req.body && typeof req.body === 'object' ? req.body : {});
    if (parsed.error) return res.status(400).json({ error: parsed.error });
    const enteredBy = req.adminSecondFactor?.userId || null;
    const { data, error } = await supabase
      .from('offerwall_partner_weekly_reports')
      .upsert({
        ...parsed,
        entered_by: enteredBy,
        entered_at: new Date().toISOString(),
      }, { onConflict: 'provider,week_start' })
      .select(WEEKLY_REPORT_SELECT)
      .maybeSingle();
    if (error) throw error;
    res.setHeader('Cache-Control', 'private, no-store');
    return res.status(200).json({ saved: data });
  }

  const weekStart = String(req.query?.weekStart || previousChicagoWeekStart(Date.now()));
  const [ledgerRows, weeklyReports] = await Promise.all([
    readAllOrNull(() => supabase.from('offerwall_ledger').select(LEDGER_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_partner_weekly_reports').select(WEEKLY_REPORT_SELECT).order('week_start').order('provider')),
  ]);
  res.setHeader('Cache-Control', 'private, no-store');
  if (ledgerRows === null) {
    return res.status(503).json({ error: 'The Payment Ledger Could Not Be Read', report: null });
  }
  const report = await buildWeeklyPayoutMatch({
    ledgerRows,
    weeklyReports: weeklyReports || [],
    weekStart,
  });
  if (report.error) return res.status(400).json({ error: report.error, report: null });
  return res.status(200).json({ ...report, reportsReadable: weeklyReports !== null });
}

export default withAdminSecondFactor(handler);
