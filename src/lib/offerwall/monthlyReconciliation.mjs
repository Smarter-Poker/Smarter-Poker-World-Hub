/**
 * Monthly partner reconciliation from the ledger, matched against a statement
 * the owner entered. History is never rewritten.
 */
import { MICRO_TASK_PROVIDERS } from './engine/registry.mjs';
import { cents, sumLedgerRows } from './ledgerTotals.mjs';

export const DISCREPANCY_USD = 0.01;

export function chicagoMonth(value) {
  const ms = typeof value === 'number' ? value : Date.parse(value || '');
  if (!Number.isFinite(ms)) return '';
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit',
  }).format(new Date(ms));
}

function chicagoHour(ms) {
  return Number(new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Chicago', hour: 'numeric', hourCycle: 'h23',
  }).format(new Date(ms)));
}

function chicagoMidnightUtc(year, month, day) {
  const ymd = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  for (const offset of ['-06:00', '-05:00']) {
    const ms = Date.parse(`${ymd}T00:00:00${offset}`);
    if (chicagoMonth(ms) === ymd.slice(0, 7) && chicagoHour(ms) === 0) return ms;
  }
  return Date.parse(`${ymd}T06:00:00.000Z`);
}

export function monthBounds(month) {
  const match = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const mon = Number(match[2]);
  if (mon < 1 || mon > 12) return null;
  const start = chicagoMidnightUtc(year, mon, 1);
  const nextYear = mon === 12 ? year + 1 : year;
  const nextMon = mon === 12 ? 1 : mon + 1;
  return { start, end: chicagoMidnightUtc(nextYear, nextMon, 1) };
}

export function rowsInMonth(rows, month, field = 'created_at') {
  const bounds = monthBounds(month);
  if (!bounds) return [];
  return (Array.isArray(rows) ? rows : []).filter((row) => {
    const ms = Date.parse(row?.[field] || '');
    return Number.isFinite(ms) && ms >= bounds.start && ms < bounds.end;
  });
}

function statementFor(statements, provider, month) {
  return (Array.isArray(statements) ? statements : []).find((row) => (
    String(row?.provider || '').trim().toLowerCase() === provider
    && String(row?.month || '').slice(0, 7) === month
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

export function buildMonthlyReconciliation({
  ledgerRows = [],
  statements = [],
  month,
  providers = MICRO_TASK_PROVIDERS,
} = {}) {
  const wanted = String(month || chicagoMonth(Date.now()));
  if (!monthBounds(wanted)) {
    return { month: wanted, error: 'month_invalid', byProvider: [], totals: null };
  }
  const monthRows = rowsInMonth(ledgerRows, wanted);
  const partnerIds = (Array.isArray(providers) ? providers : MICRO_TASK_PROVIDERS)
    .map((item) => String(item?.id || item || '').trim().toLowerCase())
    .filter(Boolean);

  const byProvider = partnerIds.map((provider) => {
    const sums = sumLedgerRows(monthRows.filter((row) => String(row.provider || '').trim().toLowerCase() === provider));
    const statement = statementFor(statements, provider, wanted);
    const revenue = discrepancy(sums.netUsd, statement?.reported_revenue_usd);
    const diamonds = statement?.reported_diamonds === null || statement?.reported_diamonds === undefined
      ? null
      : {
        ours: sums.diamondsGiven - sums.diamondsTakenBack,
        theirs: Math.trunc(Number(statement.reported_diamonds) || 0),
        delta: (sums.diamondsGiven - sums.diamondsTakenBack) - Math.trunc(Number(statement.reported_diamonds) || 0),
        flagged: (sums.diamondsGiven - sums.diamondsTakenBack) !== Math.trunc(Number(statement.reported_diamonds) || 0),
      };
    const reversals = discrepancy(sums.takenBackUsd, statement?.reported_reversals_usd);
    return {
      provider,
      name: MICRO_TASK_PROVIDERS.find((item) => item.id === provider)?.name || provider,
      revenueUsd: sums.netUsd,
      paidUsd: sums.paidUsd,
      takenBackUsd: sums.takenBackUsd,
      diamondsCredited: sums.diamondsGiven - sums.diamondsTakenBack,
      diamondsHeld: sums.diamondsHeld,
      reversals: sums.reversals,
      payments: sums.payments,
      screenouts: sums.screenouts,
      unknownPayments: sums.unknownPayments,
      statement: statement ? {
        reportedRevenueUsd: Number(statement.reported_revenue_usd),
        reportedDiamonds: statement.reported_diamonds,
        reportedReversalsUsd: statement.reported_reversals_usd,
        notes: statement.notes || '',
        enteredAt: statement.entered_at || null,
      } : null,
      revenueDiscrepancy: revenue,
      diamondsDiscrepancy: diamonds,
      reversalsDiscrepancy: reversals,
      flagged: Boolean(revenue?.flagged || diamonds?.flagged || reversals?.flagged),
    };
  });

  const totals = sumLedgerRows(monthRows);
  return {
    month: wanted,
    byProvider,
    totals: {
      revenueUsd: totals.netUsd,
      diamondsCredited: totals.diamondsGiven - totals.diamondsTakenBack,
      takenBackUsd: totals.takenBackUsd,
      reversals: totals.reversals,
    },
    flagged: byProvider.filter((row) => row.flagged).map((row) => row.provider),
  };
}

export function parseStatementInput(body = {}) {
  const provider = String(body.provider || '').trim().toLowerCase();
  const month = String(body.month || '').trim();
  const revenue = Number(body.reportedRevenueUsd);
  if (!provider || !monthBounds(month) || !Number.isFinite(revenue)) {
    return { error: 'provider, month (YYYY-MM) and reportedRevenueUsd are required' };
  }
  const diamonds = body.reportedDiamonds === '' || body.reportedDiamonds === undefined || body.reportedDiamonds === null
    ? null : Math.trunc(Number(body.reportedDiamonds));
  const reversals = body.reportedReversalsUsd === '' || body.reportedReversalsUsd === undefined || body.reportedReversalsUsd === null
    ? null : Number(body.reportedReversalsUsd);
  if (diamonds !== null && !Number.isFinite(diamonds)) return { error: 'reportedDiamonds must be a whole number' };
  if (reversals !== null && !Number.isFinite(reversals)) return { error: 'reportedReversalsUsd must be a number' };
  return {
    provider,
    month: `${month}-01`,
    reported_revenue_usd: cents(revenue),
    reported_diamonds: diamonds,
    reported_reversals_usd: reversals === null ? null : cents(reversals),
    notes: String(body.notes || '').slice(0, 500),
  };
}
