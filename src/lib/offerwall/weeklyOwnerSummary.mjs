/**
 * Monday owner summary: last Chicago week's revenue, Diamonds paid, top
 * offers, pulled offers, and partner problems. Built from the live ledger
 * and catalog, never from a made-up count.
 */
import { MICRO_TASK_PROVIDERS } from './engine/registry.mjs';
import { buildOwnerRevenueDashboard } from './ownerRevenueDashboard.mjs';
import { previousChicagoWeekStart, rowsInWeek, weekBounds } from './chicagoWeek.mjs';
import { cents } from './ledgerTotals.mjs';

export const OWNER_SUMMARY_EMAIL = 'daniel@smarter.poker';
export const SUMMARY_SELECT = 'id,week_start,payload,emailed_at,email_ok,email_error,created_at';

function pulledOffers(offers, weekStart) {
  const bounds = weekBounds(weekStart);
  if (!bounds) return [];
  return (Array.isArray(offers) ? offers : []).filter((row) => {
    const status = String(row?.status || '');
    if (status !== 'expired' && status !== 'hidden') return false;
    const ms = Date.parse(row?.updated_at || row?.last_seen_at || '');
    return Number.isFinite(ms) && ms >= bounds.start && ms < bounds.end;
  }).map((row) => ({
    id: row.id,
    provider: row.provider,
    offerId: row.offer_id,
    title: row.title || row.offer_id,
    status: String(row?.status || ''),
    hiddenReason: row.hidden_reason || null,
  }));
}

export function buildWeeklyOwnerSummary({
  ledgerRows = [],
  activityRows = [],
  offers = [],
  matchReport = null,
  killRows = [],
  weekStart,
  now = Date.now(),
} = {}) {
  const wanted = String(weekStart || previousChicagoWeekStart(now));
  if (!weekBounds(wanted)) {
    return { weekStart: wanted, error: 'week_invalid' };
  }
  const weekLedger = rowsInWeek(ledgerRows, wanted);
  const weekActivity = rowsInWeek(activityRows, wanted);
  const dash = buildOwnerRevenueDashboard({
    ledgerRows: weekLedger,
    activityRows: weekActivity,
    offers,
    month: null,
    now,
  });
  const topOffers = [...(dash.byOffer || [])]
    .sort((a, b) => (Number(b.netUsd) || 0) - (Number(a.netUsd) || 0))
    .slice(0, 10);
  const pulled = pulledOffers(offers, wanted);
  const partnerProblems = [];
  for (const row of matchReport?.byProvider || []) {
    if (row.flagged) {
      partnerProblems.push({
        provider: row.provider,
        kind: 'payout_mismatch',
        detail: `${row.name} ledger ${row.revenueUsd} USD vs reported ${row.reportedRevenueUsd} USD`,
      });
    } else if (row.status === 'manual_source_needed') {
      partnerProblems.push({
        provider: row.provider,
        kind: 'manual_source_needed',
        detail: `${row.name} has no publisher earnings API and no weekly report entered`,
      });
    }
  }
  for (const row of Array.isArray(killRows) ? killRows : []) {
    if (row?.killed === true) {
      partnerProblems.push({
        provider: row.provider,
        kind: 'partner_killed',
        detail: `${row.provider} is hidden by the owner kill switch`,
      });
    }
  }
  return {
    weekStart: wanted,
    revenueUsd: cents(dash.totals?.netUsd || 0),
    diamondsPaid: dash.totals?.diamondsPaidOut ?? 0,
    diamondsHeld: dash.totals?.diamondsHeld ?? 0,
    reversals: dash.totals?.reversals ?? 0,
    byProvider: dash.byProvider || [],
    topOffers,
    pulledOffers: pulled,
    partnerProblems,
    match: matchReport,
    builtAt: new Date(now).toISOString(),
  };
}

export function weeklyOwnerSummaryMail(summary) {
  const week = summary?.weekStart || '';
  const subject = `Micro Tasks Weekly Summary ${week}`;
  const problems = (summary?.partnerProblems || []).map((row) => `- ${row.kind}: ${row.detail}`).join('\n') || '- none';
  const tops = (summary?.topOffers || []).map((row) => `- ${row.provider} ${row.title}: $${Number(row.netUsd || 0).toFixed(2)}`).join('\n') || '- none';
  const pulled = (summary?.pulledOffers || []).slice(0, 20).map((row) => `- ${row.provider} ${row.title} (${row.status})`).join('\n') || '- none';
  const text = [
    `PIQ Training Inc weekly Micro Tasks summary for the Chicago week starting ${week}.`,
    `Revenue: $${Number(summary?.revenueUsd || 0).toFixed(2)}`,
    `Diamonds paid: ${summary?.diamondsPaid ?? 0}`,
    `Diamonds held: ${summary?.diamondsHeld ?? 0}`,
    `Reversals: ${summary?.reversals ?? 0}`,
    '',
    'Top offers:',
    tops,
    '',
    'Pulled offers:',
    pulled,
    '',
    'Partner problems:',
    problems,
    '',
    'Open /admin/micro-task-owner-ops for the same report.',
  ].join('\n');
  const html = `<pre>${text.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
  return { subject, text, html };
}

export function partnerName(id) {
  return MICRO_TASK_PROVIDERS.find((item) => item.id === id)?.name || id;
}
