/**
 * Weekly partner payout matching. Ledger totals for one Chicago week are
 * compared with a partner API report when one exists, otherwise with a
 * weekly report the owner entered, otherwise flagged manual_source_needed.
 * Monthly reconciliation is unchanged.
 */
import { MICRO_TASK_PROVIDERS } from './engine/registry.mjs';
import { cents, sumLedgerRows } from './ledgerTotals.mjs';
import { DISCREPANCY_USD } from './monthlyReconciliation.mjs';
import { previousChicagoWeekStart, rowsInWeek, weekBounds } from './chicagoWeek.mjs';
import { MANUAL_SOURCE_NEEDED, fetchPartnerWeeklyEarnings, partnerEarningsSource } from './partnerEarningsSources.mjs';

export const WEEKLY_REPORT_SELECT = 'id,provider,week_start,reported_revenue_usd,reported_diamonds,reported_reversals_usd,notes,entered_by,entered_at,source';
export const WEEKLY_MATCH_SELECT = 'id,week_start,provider,ledger_revenue_usd,ledger_diamonds,ledger_reversals_usd,reported_revenue_usd,reported_diamonds,reported_reversals_usd,source,status,flagged,delta_usd,matched_at';

function reportFor(reports, provider, weekStart) {
  return (Array.isArray(reports) ? reports : []).find((row) => (
    String(row?.provider || '').trim().toLowerCase() === provider
    && String(row?.week_start || '').slice(0, 10) === weekStart
  )) || null;
}

function discrepancy(ours, theirs) {
  if (theirs === null || theirs === undefined || theirs === '') return null;
  const delta = cents(Number(ours) - Number(theirs));
  return {
    ours: cents(Number(ours) || 0),
    theirs: cents(Number(theirs) || 0),
    delta,
    flagged: Math.abs(delta) > DISCREPANCY_USD,
  };
}

export function parseWeeklyReportInput(body = {}) {
  const provider = String(body.provider || '').trim().toLowerCase();
  const weekStart = String(body.weekStart || body.week_start || '').slice(0, 10);
  const revenue = Number(body.reportedRevenueUsd);
  if (!provider || !weekBounds(weekStart) || !Number.isFinite(revenue)) {
    return { error: 'provider, weekStart (Monday YYYY-MM-DD) and reportedRevenueUsd are required' };
  }
  const diamonds = body.reportedDiamonds === '' || body.reportedDiamonds === undefined || body.reportedDiamonds === null
    ? null : Math.trunc(Number(body.reportedDiamonds));
  const reversals = body.reportedReversalsUsd === '' || body.reportedReversalsUsd === undefined || body.reportedReversalsUsd === null
    ? null : Number(body.reportedReversalsUsd);
  if (diamonds !== null && !Number.isFinite(diamonds)) return { error: 'reportedDiamonds must be a whole number' };
  if (reversals !== null && !Number.isFinite(reversals)) return { error: 'reportedReversalsUsd must be a number' };
  return {
    provider,
    week_start: weekStart,
    reported_revenue_usd: cents(revenue),
    reported_diamonds: diamonds,
    reported_reversals_usd: reversals === null ? null : cents(reversals),
    notes: String(body.notes || '').slice(0, 500),
    source: 'owner_entered',
  };
}

export async function buildWeeklyPayoutMatch({
  ledgerRows = [],
  weeklyReports = [],
  weekStart,
  providers = MICRO_TASK_PROVIDERS,
  env = process.env,
  fetchEarnings = fetchPartnerWeeklyEarnings,
} = {}) {
  const wanted = String(weekStart || previousChicagoWeekStart(Date.now()));
  if (!weekBounds(wanted)) {
    return { weekStart: wanted, error: 'week_invalid', byProvider: [], totals: null, flagged: [] };
  }
  const weekRows = rowsInWeek(ledgerRows, wanted);
  const partnerIds = (Array.isArray(providers) ? providers : MICRO_TASK_PROVIDERS)
    .map((item) => String(item?.id || item || '').trim().toLowerCase())
    .filter(Boolean);

  const byProvider = [];
  for (const provider of partnerIds) {
    const sums = sumLedgerRows(weekRows.filter((row) => String(row.provider || '').trim().toLowerCase() === provider));
    const sourceInfo = partnerEarningsSource(provider);
    const api = await fetchEarnings(provider, wanted, env);
    const entered = reportFor(weeklyReports, provider, wanted);
    let source = MANUAL_SOURCE_NEEDED;
    let reportedRevenue = null;
    let reportedDiamonds = null;
    let reportedReversals = null;
    if (api?.ok && api.reportedRevenueUsd !== null && api.reportedRevenueUsd !== undefined) {
      source = 'partner_api';
      reportedRevenue = api.reportedRevenueUsd;
      reportedDiamonds = api.reportedDiamonds ?? null;
      reportedReversals = api.reportedReversalsUsd ?? null;
    } else if (entered) {
      source = entered.source || 'owner_entered';
      reportedRevenue = entered.reported_revenue_usd;
      reportedDiamonds = entered.reported_diamonds;
      reportedReversals = entered.reported_reversals_usd;
    }
    const revenue = discrepancy(sums.netUsd, reportedRevenue);
    const diamonds = reportedDiamonds === null || reportedDiamonds === undefined
      ? null
      : {
        ours: sums.diamondsGiven - sums.diamondsTakenBack,
        theirs: Math.trunc(Number(reportedDiamonds) || 0),
        delta: (sums.diamondsGiven - sums.diamondsTakenBack) - Math.trunc(Number(reportedDiamonds) || 0),
        flagged: (sums.diamondsGiven - sums.diamondsTakenBack) !== Math.trunc(Number(reportedDiamonds) || 0),
      };
    const reversals = discrepancy(sums.takenBackUsd, reportedReversals);
    const flagged = Boolean(revenue?.flagged || diamonds?.flagged || reversals?.flagged);
    const status = source === MANUAL_SOURCE_NEEDED
      ? MANUAL_SOURCE_NEEDED
      : (flagged ? 'mismatch' : 'matched');
    byProvider.push({
      provider,
      name: MICRO_TASK_PROVIDERS.find((item) => item.id === provider)?.name || provider,
      revenueUsd: sums.netUsd,
      diamondsCredited: sums.diamondsGiven - sums.diamondsTakenBack,
      takenBackUsd: sums.takenBackUsd,
      payments: sums.payments,
      source,
      sourceReason: sourceInfo.reason,
      reportedRevenueUsd: reportedRevenue,
      reportedDiamonds,
      reportedReversalsUsd: reportedReversals,
      revenueDiscrepancy: revenue,
      diamondsDiscrepancy: diamonds,
      reversalsDiscrepancy: reversals,
      flagged,
      status,
    });
  }

  const totals = sumLedgerRows(weekRows);
  return {
    weekStart: wanted,
    byProvider,
    totals: {
      revenueUsd: totals.netUsd,
      diamondsCredited: totals.diamondsGiven - totals.diamondsTakenBack,
      takenBackUsd: totals.takenBackUsd,
    },
    flagged: byProvider.filter((row) => row.flagged).map((row) => row.provider),
    manualSourceNeeded: byProvider.filter((row) => row.status === MANUAL_SOURCE_NEEDED).map((row) => row.provider),
  };
}
