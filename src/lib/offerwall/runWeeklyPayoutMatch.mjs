/**
 * Run weekly payout matching, store the result, and alert on mismatches.
 * Never writes the ledger.
 */
import { LEDGER_OWNER_SELECT, readAllOrNull } from './ownerOpsRead.mjs';
import { WEEKLY_REPORT_SELECT, buildWeeklyPayoutMatch } from './weeklyPayoutMatch.mjs';
import { previousChicagoWeekStart } from './chicagoWeek.mjs';
import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const WEEKLY_MATCH_SOURCE = 'worldhub.offerwall-weekly-payout-match';
export const MISMATCH_ALERT = 'OfferwallWeeklyPayoutMismatch';
export const MANUAL_ALERT = 'OfferwallWeeklyManualSourceNeeded';

export async function runWeeklyPayoutMatch(supabase, {
  weekStart = previousChicagoWeekStart(Date.now()),
  env = process.env,
  record = recordOperationalAlerts,
  openIds = openFiringAlertIds,
} = {}) {
  const [ledgerRows, weeklyReports] = await Promise.all([
    readAllOrNull(() => supabase.from('offerwall_ledger').select(LEDGER_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_partner_weekly_reports').select(WEEKLY_REPORT_SELECT).order('week_start').order('provider')),
  ]);
  if (ledgerRows === null) {
    return { ok: false, error: 'ledger_unreadable', report: null };
  }
  const report = await buildWeeklyPayoutMatch({
    ledgerRows,
    weeklyReports: weeklyReports || [],
    weekStart,
    env,
  });
  if (report.error) return { ok: false, error: report.error, report };

  for (const row of report.byProvider) {
    const { error } = await supabase.from('offerwall_weekly_payout_matches').upsert({
      week_start: report.weekStart,
      provider: row.provider,
      ledger_revenue_usd: row.revenueUsd,
      ledger_diamonds: row.diamondsCredited,
      ledger_reversals_usd: row.takenBackUsd,
      reported_revenue_usd: row.reportedRevenueUsd,
      reported_diamonds: row.reportedDiamonds,
      reported_reversals_usd: row.reportedReversalsUsd,
      source: row.source,
      status: row.status,
      flagged: row.flagged,
      delta_usd: row.revenueDiscrepancy?.delta ?? null,
      matched_at: new Date().toISOString(),
    }, { onConflict: 'provider,week_start' });
    if (error) throw error;
  }

  const firing = [];
  for (const row of report.byProvider) {
    if (row.flagged) {
      firing.push({
        source: WEEKLY_MATCH_SOURCE,
        alertname: MISMATCH_ALERT,
        event_key: alertEventKey({ alert: MISMATCH_ALERT, provider: row.provider, week: report.weekStart }),
        status: 'firing',
        severity: 'error',
        payload: {
          problem_key: `${MISMATCH_ALERT}:${row.provider}:${report.weekStart}`,
          provider: row.provider,
          weekStart: report.weekStart,
          summary: `${row.name} weekly ledger ${row.revenueUsd} USD does not match reported ${row.reportedRevenueUsd} USD.`,
        },
      });
    }
  }
  if (firing.length) await record(firing);

  for (const row of report.byProvider) {
    if (row.flagged) continue;
    const ids = await openIds({
      source: WEEKLY_MATCH_SOURCE,
      alertname: MISMATCH_ALERT,
      field: 'problem_key',
      value: `${MISMATCH_ALERT}:${row.provider}:${report.weekStart}`,
    });
    if (!ids.length) continue;
    await record([{
      source: WEEKLY_MATCH_SOURCE,
      alertname: MISMATCH_ALERT,
      event_key: `${MISMATCH_ALERT}:${row.provider}:${report.weekStart}:resolved:${ids.join(',')}`,
      status: 'resolved',
      severity: 'info',
      payload: { problem_key: `${MISMATCH_ALERT}:${row.provider}:${report.weekStart}`, resolves_event_ids: ids },
    }]);
  }

  return { ok: true, report, reportsReadable: weeklyReports !== null };
}
