/**
 * GemiAd (GemiWall) adapter for the shared Earn Diamonds feed.
 *
 * Native in-app offers only. The hosted iframe / web wall is never returned.
 * getFallbackTile stays null.
 *
 * Offers feed: GET https://api.gemiwall.com/api/offers/static?placementId=&apiKey=
 *   HTTPS only. Rate limit is 5 requests per minute per placement, so the
 *   raw feed is cached well under that. The full URL is never logged: it
 *   carries the API key.
 *
 * Click URL from the API contains [USER_ID]. Optional sub1 and sub2.
 *
 * Postback: GET from 64.226.92.208 to /api/offerwall/gemiad
 *   hash = SHA256 hex of userId + offerId + txid + secretKey
 *   status completed credits. status rejected reverses the same TXID.
 *   Credit Diamonds = payout USD x 100. REWARD is logged and ignored.
 *
 * Public GemiAd publisher docs sit behind the dashboard login. The live
 * static feed answers JSON. Hash verification uses the owner formula above.
 *
 * Required env: GEMIAD_API_KEY, GEMIAD_SECRET_KEY, GEMIAD_PLACEMENT_ID_API.
 * GEMIAD_ENABLED must be on. A missing key or a flag that is not on hides
 * GemiAd with no player-facing error.
 */

import { hideCompletedOneTimeOffers } from '../activity.mjs';
import { filterOffersByQuality } from '../qualityGate.mjs';
import { ipAllowed, safeEqual, sha256Hex } from '../crypto.mjs';
import { diamondsFromUsd, readShare } from '../money.mjs';
import {
  clickUrlCarriesUserId,
  flagOn,
  mapOfferCategory,
  normalizeDevices,
  normalizeMilestones,
  statedCountries,
} from './contract.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REQUEST_MS = 8000;
export const OFFER_LIMIT = 1500;
const MIN_RATING = 4;
const FEED_CACHE_MS = 90 * 1000;
const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT = 5;
export const GEMIAD_POSTBACK_IP = '64.226.92.208';
export const GEMIAD_HTTPS_FEED = 'https://api.gemiwall.com/api/offers/static';
export const GEMIAD_FEED_ERRORS = Object.freeze({
  400: 'bad_placement',
  401: 'bad_key',
  404: 'inactive',
  429: 'rate_limited',
});
const PAYMENT_REQUIRED = /\b(purchase|deposit|wager|credit\s*cards?|creditcards?|loans?|insurance(?:\s+quote)?|paid\s*trials?|payment\s+required|requires?\s+payment|enter\s+(your\s+)?card|casino|gambling|sportsbook|sweepstake)\b/i;

const feedCache = new Map();
const feedHits = new Map();

function envValue(env, name) {
  return String(env?.[name] || '').trim();
}

export function gemiadApiKey(env) {
  return envValue(env, 'GEMIAD_API_KEY');
}

export function gemiadSecretKey(env) {
  return envValue(env, 'GEMIAD_SECRET_KEY');
}

export function gemiadPlacementId(env) {
  return envValue(env, 'GEMIAD_PLACEMENT_ID_API');
}

export function gemiadFeedEnabled(env) {
  return flagOn(env?.GEMIAD_ENABLED)
    && Boolean(gemiadApiKey(env))
    && Boolean(gemiadSecretKey(env))
    && Boolean(gemiadPlacementId(env));
}

export function gemiadUserId(userId) {
  const raw = String(userId || '').trim().toLowerCase();
  return UUID_RE.test(raw) ? raw : '';
}

export function gemiadOfferRequestUrl({ env } = {}) {
  const apiKey = gemiadApiKey(env);
  const placementId = gemiadPlacementId(env);
  if (!apiKey || !placementId) return '';
  const url = new URL(GEMIAD_HTTPS_FEED);
  url.searchParams.set('placementId', placementId);
  url.searchParams.set('apiKey', apiKey);
  return url.toString();
}

export function gemiadFeedErrorName(status) {
  return GEMIAD_FEED_ERRORS[Number(status)] || '';
}

function httpsClickUrl(raw) {
  const href = String(raw || '').trim();
  if (!href) return '';
  try {
    const url = new URL(href);
    if (url.protocol === 'http:' && /(^|\.)gemiwall\.com$/i.test(url.hostname)) {
      url.protocol = 'https:';
    }
    if (url.protocol !== 'https:') return '';
    if (url.username || url.password) return '';
    if (/\/wall\/?$/i.test(url.pathname) || /[?&]iframe=/i.test(url.search)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

function httpsImage(raw) {
  const picture = String(raw || '').trim();
  if (/^https:\/\//i.test(picture)) return picture;
  if (/^http:\/\/.+/i.test(picture)) return picture.replace(/^http:/i, 'https:');
  return '';
}

export function gemiadClickUrl(raw, { userId, sub1, sub2 } = {}) {
  const uid = gemiadUserId(userId);
  if (!uid) return '';
  let href = String(raw || '').trim();
  if (!href) return '';
  href = href.replace(/\[USER_ID\]/gi, uid).replace(/\{USER_ID\}/gi, uid);
  try {
    const url = new URL(href.startsWith('http') ? href : `https://${href}`);
    if (!url.searchParams.get('userId') && !url.searchParams.get('user_id') && !href.includes(uid)) {
      url.searchParams.set('userId', uid);
    }
    const extra1 = String(sub1 || '').trim();
    const extra2 = String(sub2 || '').trim();
    if (extra1) url.searchParams.set('sub1', extra1);
    if (extra2) url.searchParams.set('sub2', extra2);
    href = url.toString();
  } catch {
    return '';
  }
  const clickUrl = httpsClickUrl(href);
  if (!clickUrl) return '';
  if (clickUrlCarriesUserId(clickUrl, uid)) return clickUrl;
  return '';
}

function payoutUsdFromRow(row) {
  const payout = row?.payout ?? row?.payoutUsd ?? row?.payout_usd ?? row?.revenue;
  const nested = payout && typeof payout === 'object'
    ? (payout.usd ?? payout.amount ?? payout.value)
    : payout;
  const text = String(nested ?? '').trim().replace(/[$,\s]/g, '');
  if (!text) return null;
  const amount = Number(text);
  return Number.isFinite(amount) ? amount : null;
}

function offerBody(row) {
  if (!row || typeof row !== 'object') return null;
  if (row.offer && typeof row.offer === 'object') return { ...row, ...row.offer };
  return row;
}

function offerText(row) {
  const body = offerBody(row) || {};
  const events = Array.isArray(row?.events) ? row.events : Array.isArray(body.events) ? body.events : [];
  const eventText = events.map((event) => `${event?.name || event?.eventName || ''} ${event?.requirement || ''}`).join(' ');
  return `${body.name || ''} ${body.title || ''} ${body.offerName || ''} ${body.description || ''} ${body.requirements || ''} ${body.category || ''} ${eventText}`;
}

function asNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim().replace(/%$/, ''));
  return Number.isFinite(n) ? n : null;
}

function readRating(row) {
  const raw = asNumber(row?.rating ?? row?.stars ?? row?.starRating ?? row?.star_rating);
  if (raw === null || raw < 0) return null;
  if (raw <= 5) return raw;
  if (raw <= 10) return raw / 2;
  if (raw <= 100) return raw / 20;
  return null;
}

function readConversion(row) {
  const raw = asNumber(row?.conversion ?? row?.conversionRate ?? row?.conversion_rate ?? row?.cvr ?? row?.cr);
  if (raw === null || raw < 0) return null;
  if (raw > 1 && raw <= 100) return raw / 100;
  if (raw > 100) return null;
  return raw;
}

function readMinutes(row) {
  const raw = asNumber(
    row?.estimatedMinutes ?? row?.estimated_minutes ?? row?.loi ?? row?.LOI
    ?? row?.duration ?? row?.minutes ?? row?.timeToComplete ?? row?.time_to_complete,
  );
  if (raw === null || raw <= 0) return null;
  return Math.max(1, Math.round(raw));
}

export function gemiadRequiresPayment(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.requiresPayment === true || row.paymentRequired === true) return true;
  return PAYMENT_REQUIRED.test(offerText(row));
}

export function gemiadPassesLocalQuality(row) {
  if (!row || typeof row !== 'object') return false;
  if (gemiadRequiresPayment(row)) return false;
  const rating = readRating(row);
  if (rating !== null && rating < MIN_RATING) return false;
  return true;
}

export function mapGemiadAdapterOffer(row, { env, userId, share = 1, sub1, sub2 } = {}) {
  const body = offerBody(row);
  if (!body) return null;
  const payoutUsd = payoutUsdFromRow(row) ?? payoutUsdFromRow(body);
  if (payoutUsd === null || payoutUsd <= 0) return null;
  const payoutDiamonds = diamondsFromUsd(payoutUsd, share);
  if (payoutDiamonds <= 0) return null;
  const id = String(body.id || body.offerId || body.offer_id || row?.id || '').trim();
  const title = String(body.name || body.title || body.offerName || body.offer_name || '').trim();
  if (!id || !title) return null;
  const clickUrl = gemiadClickUrl(row?.url || body.url || body.clickUrl || body.click_url || body.trackingUrl, {
    userId,
    sub1,
    sub2,
  });
  if (!clickUrl) return null;
  const description = String(body.description || body.requirements || '').trim();
  const offerType = String(row?.offer_type || body.offer_type || body.category || body.type || '').trim();
  const category = mapOfferCategory(offerType || `${title} ${description}`);
  const rawEvents = Array.isArray(row?.events) ? row.events : Array.isArray(body.events) ? body.events : [];
  const milestones = normalizeMilestones(rawEvents, env, 'gemiad');
  const estimatedMinutes = readMinutes(row) ?? readMinutes(body);
  const mapped = {
    id,
    provider: 'gemiad',
    title,
    description,
    image: httpsImage(body.image || body.icon || body.iconUrl || body.creative),
    category,
    payoutDiamonds,
    payoutUsd,
    estimatedMinutes,
    devices: normalizeDevices(row?.devices || body.devices || body.os || body.platform),
    geo: statedCountries(body),
    repeatable: Boolean(body.repeatable || body.multipleConversions || /^(ptc|shortlink)$/i.test(offerType)),
    clickUrl,
    kind: 'offer',
    rating: readRating(row) ?? readRating(body),
    conversion: readConversion(row) ?? readConversion(body),
    requirements: String(body.requirements || '').trim(),
    events: rawEvents,
    milestones,
    offer_type: offerType,
  };
  if (!gemiadPassesLocalQuality(mapped)) return null;
  return mapped;
}

function offerRows(payload) {
  if (Array.isArray(payload?.offers)) return payload.offers;
  if (Array.isArray(payload?.data?.offers)) return payload.data.offers;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload)) return payload;
  return [];
}

function payloadUsable(payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.success === false) return false;
  const status = String(payload.status || '').trim().toLowerCase();
  if (status && status !== 'success' && status !== 'ok') return false;
  return offerRows(payload).length > 0 || Array.isArray(payload) || Array.isArray(payload.offers) || Array.isArray(payload.data);
}

function applyQualityGate(offers) {
  return filterOffersByQuality(offers, { provider: 'gemiad' });
}

function completedIdsFromCtx(ctx) {
  const ids = new Set();
  const listed = ctx?.completedOfferIds || ctx?.completedOffers;
  if (Array.isArray(listed)) {
    for (const item of listed) {
      const id = String(item || '').trim().replace(/^gemiad:/, '');
      if (id) ids.add(id);
    }
  }
  return ids;
}

async function hideCompletedOffers(offers, ctx) {
  const rows = ctx?.activityRows || ctx?.activity;
  if (Array.isArray(rows)) {
    return hideCompletedOneTimeOffers(offers, rows, ctx?.userId);
  }
  const completed = completedIdsFromCtx(ctx);
  if (completed.size === 0) return offers;
  return offers.filter((offer) => offer.repeatable || offer.kind === 'wall' || !completed.has(String(offer.id)));
}

function cacheKey(env) {
  return gemiadPlacementId(env);
}

export function clearGemiadFeedCache() {
  feedCache.clear();
  feedHits.clear();
}

function readCachedFeed(env, now) {
  const key = cacheKey(env);
  const hit = feedCache.get(key);
  if (!hit || hit.expires <= now) {
    if (hit) feedCache.delete(key);
    return null;
  }
  return hit.payload;
}

function writeCachedFeed(env, payload, now) {
  feedCache.set(cacheKey(env), { expires: now + FEED_CACHE_MS, payload });
}

function allowFeedRequest(env, now) {
  const key = cacheKey(env);
  const recent = (feedHits.get(key) || []).filter((stamp) => now - stamp < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    feedHits.set(key, recent);
    return false;
  }
  recent.push(now);
  feedHits.set(key, recent);
  return true;
}

/** `missed(reason)` says why there is no list: a silent failure reads as "no tasks". */
async function fetchJson(fetchImpl, requestUrl, missed) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_MS);
  try {
    const response = await fetchImpl(requestUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const status = Number(response?.status) || 0;
    if (!response?.ok) {
      const named = gemiadFeedErrorName(status);
      if (named) console.warn('[offerwall] gemiad feed', named);
      missed(named ? `gemiad_${named}` : `gemiad_http_${status}`);
      return null;
    }
    try {
      return await response.json();
    } catch {
      missed('gemiad_unreadable');
      return null;
    }
  } catch {
    missed(controller.signal.aborted ? 'gemiad_timeout' : 'gemiad_unreachable');
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchGemiadPayload(ctx) {
  const env = ctx?.env || process.env;
  const now = Number(ctx?.now) || Date.now();
  const cached = readCachedFeed(env, now);
  if (cached) return cached;
  const missed = (reason) => ctx?.onIncomplete?.(reason);
  if (!allowFeedRequest(env, now)) {
    missed('gemiad_own_rate_limit');
    return null;
  }
  const fetchImpl = typeof ctx?.fetchImpl === 'function' ? ctx.fetchImpl : fetch;
  const httpsUrl = gemiadOfferRequestUrl({ env });
  if (!httpsUrl) return null;
  const payload = await fetchJson(fetchImpl, httpsUrl, missed);
  if (!payloadUsable(payload)) {
    if (payload) missed('gemiad_refused');
    return null;
  }
  writeCachedFeed(env, payload, now);
  return payload;
}

function postbackFields(ctx) {
  const query = ctx?.query && typeof ctx.query === 'object' ? ctx.query : {};
  const body = ctx?.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body) ? ctx.body : {};
  return { ...query, ...body };
}

function field(fields, ...keys) {
  for (const key of keys) {
    const value = fields?.[key];
    if (value !== undefined && value !== null && String(value) !== '') {
      return Array.isArray(value) ? String(value[0]) : String(value);
    }
  }
  return '';
}

export function gemiadPostbackHash({ userId, offerId, txId, secret }) {
  return sha256Hex(`${userId}${offerId}${txId}${secret}`);
}

export function gemiadHashValid(fields, secret) {
  const userId = field(fields, 'userId', 'user_id', 'uid');
  const offerId = field(fields, 'offerId', 'offer_id');
  const txId = field(fields, 'txid', 'txId', 'transaction_id', 'transId');
  const hash = field(fields, 'hash');
  if (!userId || !offerId || !txId || !secret || !hash) return false;
  return safeEqual(gemiadPostbackHash({ userId, offerId, txId, secret }), hash.toLowerCase());
}

export function gemiadTransactionId(txid, eventId) {
  const tx = String(txid || '').trim();
  const event = String(eventId || '').trim();
  if (!tx) return '';
  return event ? `${tx}:${event}` : tx;
}

function listedDiamondsFromPayout(payout, share) {
  const amount = Number(payout);
  if (!Number.isFinite(amount) || amount === 0) return 0;
  return Math.abs(diamondsFromUsd(amount, share));
}

/**
 * Parse a GemiAd S2S postback into the settle event shape used by
 * /api/offerwall/gemiad. successBody must be exactly "Approved".
 */
export function parseGemiadPostback({ query, body, env, ip } = {}) {
  const fields = postbackFields({ query, body });
  const secret = gemiadSecretKey(env);
  const share = readShare(env, 'gemiad');
  const userId = gemiadUserId(field(fields, 'userId', 'user_id', 'uid'));
  const offerId = field(fields, 'offerId', 'offer_id');
  const txid = field(fields, 'txid', 'txId', 'transaction_id', 'transId');
  const eventId = field(fields, 'eventId', 'event_id');
  const transactionId = gemiadTransactionId(txid, eventId);
  const payoutRaw = field(fields, 'payout');
  const rewardRaw = field(fields, 'reward');
  const listed = listedDiamondsFromPayout(payoutRaw, share);
  const hashOk = Boolean(secret) && gemiadHashValid(fields, secret);
  const ipOk = ipAllowed(ip, [GEMIAD_POSTBACK_IP]);
  const verified = hashOk && ipOk && Boolean(userId) && Boolean(transactionId);
  const statusRaw = field(fields, 'status').trim().toLowerCase();
  const payoutAmount = Number(payoutRaw);
  const rewardAmount = Number(rewardRaw);
  const negativeMoney = (Number.isFinite(payoutAmount) && payoutAmount < 0)
    || (Number.isFinite(rewardAmount) && rewardAmount < 0);
  const reversal = verified && (statusRaw === 'rejected' || negativeMoney);
  const credit = verified && statusRaw === 'completed' && !reversal;
  if (rewardRaw !== '') {
    console.info('[offerwall] gemiad reward ignored for credit', {
      txid,
      eventId: eventId || null,
      payout: payoutRaw,
      reward: rewardRaw,
      status: statusRaw,
    });
  }
  let kind = 'pending';
  let diamonds = 0;
  if (reversal) {
    kind = 'reversal';
    diamonds = -Math.abs(listed);
  } else if (credit) {
    kind = 'credit';
    diamonds = listed;
  }
  return {
    userId,
    offerId,
    transactionId,
    referenceId: transactionId,
    kind,
    diamonds,
    listedDiamonds: listed,
    payoutUsd: Number(payoutRaw) || 0,
    reward: rewardRaw,
    test: false,
    fraudFlags: [],
    ipAllowlist: [GEMIAD_POSTBACK_IP],
    verified: verified && kind !== 'pending',
  };
}

function isNativeGemiadOffer(offer) {
  if (!offer || offer.kind === 'wall') return false;
  const clickUrl = String(offer.clickUrl || '');
  return clickUrl !== '' && !/\/wall\/?(?:\?|$)/i.test(clickUrl);
}

function rankOffers(offers) {
  return [...offers].sort((left, right) => {
    const payout = (right.payoutDiamonds || 0) - (left.payoutDiamonds || 0);
    if (payout !== 0) return payout;
    const conversion = (right.conversion || 0) - (left.conversion || 0);
    if (conversion !== 0) return conversion;
    return (right.rating || 0) - (left.rating || 0);
  });
}

/** Descriptor the Micro Task Engine registerFutureProvider hook accepts. */
const gemiadAdapter = {
  id: 'gemiad',
  name: 'GemiAd',
  requiredEnv: ['GEMIAD_API_KEY', 'GEMIAD_SECRET_KEY', 'GEMIAD_PLACEMENT_ID_API'],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    const userId = gemiadUserId(ctx?.userId);
    if (!userId || !gemiadFeedEnabled(env)) return [];
    const payload = await fetchGemiadPayload(ctx);
    if (!payload) return [];
    const share = readShare(env, 'gemiad');
    const mapped = [];
    for (const row of offerRows(payload)) {
      const offer = mapGemiadAdapterOffer(row, {
        env,
        userId,
        share,
        sub1: ctx?.sub1,
        sub2: ctx?.sub2,
      });
      if (offer && isNativeGemiadOffer(offer)) mapped.push(offer);
    }
    const gated = await applyQualityGate(rankOffers(mapped));
    const visible = await hideCompletedOffers(gated, ctx);
    return visible.filter(isNativeGemiadOffer).slice(0, OFFER_LIMIT).map((offer) => ({
      id: offer.id,
      provider: 'gemiad',
      title: offer.title,
      description: offer.description,
      image: offer.image,
      category: offer.category,
      payoutDiamonds: offer.payoutDiamonds,
      estimatedMinutes: offer.estimatedMinutes,
      devices: offer.devices,
      geo: offer.geo,
      repeatable: offer.repeatable,
      clickUrl: offer.clickUrl,
      kind: 'offer',
      rating: offer.rating,
      conversion: offer.conversion,
      requirements: offer.requirements,
      events: offer.events,
      ...(Array.isArray(offer.milestones) && offer.milestones.length > 0 ? { milestones: offer.milestones } : {}),
      payoutUsd: offer.payoutUsd,
    }));
  },

  buildClickUrl(ctx) {
    const offer = ctx?.offer || {};
    return gemiadClickUrl(offer.clickUrl || offer.url, {
      userId: ctx?.userId,
      sub1: ctx?.sub1,
      sub2: ctx?.sub2,
    });
  },

  verifyPostback(ctx) {
    const event = parseGemiadPostback({
      query: ctx?.query,
      body: ctx?.body,
      env: ctx?.env || process.env,
      ip: ctx?.ip,
    });
    if (!event.verified) return { verified: false };
    return {
      verified: true,
      status: event.kind,
      userId: event.userId,
      transactionId: event.transactionId,
      diamonds: event.diamonds,
    };
  },

  async getFallbackTile() {
    return null;
  },
};

export default gemiadAdapter;
