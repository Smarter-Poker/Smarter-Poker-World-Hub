/**
 * Tax and books CSV exports for PIQ Training Inc (C Corporation).
 * Per partner, by Chicago month or year. Reads the ledger; never writes it.
 */
import { MICRO_TASK_PROVIDERS } from './engine/registry.mjs';
import { cents, sumLedgerRows } from './ledgerTotals.mjs';
import { monthBounds, rowsInMonth } from './monthlyReconciliation.mjs';
import { rowsInYear, yearBounds } from './chicagoWeek.mjs';

export const BOOKS_COMPANY = 'PIQ Training Inc';
export const BOOKS_ENTITY = 'C Corporation';

function csvEscape(value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function partnerRows(ledgerRows, providers) {
  const ids = (Array.isArray(providers) ? providers : MICRO_TASK_PROVIDERS)
    .map((item) => String(item?.id || item || '').trim().toLowerCase())
    .filter(Boolean);
  return ids.map((provider) => {
    const sums = sumLedgerRows(ledgerRows.filter((row) => String(row.provider || '').trim().toLowerCase() === provider));
    return {
      provider,
      name: MICRO_TASK_PROVIDERS.find((item) => item.id === provider)?.name || provider,
      payments: sums.payments,
      reversals: sums.reversals,
      paidUsd: sums.paidUsd,
      takenBackUsd: sums.takenBackUsd,
      netUsd: sums.netUsd,
      diamondsPaidOut: sums.diamondsGiven - sums.diamondsTakenBack,
      diamondsHeld: sums.diamondsHeld,
      diamondsTakenBack: sums.diamondsTakenBack,
    };
  });
}

export function buildBooksExport({
  ledgerRows = [],
  period = 'month',
  month = null,
  year = null,
  provider = null,
  providers = MICRO_TASK_PROVIDERS,
} = {}) {
  const wantedProvider = provider ? String(provider).trim().toLowerCase() : null;
  let windowRows = [];
  let label = '';
  if (period === 'year') {
    const bounds = yearBounds(year);
    if (!bounds) return { error: 'year_invalid' };
    windowRows = rowsInYear(ledgerRows, bounds.year);
    label = String(bounds.year);
  } else {
    if (!monthBounds(month)) return { error: 'month_invalid' };
    windowRows = rowsInMonth(ledgerRows, month);
    label = String(month);
  }
  if (wantedProvider) {
    windowRows = windowRows.filter((row) => String(row.provider || '').trim().toLowerCase() === wantedProvider);
  }
  const byProvider = partnerRows(windowRows, wantedProvider ? [{ id: wantedProvider }] : providers);
  const totals = sumLedgerRows(windowRows);
  return {
    company: BOOKS_COMPANY,
    entity: BOOKS_ENTITY,
    period,
    label,
    provider: wantedProvider,
    byProvider,
    totals: {
      payments: totals.payments,
      reversals: totals.reversals,
      paidUsd: totals.paidUsd,
      takenBackUsd: totals.takenBackUsd,
      netUsd: cents(totals.netUsd),
      diamondsPaidOut: totals.diamondsGiven - totals.diamondsTakenBack,
      diamondsHeld: totals.diamondsHeld,
    },
  };
}

export function booksExportCsv(report) {
  if (!report || report.error) return '';
  const header = [
    'company', 'entity', 'period', 'label', 'provider', 'partner_name',
    'payments', 'reversals', 'paid_usd', 'taken_back_usd', 'net_usd',
    'diamonds_paid_out', 'diamonds_held', 'diamonds_taken_back',
  ];
  const lines = [header.join(',')];
  for (const row of report.byProvider || []) {
    lines.push([
      report.company, report.entity, report.period, report.label, row.provider, row.name,
      row.payments, row.reversals, row.paidUsd, row.takenBackUsd, row.netUsd,
      row.diamondsPaidOut, row.diamondsHeld, row.diamondsTakenBack,
    ].map(csvEscape).join(','));
  }
  lines.push([
    report.company, report.entity, report.period, report.label, 'ALL', 'All Partners',
    report.totals.payments, report.totals.reversals, report.totals.paidUsd, report.totals.takenBackUsd,
    report.totals.netUsd, report.totals.diamondsPaidOut, report.totals.diamondsHeld, '',
  ].map(csvEscape).join(','));
  return `${lines.join('\n')}\n`;
}

export function booksExportFilename(report) {
  const partner = report?.provider || 'all-partners';
  return `piq-training-inc-micro-tasks-${report?.period || 'month'}-${report?.label || 'unknown'}-${partner}.csv`;
}
