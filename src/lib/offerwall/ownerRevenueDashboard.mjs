/**
 * Owner revenue dashboard: per partner and per offer, from the ledger joined
 * to activity for the offer id. Profit per active player uses distinct players
 * who started or were paid in the same window.
 */
import { offerIdFromPostback } from './activity.mjs';
import { MICRO_TASK_PROVIDERS } from './engine/registry.mjs';
import { cents, emptyLedgerSums, finishLedgerSums, addLedgerRow, refusedReversalKeys } from './ledgerTotals.mjs';
import { chicagoMonth, rowsInMonth } from './monthlyReconciliation.mjs';

function offerKeyFor(row, activityByTx) {
  const provider = String(row.provider || '').trim().toLowerCase();
  const tx = String(row.transaction_id || row.reference_id || '');
  const activity = activityByTx.get(`${provider}|${tx}`);
  if (activity?.offer_id) return String(activity.offer_id);
  const payload = row.raw_payload && typeof row.raw_payload === 'object' ? row.raw_payload : {};
  const fromPostback = offerIdFromPostback(provider, payload.query, payload.body);
  if (fromPostback) return fromPostback;
  return 'unknown';
}

function titleFor(provider, offerId, activityRows, offers) {
  const activity = (Array.isArray(activityRows) ? activityRows : []).find((row) => (
    String(row.provider || '').trim().toLowerCase() === provider && String(row.offer_id) === offerId && row.title
  ));
  if (activity?.title) return activity.title;
  const catalog = (Array.isArray(offers) ? offers : []).find((row) => (
    String(row.provider || '').trim().toLowerCase() === provider
    && (String(row.offer_id) === offerId || String(row.id) === `${provider}:${offerId}`)
  ));
  return catalog?.title || offerId;
}

export function buildOwnerRevenueDashboard({
  ledgerRows = [],
  activityRows = [],
  offers = [],
  month = null,
  now = Date.now(),
} = {}) {
  const windowMonth = month || null;
  const ledger = windowMonth ? rowsInMonth(ledgerRows, windowMonth) : (Array.isArray(ledgerRows) ? ledgerRows : []);
  const activity = windowMonth ? rowsInMonth(activityRows, windowMonth) : (Array.isArray(activityRows) ? activityRows : []);
  const refused = refusedReversalKeys(ledger);
  const activityByTx = new Map();
  for (const row of activity) {
    if (!row?.transaction_id) continue;
    activityByTx.set(`${String(row.provider || '').trim().toLowerCase()}|${row.transaction_id}`, row);
  }

  const partnerBuckets = new Map();
  const offerBuckets = new Map();
  const ensure = (map, key) => {
    if (!map.has(key)) map.set(key, emptyLedgerSums());
    return map.get(key);
  };

  for (const row of ledger) {
    const provider = String(row.provider || 'unknown').trim().toLowerCase() || 'unknown';
    addLedgerRow(ensure(partnerBuckets, provider), row, refused);
    const offerId = offerKeyFor(row, activityByTx);
    addLedgerRow(ensure(offerBuckets, `${provider}|${offerId}`), row, refused);
  }

  const activeByPartner = new Map();
  const activeByOffer = new Map();
  const addActive = (map, key, userId) => {
    if (!userId) return;
    if (!map.has(key)) map.set(key, new Set());
    map.get(key).add(userId);
  };
  for (const row of activity) {
    if (!['start', 'credit', 'payout', 'screened_out'].includes(row?.event)) continue;
    const provider = String(row.provider || '').trim().toLowerCase();
    addActive(activeByPartner, provider, row.user_id);
    addActive(activeByOffer, `${provider}|${row.offer_id}`, row.user_id);
  }
  for (const row of ledger) {
    const provider = String(row.provider || '').trim().toLowerCase();
    addActive(activeByPartner, provider, row.user_id);
    addActive(activeByOffer, `${provider}|${offerKeyFor(row, activityByTx)}`, row.user_id);
  }

  const partnerIds = new Set([
    ...MICRO_TASK_PROVIDERS.map((item) => item.id),
    ...partnerBuckets.keys(),
  ]);

  const byProvider = [...partnerIds].map((provider) => {
    const sums = finishLedgerSums(partnerBuckets.get(provider) || emptyLedgerSums());
    const activePlayers = activeByPartner.get(provider)?.size || 0;
    return {
      provider,
      name: MICRO_TASK_PROVIDERS.find((item) => item.id === provider)?.name || provider,
      ...sums,
      diamondsPaidOut: sums.diamondsGiven - sums.diamondsTakenBack,
      activePlayers,
      profitPerActivePlayerUsd: sums.profitUsd === null || activePlayers === 0
        ? null
        : cents(sums.profitUsd / activePlayers),
    };
  }).sort((a, b) => b.paidUsd - a.paidUsd || a.provider.localeCompare(b.provider));

  const byOffer = [...offerBuckets.entries()].map(([key, raw]) => {
    const [provider, offerId] = key.split('|');
    const sums = finishLedgerSums(raw);
    const activePlayers = activeByOffer.get(key)?.size || 0;
    return {
      provider,
      offerId,
      title: titleFor(provider, offerId, activity, offers),
      ...sums,
      diamondsPaidOut: sums.diamondsGiven - sums.diamondsTakenBack,
      activePlayers,
      profitPerActivePlayerUsd: sums.profitUsd === null || activePlayers === 0
        ? null
        : cents(sums.profitUsd / activePlayers),
    };
  }).sort((a, b) => b.paidUsd - a.paidUsd || a.offerId.localeCompare(b.offerId));

  const totals = finishLedgerSums([...partnerBuckets.values()].reduce((all, sums) => {
    for (const name of Object.keys(all)) all[name] += sums[name];
    return all;
  }, emptyLedgerSums()));
  const activePlayers = new Set();
  for (const set of activeByPartner.values()) for (const id of set) activePlayers.add(id);

  return {
    readAt: new Date(typeof now === 'number' ? now : Date.now()).toISOString(),
    month: windowMonth || chicagoMonth(now),
    window: windowMonth ? 'month' : 'all',
    totals: {
      ...totals,
      diamondsPaidOut: totals.diamondsGiven - totals.diamondsTakenBack,
      activePlayers: activePlayers.size,
      profitPerActivePlayerUsd: totals.profitUsd === null || activePlayers.size === 0
        ? null
        : cents(totals.profitUsd / activePlayers.size),
    },
    byProvider,
    byOffer,
  };
}
