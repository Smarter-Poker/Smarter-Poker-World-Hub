/** Receipt-backed reporting only. This module never awards or adjusts currency. */
export const REWARD_INTEGRITY_SCHEMA = 'reward-integrity-v1';
export const REWARD_INTEGRITY_RPC = 'reward_integrity_snapshot_v1';

const STATES = new Set(['pass', 'attention', 'unknown']);
const REQUIRED_CHECKS = [
  'coverage', 'balance_mirrors', 'negative_balances', 'references', 'classification',
  'receipt_amount', 'budget_receipts', 'monthly_caps', 'historical_streak',
  'historical_missions', 'historical_duplicates', 'historical_mismatch',
  'mission_receipts', 'mission_pending', 'recovery_installation',
];

/** Incident selectors belong in private server configuration, never public source. */
export function rewardIntegrityCohorts(env = {}) {
  const read = name => {
    if (!env[name]?.trim()) return null;
    const values = env[name].split(',').map(value => value.trim());
    if (values.length !== 4 || new Set(values).size !== 4 || values.some(value => !/^[a-f0-9]{32}$/.test(value))) {
      throw new Error('Invalid private reward integrity cohort configuration');
    }
    return values;
  };
  return {
    p_streak_hashes: read('REWARD_INTEGRITY_STREAK_HASHES'),
    p_mission_hashes: read('REWARD_INTEGRITY_MISSION_HASHES'),
  };
}

function integer(value, name, { nullable = false, signed = false } = {}) {
  if (nullable && value === null) return null;
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || (!signed && value < 0)) {
    throw new Error(`Invalid financial snapshot field: ${name}`);
  }
  return value;
}

export function diamondUsd(value) {
  if (value === null) return null;
  return integer(value, 'diamonds', { signed: true }) / 100;
}

/** Do not turn an unavailable/malformed database answer into healthy zeroes. */
export function normalizeFinancialIntegritySnapshot(raw) {
  if (!raw || raw.schemaVersion !== REWARD_INTEGRITY_SCHEMA
      || typeof raw.generatedAt !== 'string' || !Number.isFinite(Date.parse(raw.generatedAt))
      || raw.timezone !== 'America/Chicago' || !/^\d{4}-\d{2}$/.test(raw.period || '')
      || typeof raw.outstanding?.truncated !== 'boolean'
      || typeof raw.flow?.truncated !== 'boolean'
      || !Array.isArray(raw.integrity?.checks) || !raw.integrity.checks.length
      || !Array.isArray(raw.integrity?.coverage) || !raw.integrity.coverage.length
      || !raw.integrity.coverage.every(item => typeof item === 'string' && item.length)
      || !Array.isArray(raw.topEarners) || !Array.isArray(raw.budgets?.engines)
      || raw.budgets.mode !== 'forecast' || typeof raw.budgets.truncated !== 'boolean'
      || raw.budgets.period !== raw.period
      || !Array.isArray(raw.notes) || !raw.notes.every(note => typeof note === 'string')) {
    throw new Error('Financial snapshot is unavailable or incompatible');
  }
  const checks = raw.integrity.checks.map(check => {
    if (!check || typeof check.key !== 'string' || typeof check.label !== 'string'
        || typeof check.reason !== 'string' || !STATES.has(check.status)
        || (check.status === 'pass' && check.count === null)) {
      throw new Error('Invalid financial integrity check');
    }
    return {
      key: check.key, label: check.label, status: check.status, reason: check.reason,
      count: integer(check.count, check.key, { nullable: true }),
      diamonds: integer(check.diamonds, `${check.key}.diamonds`, { nullable: true }),
    };
  });
  if (new Set(checks.map(check => check.key)).size !== checks.length) {
    throw new Error('Duplicate financial integrity check');
  }
  if (REQUIRED_CHECKS.some(key => !checks.some(check => check.key === key))) {
    throw new Error('Incomplete financial integrity check coverage');
  }
  const flow = { ...raw.flow };
  for (const key of ['issued24h', 'issued30d', 'redeemed24h', 'redeemed30d', 'credits24h',
    'credits30d', 'debits24h', 'debits30d', 'netFlow24h', 'netFlow30d', 'purchased24h',
    'purchased30d', 'rewardIssued24h', 'rewardIssued30d', 'refundCredits24h',
    'refundCredits30d', 'transferCredits24h', 'transferCredits30d']) {
    integer(flow[key], `flow.${key}`, { signed: key.startsWith('netFlow') });
    flow[`${key}Usd`] = diamondUsd(flow[key]);
  }
  integer(flow.ledgerRows, 'flow.ledgerRows');
  const outstanding = { ...raw.outstanding };
  integer(outstanding.diamonds, 'outstanding.diamonds', { signed: true });
  integer(outstanding.users, 'outstanding.users');
  outstanding.usd = diamondUsd(outstanding.diamonds);
  const recirculation = { ...raw.recirculation };
  for (const key of ['recirculated', 'leaked', 'transfers', 'clawbacks', 'unclassified']) {
    integer(recirculation[key], `recirculation.${key}`);
    recirculation[`${key}Usd`] = diamondUsd(recirculation[key]);
  }
  if (!Array.isArray(recirculation.byType) || !Array.isArray(recirculation.unclassifiedTypes)) {
    throw new Error('Invalid financial outflow breakdown');
  }
  if (recirculation.windowDays !== 30 || !recirculation.unclassifiedTypes.every(type => typeof type === 'string')) {
    throw new Error('Invalid financial outflow coverage');
  }
  recirculation.byType = recirculation.byType.map(row => {
    if (typeof row.type !== 'string' || !['recirculated', 'leaked', 'transfers', 'clawbacks', 'unclassified'].includes(row.bucket)) {
      throw new Error('Invalid financial outflow label');
    }
    return { ...row, diamonds: integer(row.diamonds, 'outflow.diamonds'), usd: diamondUsd(row.diamonds) };
  });
  const topEarners = raw.topEarners.map(row => {
    if (!['within', 'review', 'unknown'].includes(row.capStatus)
        || typeof row.userId !== 'string' || (row.username !== null && typeof row.username !== 'string')
        || typeof row.isVip !== 'boolean' || typeof row.overCap !== 'boolean'
        || row.capBasis !== 'current_calendar_month_catalog_actions') throw new Error('Invalid cap coverage');
    for (const key of ['diamonds', 'periodDiamonds', 'cappedDiamonds', 'monthlyCap', 'overCapBy']) {
      integer(row[key], `topEarners.${key}`);
    }
    integer(row.balance, 'topEarners.balance', { signed: true });
    return { ...row, usd: diamondUsd(row.diamonds), balanceUsd: diamondUsd(row.balance) };
  });
  const budgets = {
    ...raw.budgets,
    engines: raw.budgets.engines.map(row => {
      if (typeof row.engine !== 'string'
          || (row.percentUsed !== null && (typeof row.percentUsed !== 'number' || !Number.isFinite(row.percentUsed)))) {
        throw new Error('Invalid forecast label or percentage');
      }
      integer(row.budgetDiamonds, 'budget.plan', { nullable: true });
      integer(row.spentDiamonds, 'budget.actual', { signed: true });
      integer(row.remainingDiamonds, 'budget.remaining', { nullable: true, signed: true });
      if (!['unset', 'within_plan', 'above_plan'].includes(row.planStatus)) throw new Error('Invalid forecast');
      return { ...row, budgetUsd: diamondUsd(row.budgetDiamonds), spentUsd: diamondUsd(row.spentDiamonds) };
    }),
  };
  const outstandingEarned = {
    cases: integer(raw.integrity.outstandingEarned?.cases, 'outstandingEarned.cases', { nullable: true }),
    diamonds: integer(raw.integrity.outstandingEarned?.diamonds, 'outstandingEarned.diamonds', { nullable: true }),
    reviewCases: integer(raw.integrity.outstandingEarned?.reviewCases, 'outstandingEarned.reviewCases', { nullable: true }),
    totalComplete: raw.integrity.outstandingEarned?.totalComplete,
  };
  if (typeof outstandingEarned.totalComplete !== 'boolean'
      || (outstandingEarned.totalComplete && (outstandingEarned.cases === null || outstandingEarned.diamonds === null || outstandingEarned.reviewCases !== 0))) {
    throw new Error('Invalid historical outstanding coverage');
  }
  // A known discrepancy remains visible even when another check is unknown.
  const status = (checks.some(check => check.status === 'attention') || outstandingEarned.cases > 0 || outstandingEarned.reviewCases > 0) ? 'attention'
    : (checks.some(check => check.status === 'unknown') || flow.truncated || outstanding.truncated || budgets.truncated
      || outstandingEarned.cases === null || outstandingEarned.diamonds === null || !outstandingEarned.totalComplete)
      ? 'unknown' : 'verified';
  return {
    ...raw, outstanding, flow, recirculation, topEarners, budgets,
    budget: null, platformMonthlyBudgetConfig: null,
    integrity: { ...raw.integrity, status, checkedAt: raw.generatedAt, checks, outstandingEarned },
  };
}
