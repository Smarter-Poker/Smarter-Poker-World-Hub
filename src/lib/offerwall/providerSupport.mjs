/**
 * Where a missing-credit ticket goes after it is written.
 *
 * A claim never credits Diamonds. Settlement stays on a verified partner
 * postback. This file only records the partner's documented support channel
 * and, when a read-only lookup exists, asks that partner whether they already
 * recorded the conversion.
 *
 * Investigated 2026-12-27:
 *   Offerwall.GG  GET /api/v1/conversions (read-only). Publisher tickets are
 *                 email/contact; the player Help form lives on their hosted
 *                 wall, which this site does not open.
 *   AdMantum      No public missing-credit API. Owner queue.
 *   OGAds         No public missing-credit API. Owner queue.
 *   Torox         Missing-reward tickets live on their hosted wall. Owner queue.
 *   CPX Research  Publisher dashboard / email. No public ticket API. Owner queue.
 *   Offery        No public missing-credit API. Owner queue.
 *   RewardTym     Publisher email. No public ticket API. Owner queue.
 *   Others        Owner queue until a documented ticket API is added here.
 */

export const MISSING_CREDIT_SUBJECT = 'Missing Credit:';

export const PROVIDER_SUPPORT = Object.freeze({
  offerwallgg: Object.freeze({
    id: 'offerwallgg',
    name: 'Offerwall.GG',
    channel: 'lookup',
    lookup: 'GET https://offerwall.gg/api/v1/conversions',
    ticketApi: null,
    note: 'Offerwall.GG records conversions at GET /api/v1/conversions. Publisher support is a ticket at offerwall.gg/contact or support@offerwall.gg. Their player Help form is on the hosted wall, which this site does not open.',
  }),
  admantum: Object.freeze({
    id: 'admantum',
    name: 'AdMantum',
    channel: 'owner',
    lookup: null,
    ticketApi: null,
    note: 'AdMantum documents postbacks and an offers API. No public missing-credit ticket API was found. The owner queue holds the click and timestamps for staff to send.',
  }),
  ogads: Object.freeze({
    id: 'ogads',
    name: 'OGAds',
    channel: 'owner',
    lookup: null,
    ticketApi: null,
    note: 'OGAds documents offer and postback APIs. No public missing-credit ticket API was found. The owner queue holds the packet.',
  }),
  torox: Object.freeze({
    id: 'torox',
    name: 'Torox',
    channel: 'owner',
    lookup: null,
    ticketApi: null,
    note: 'Torox missing-reward tickets are filed on their hosted wall. This site does not send the player there. The owner queue holds the packet.',
  }),
  cpx: Object.freeze({
    id: 'cpx',
    name: 'CPX Research',
    channel: 'owner',
    lookup: null,
    ticketApi: null,
    note: 'CPX Research publisher support is the dashboard and email. No public ticket API was found. The owner queue holds the packet.',
  }),
  offery: Object.freeze({
    id: 'offery',
    name: 'Offery',
    channel: 'owner',
    lookup: null,
    ticketApi: null,
    note: 'Offery documents postbacks. No public missing-credit ticket API was found. The owner queue holds the packet.',
  }),
  rewardtym: Object.freeze({
    id: 'rewardtym',
    name: 'RewardTym',
    channel: 'owner',
    lookup: null,
    ticketApi: null,
    note: 'RewardTym publisher support is email. No public ticket API was found. The owner queue holds the packet.',
  }),
});

export function providerSupportOf(provider) {
  const id = String(provider || '').trim().toLowerCase();
  return PROVIDER_SUPPORT[id] || Object.freeze({
    id: id || 'unknown',
    name: id || 'Unknown',
    channel: 'owner',
    lookup: null,
    ticketApi: null,
    note: 'No documented missing-credit ticket API. The owner queue holds the packet.',
  });
}

function envValue(env, name) {
  return typeof env?.[name] === 'string' ? env[name].trim() : '';
}

/**
 * Read-only Offerwall.GG conversion lookup. Never credits. A failed or empty
 * answer is recorded on the ticket; it is not treated as a payment.
 */
export async function lookupOfferwallGgConversion({
  userId,
  offerId,
  transactionId = '',
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const appId = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const secret = envValue(env, 'OFFERWALLGG_SECRET_KEY');
  if (!appId || !secret) {
    return { ok: false, found: false, reason: 'Offerwall.GG keys are not configured' };
  }
  const params = new URLSearchParams({ appId, userId: String(userId || '') });
  if (transactionId) params.set('transactionId', String(transactionId));
  else if (offerId) params.set('offerId', String(offerId));
  const url = `https://offerwall.gg/api/v1/conversions?${params.toString()}`;
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: { 'X-Api-Key': secret, Accept: 'application/json' },
    });
    if (!response?.ok) {
      return { ok: false, found: false, reason: `Offerwall.GG lookup answered ${response?.status || 'no status'}` };
    }
    const body = await response.json().catch(() => null);
    const rows = Array.isArray(body) ? body : (Array.isArray(body?.conversions) ? body.conversions : (Array.isArray(body?.data) ? body.data : []));
    const match = rows.find((row) => {
      const oid = String(row?.offerId || row?.offer_id || '');
      const tx = String(row?.transactionId || row?.transaction_id || '');
      if (transactionId && tx && tx === String(transactionId)) return true;
      if (offerId && oid && (oid === String(offerId) || oid.endsWith(`-${offerId}`) || oid.endsWith(`:${offerId}`))) return true;
      return false;
    }) || null;
    return {
      ok: true,
      found: Boolean(match),
      status: match ? String(match.status || '') : '',
      transactionId: match ? String(match.transactionId || match.transaction_id || '') : '',
      reason: match ? 'Offerwall.GG already recorded a conversion for this player' : 'Offerwall.GG has no conversion for this player and offer',
    };
  } catch (error) {
    return { ok: false, found: false, reason: error?.message || 'Offerwall.GG lookup failed' };
  }
}

/**
 * Route one written ticket. Lookup never pays. Every partner still lands in
 * the owner queue because no approved partner exposes a ticket-create API
 * this site can call without sending the player off-site.
 */
export async function routeMissingCreditTicket({
  provider,
  userId,
  offerId,
  transactionId = '',
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const support = providerSupportOf(provider);
  let lookup = null;
  if (support.channel === 'lookup' && support.id === 'offerwallgg') {
    lookup = await lookupOfferwallGgConversion({ userId, offerId, transactionId, env, fetchImpl });
  }
  return {
    routedTo: 'owner',
    channel: support.channel,
    partner: support.name,
    ticketApi: support.ticketApi,
    note: support.note,
    lookup,
  };
}

export function ticketStatusWords(status) {
  const value = String(status || '').trim().toLowerCase();
  if (value === 'in_progress') return 'Being Looked At';
  if (value === 'resolved' || value === 'closed') return 'Closed';
  return 'Open';
}

export function missingCreditReference(id) {
  return `CREDIT-${String(id || '').slice(0, 8).toUpperCase()}`;
}
