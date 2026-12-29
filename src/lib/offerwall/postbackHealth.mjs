/**
 * Per-partner postback health from real ledger, inbox and activity rows.
 *
 * Silence is judged against that partner's own recent rate. A partner that
 * has never sent a postback has no baseline, so silence is not claimed.
 * A start or a missing-reward claim is never a payment.
 */
import { MICRO_TASK_PROVIDERS } from './engine/registry.mjs';

export const BASELINE_DAYS = 14;
export const LOOKBACK_MS = 24 * 3_600_000;
export const RATE_DROP_FRACTION = 0.25;
export const MIN_BASELINE_POSTBACKS = 3;
export const START_CREDIT_WINDOW_MS = 7 * 24 * 3_600_000;
export const CLAIM_CREDIT_WINDOW_MS = 48 * 3_600_000;
export const UNSETTLED_INBOX_MS = 6 * 3_600_000;

const FIRST_PARTY = new Set(['smarter', 'smarterpoker']);
const PAID_EVENTS = new Set(['credit', 'completion', 'payout', 'screened_out']);

function normalizePaidOfferId(provider, rawOfferId) {
  const raw = String(rawOfferId || '').trim();
  if (!raw || !provider) return raw;
  const prefix = `${provider}:`;
  return raw.toLowerCase().startsWith(prefix)
    ? raw.slice(prefix.length).trim()
    : raw;
}

function normalizedPaidActivityKey(userId, rawProvider, rawOfferId) {
  const uid = String(userId || '').trim();
  const provider = String(rawProvider || '').trim().toLowerCase();
  const offerId = normalizePaidOfferId(provider, rawOfferId);
  return `${uid}|${provider}|${offerId}`;
}

const stamp = (value) => {
  const ms = Date.parse(value || '');
  return Number.isFinite(ms) ? ms : null;
};

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function chicagoDay(ms) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(ms));
}

function arrivalKey(provider, transactionId, kind) {
  return `${provider}|${transactionId}|${kind || 'credit'}`;
}

/** Unique partner messages: inbox arrivals plus ledger rows the inbox never stored. */
export function collectPostbackArrivals({ ledgerRows = [], inboxRows = [] } = {}) {
  const seen = new Set();
  const arrivals = [];
  for (const row of Array.isArray(inboxRows) ? inboxRows : []) {
    const provider = String(row?.provider || '').trim().toLowerCase();
    const at = stamp(row?.received_at);
    if (!provider || at === null) continue;
    const key = arrivalKey(provider, row.transaction_id, row.kind);
    seen.add(key);
    arrivals.push({ provider, at, transactionId: row.transaction_id, source: 'inbox' });
  }
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    const provider = String(row?.provider || '').trim().toLowerCase();
    const at = stamp(row?.created_at);
    if (!provider || at === null) continue;
    const key = arrivalKey(provider, row.transaction_id, row.kind);
    if (seen.has(key)) continue;
    seen.add(key);
    arrivals.push({ provider, at, transactionId: row.transaction_id, source: 'ledger' });
  }
  return arrivals;
}

function paidKeys(activityRows) {
  const keys = new Set();
  for (const row of Array.isArray(activityRows) ? activityRows : []) {
    if (!PAID_EVENTS.has(row?.event)) continue;
    keys.add(normalizedPaidActivityKey(row.user_id, row.provider, row.offer_id));
  }
  return keys;
}

export function buildPostbackHealth({
  ledgerRows = [],
  inboxRows = [],
  activityRows = [],
  providers = MICRO_TASK_PROVIDERS,
  now = Date.now(),
} = {}) {
  const arrivals = collectPostbackArrivals({ ledgerRows, inboxRows });
  const paid = paidKeys(activityRows);
  const nowMs = typeof now === 'number' ? now : Date.parse(now) || Date.now();
  const lookbackStart = nowMs - LOOKBACK_MS;
  const baselineStart = nowMs - BASELINE_DAYS * 24 * 3_600_000;
  const today = chicagoDay(nowMs);

  const partnerIds = (Array.isArray(providers) ? providers : MICRO_TASK_PROVIDERS)
    .map((item) => String(item?.id || item || '').trim().toLowerCase())
    .filter((id) => id && !FIRST_PARTY.has(id));

  const byProvider = partnerIds.map((provider) => {
    const mine = arrivals.filter((row) => row.provider === provider);
    const last = mine.reduce((best, row) => (best === null || row.at > best ? row.at : best), null);
    const last24h = mine.filter((row) => row.at >= lookbackStart && row.at <= nowMs).length;
    const daily = new Map();
    for (let day = 1; day <= BASELINE_DAYS; day += 1) {
      daily.set(chicagoDay(nowMs - day * 24 * 3_600_000), 0);
    }
    let baselineTotal = 0;
    for (const row of mine) {
      if (row.at < baselineStart || row.at >= lookbackStart) continue;
      const day = chicagoDay(row.at);
      if (day === today) continue;
      if (!daily.has(day)) continue;
      daily.set(day, daily.get(day) + 1);
      baselineTotal += 1;
    }
    const medianDaily = median([...daily.values()]);
    const hasBaseline = baselineTotal >= MIN_BASELINE_POSTBACKS && medianDaily > 0;

    let status = 'ok';
    if (!hasBaseline) status = 'no_baseline';
    else if (last24h === 0) status = 'silent';
    else if (last24h < medianDaily * RATE_DROP_FRACTION) status = 'rate_drop';

    const overdueStarts = [];
    const overdueClaims = [];
    for (const row of Array.isArray(activityRows) ? activityRows : []) {
      if (String(row?.provider || '').trim().toLowerCase() !== provider) continue;
      const at = stamp(row.created_at);
      if (at === null) continue;
      const key = normalizedPaidActivityKey(row.user_id, provider, row.offer_id);
      if (paid.has(key)) continue;
      if (row.event === 'start' && nowMs - at > START_CREDIT_WINDOW_MS) {
        overdueStarts.push({
          userId: row.user_id, offerId: row.offer_id, startedAt: row.created_at,
        });
      }
      if (row.event === 'missing_claim' && nowMs - at > CLAIM_CREDIT_WINDOW_MS) {
        overdueClaims.push({
          userId: row.user_id, offerId: row.offer_id, claimedAt: row.created_at,
        });
      }
    }

    const unsettled = (Array.isArray(inboxRows) ? inboxRows : []).filter((row) => {
      if (String(row?.provider || '').trim().toLowerCase() !== provider) return false;
      if (row.settled_at) return false;
      const at = stamp(row.received_at);
      return at !== null && nowMs - at > UNSETTLED_INBOX_MS;
    }).map((row) => ({
      transactionId: row.transaction_id, receivedAt: row.received_at, kind: row.kind,
    }));

    return {
      provider,
      name: MICRO_TASK_PROVIDERS.find((item) => item.id === provider)?.name || provider,
      status,
      lastPostbackAt: last ? new Date(last).toISOString() : null,
      last24hCount: last24h,
      baselineMedianDaily: Math.round(medianDaily * 100) / 100,
      baselinePostbacks: baselineTotal,
      overdueStarts: overdueStarts.length,
      overdueClaims: overdueClaims.length,
      unsettledInbox: unsettled.length,
      overdueStartRows: overdueStarts.slice(0, 50),
      overdueClaimRows: overdueClaims.slice(0, 50),
      unsettledRows: unsettled.slice(0, 50),
    };
  });

  const problems = byProvider.filter((row) => (
    row.status === 'silent' || row.status === 'rate_drop'
    || row.overdueStarts > 0 || row.overdueClaims > 0 || row.unsettledInbox > 0
  ));

  return {
    readAt: new Date(nowMs).toISOString(),
    byProvider,
    problems,
    silent: byProvider.filter((row) => row.status === 'silent').map((row) => row.provider),
    rateDrop: byProvider.filter((row) => row.status === 'rate_drop').map((row) => row.provider),
  };
}
