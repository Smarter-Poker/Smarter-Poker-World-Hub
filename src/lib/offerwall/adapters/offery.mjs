/**
 * Offery (offery.io) adapter for the shared Earn Diamonds feed.
 *
 * Publisher docs: https://offery.io/docs/
 * Per-offer API: GET https://offery.io/api/?apiKey=<OFFERY_API_KEY>
 *   Optional query: countries, offer, device, featured, id.
 * Click URL from the API: https://offery.io/click/<apiKey>/<offerId>/USER_ID
 * Native API offers only. An empty, unapproved, error, or failed Offers API
 * response hides Offery. The hosted iframe wall is never returned.
 *
 * USER_ID is documented as varchar(32). The feed user id is a 36-character
 * UUID, so this adapter sends the hyphen-free 32-character form and restores
 * the UUID on the postback.
 *
 * Postback: HTTP POST to the dashboard URL. Fixed field names, no URL macros.
 * Signature: MD5(subId + transId + reward + SECRET_KEY). status 1 credit,
 * status 2 chargeback. Public docs do not describe a screen-out callback.
 * If a screen-out signal does arrive, this adapter credits 50% of listed
 * Diamonds, floored.
 *
 * Credits settle through /api/offerwall/offery. providers.mjs registers the
 * postback parser. This adapter file does not register itself on the feed.
 * The aggregator loads adapters/<id>.mjs when the file exists.
 *
 * Required env: OFFERY_API_KEY, OFFERY_SECRET_KEY.
 * Optional: OFFERY_ENABLED=0 hides a configured partner. RapidoReach stays off.
 */

import { hideCompletedOneTimeOffers } from '../activity.mjs';
import { filterOffersByQuality } from '../qualityGate.mjs';
import { md5Hex, safeEqual } from '../crypto.mjs';
import { diamondsFromProviderCurrency, diamondsFromUsd, readShare } from '../money.mjs';
import {
  clickUrlCarriesUserId,
  fillPlayerPlaceholder,
  statedCountries,
  statedOfferMinutes,
  mapOfferCategory,
  normalizeDevices,
  normalizeMilestones,
} from './contract.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COMPACT_RE = /^[0-9a-f]{32}$/i;
const OFFERY_HOSTS = new Set(['offery.io', 'www.offery.io']);
const REQUEST_MS = 8000;
export const OFFER_LIMIT = 2500;
const SCREENOUT_SHARE = 0.5;
const MIN_RATING = 4;
const PAYMENT_REQUIRED = /\b(purchase|deposit|wager|credit\s*cards?|creditcards?|loans?|mortgages?|refi(?:nance|nancing|menow)?|cash\s+advances?|credit\s+genie|klover|link\s+your\s+bank\s+account|insurance|(?:auto|car|home|life|health)\s+quote|get\s+an?\s+(?:(?:auto|car|home|life|health|insurance)\s+)?quote|(?:check|try|trial|sign\s*up)\b[^.]{0,40}\bfor\s+\$\d+|paid\s*trials?|free\s*trials?|payment\s+required|requires?\s+payment|enter\s+(your\s+)?card|gambling|casino|sportsbook|sweepstakes?|real[\s-]?money|win\s+real\s+(?:cash|money))\b/i;
const SCREENOUT_STATUS = /^(screen[\s_-]?out|screened[\s_-]?out|disqualif(?:y|ied)|quota[\s_-]?full|3)$/i;

function envValue(env, name) {
  return String(env?.[name] || '').trim();
}

export function offeryApiKey(env) {
  return envValue(env, 'OFFERY_API_KEY');
}

export function offerySecretKey(env) {
  return envValue(env, 'OFFERY_SECRET_KEY');
}

/** Hyphen-free 32-character Offery USER_ID / subId. */
export function offeryUserId(userId) {
  const raw = String(userId || '').trim().toLowerCase();
  if (UUID_RE.test(raw)) return raw.replace(/-/g, '');
  if (COMPACT_RE.test(raw)) return raw;
  return '';
}

/** Restore a UUID from Offery's 32-character subId when possible. */
export function offeryRestoreUserId(raw) {
  const value = String(raw || '').trim().toLowerCase();
  if (UUID_RE.test(value)) return value;
  if (!COMPACT_RE.test(value)) return '';
  return `${value.slice(0, 8)}-${value.slice(8, 12)}-${value.slice(12, 16)}-${value.slice(16, 20)}-${value.slice(20)}`;
}

function httpsOfferyUrl(raw) {
  const href = String(raw || '').trim();
  if (!href) return '';
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:') return '';
    if (!OFFERY_HOSTS.has(url.hostname.toLowerCase())) return '';
    if (url.username || url.password) return '';
    return url.toString();
  } catch {
    return '';
  }
}

function httpsImage(raw) {
  const picture = String(raw || '').trim();
  return /^https:\/\//i.test(picture) ? picture : '';
}

function deviceQuery(userAgent) {
  const ua = String(userAgent || '').toLowerCase();
  if (!ua) return '';
  if (/iphone|ipad|ipod/.test(ua)) return 'iOS';
  if (/android/.test(ua)) return 'Android';
  return 'PC';
}

export function offeryOfferRequestUrl({ env, userAgent, countries, strictDevice = false } = {}) {
  const apiKey = offeryApiKey(env);
  if (!apiKey) return '';
  const url = new URL('https://offery.io/api/');
  url.searchParams.set('apiKey', apiKey);
  if (strictDevice === true) {
    const device = deviceQuery(userAgent);
    if (device) url.searchParams.set('device', device);
  }
  const geo = String(countries || env?.OFFERY_COUNTRIES || '').trim();
  if (geo) url.searchParams.set('countries', geo);
  return url.toString();
}

export function offeryWallUrl(env, userId) {
  const apiKey = offeryApiKey(env);
  const compact = offeryUserId(userId);
  if (!apiKey || !compact) return '';
  return `https://offery.io/offerwall/${encodeURIComponent(apiKey)}/${compact}`;
}

export function offeryClickUrl(raw, { env, userId, offerId } = {}) {
  const compact = offeryUserId(userId);
  const apiKey = offeryApiKey(env);
  if (!compact) return '';
  let href = String(raw || '').trim();
  if (href) {
    href = fillPlayerPlaceholder(href, compact).replace(/USER_ID/g, compact);
  } else if (apiKey && offerId) {
    href = `https://offery.io/click/${encodeURIComponent(apiKey)}/${encodeURIComponent(String(offerId))}/${compact}`;
  }
  const clickUrl = httpsOfferyUrl(href);
  if (!clickUrl) return '';
  if (clickUrlCarriesUserId(clickUrl, userId) || clickUrl.includes(compact)) return clickUrl;
  return '';
}

function payoutUsdFromRow(row) {
  const payout = row?.payout;
  const nested = payout && typeof payout === 'object'
    ? (payout.usd ?? payout.amount ?? payout.value)
    : payout;
  const text = String(nested ?? row?.payoutUsd ?? '').trim().replace(/[$,\s]/g, '');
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
  const eventText = events.map((event) => `${event?.name || ''} ${event?.requirement || ''}`).join(' ');
  return `${body.name || ''} ${body.title || ''} ${body.description || ''} ${body.requirements || ''} ${eventText}`;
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

export function offeryRequiresPayment(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.requiresPayment === true || row.paymentRequired === true) return true;
  return PAYMENT_REQUIRED.test(offerText(row));
}

export function offeryPassesLocalQuality(row) {
  if (!row || typeof row !== 'object') return false;
  if (offeryRequiresPayment(row)) return false;
  const rating = readRating(row);
  if (rating !== null && rating < MIN_RATING) return false;
  return true;
}

export function mapOfferyAdapterOffer(row, { env, userId, share = 1 } = {}) {
  const body = offerBody(row);
  if (!body) return null;
  const payoutUsd = payoutUsdFromRow(row) ?? payoutUsdFromRow(body);
  if (payoutUsd === null || payoutUsd <= 0) return null;
  const payoutDiamonds = diamondsFromUsd(payoutUsd, share);
  if (payoutDiamonds <= 0) return null;
  const id = String(body.id || body.offer_id || row?.id || '').trim();
  const title = String(body.name || body.title || '').trim();
  if (!id || !title) return null;
  const clickUrl = offeryClickUrl(row?.url || body.url || body.clickUrl, { env, userId, offerId: id });
  if (!clickUrl) return null;
  const description = String(body.description || body.requirements || '').trim();
  const offerType = String(row?.offer_type || body.offer_type || body.type || '').trim();
  const category = mapOfferCategory(offerType || `${title} ${description}`);
  const rawEvents = Array.isArray(row?.events)
    ? row.events
    : Array.isArray(body.events)
      ? body.events
      : [];
  const milestones = normalizeMilestones(rawEvents, env, 'offery');
  const estimatedMinutes = statedOfferMinutes({ ...body, ...row });
  const mapped = {
    id,
    provider: 'offery',
    title,
    description,
    image: httpsImage(body.image || body.icon),
    category,
    payoutDiamonds,
    payoutUsd,
    estimatedMinutes,
    devices: normalizeDevices(row?.devices || body.devices),
    geo: statedCountries(body),
    repeatable: /^(ptc|shortlink)$/i.test(offerType),
    clickUrl,
    kind: 'offer',
    rating: readRating(row) ?? readRating(body),
    conversion: readConversion(row) ?? readConversion(body),
    requirements: String(body.requirements || '').trim(),
    events: rawEvents,
    milestones,
    offer_type: offerType,
  };
  if (!offeryPassesLocalQuality(mapped)) return null;
  return mapped;
}

function offerRows(payload) {
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.offers)) return payload.offers;
  if (Array.isArray(payload)) return payload;
  return [];
}

function applyQualityGate(offers) {
  return filterOffersByQuality(offers, { provider: 'offery' });
}

function completedIdsFromCtx(ctx) {
  const ids = new Set();
  const listed = ctx?.completedOfferIds || ctx?.completedOffers;
  if (Array.isArray(listed)) {
    for (const item of listed) {
      const id = String(item || '').trim().replace(/^offery:/, '');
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

function offeryPayloadUsable(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const status = String(payload.status || '').trim().toLowerCase();
  if (status && status !== 'success') return false;
  return true;
}

function isNativeOfferyOffer(offer) {
  if (!offer || offer.kind === 'wall') return false;
  const clickUrl = String(offer.clickUrl || '');
  return clickUrl !== '' && !/\/offerwall\//i.test(clickUrl);
}

async function fetchOfferyPayload(ctx) {
  const env = ctx?.env || process.env;
  const requestUrl = offeryOfferRequestUrl({
    env,
    userAgent: ctx?.userAgent,
    countries: ctx?.country,
    strictDevice: ctx?.strictDevice === true,
  });
  if (!requestUrl) return null;
  const fetchImpl = typeof ctx?.fetchImpl === 'function' ? ctx.fetchImpl : fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_MS);
  try {
    const response = await fetchImpl(requestUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response?.ok) return null;
    let payload;
    try {
      payload = await response.json();
    } catch {
      return null;
    }
    if (!offeryPayloadUsable(payload)) return null;
    return payload;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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

export function offerySignature({ subId, transId, reward, secret }) {
  return md5Hex(`${subId}${transId}${reward}${secret}`);
}

export function offerySignatureValid(fields, secret) {
  const subId = field(fields, 'subId', 'subid', 'user_id');
  const transId = field(fields, 'transId', 'transid', 'transaction_id');
  const reward = field(fields, 'reward');
  const signature = field(fields, 'signature', 'sig');
  if (!subId || !transId || !reward || !secret || !signature) return false;
  return safeEqual(offerySignature({ subId, transId, reward, secret }), signature.toLowerCase());
}

function listedDiamonds(fields, share) {
  const payout = field(fields, 'payout');
  if (payout !== '') {
    const fromUsd = diamondsFromUsd(payout, share);
    if (fromUsd !== 0) return Math.abs(fromUsd);
  }
  return Math.abs(diamondsFromProviderCurrency(field(fields, 'reward'), share));
}

function isScreenout(fields) {
  const status = field(fields, 'status', 'type', 'event');
  if (SCREENOUT_STATUS.test(status)) return true;
  return /screen[\s_-]?out|disqualif/i.test(`${field(fields, 'offer_type')} ${field(fields, 'reason')}`);
}

/**
 * Parse an Offery S2S postback into the settle event shape used by
 * /api/offerwall/offery. successBody must be exactly "ok".
 */
export function parseOfferyPostback({ query, body, env } = {}) {
  const fields = postbackFields({ query, body });
  const secret = offerySecretKey(env);
  const share = readShare(env, 'offery');
  const listed = listedDiamonds(fields, share);
  const userId = offeryRestoreUserId(field(fields, 'subId', 'subid', 'user_id'));
  const transactionId = field(fields, 'transId', 'transid', 'transaction_id');
  const verified = Boolean(secret) && offerySignatureValid(fields, secret) && Boolean(userId) && Boolean(transactionId);
  const statusRaw = field(fields, 'status');
  const screenout = verified && isScreenout(fields);
  const reversal = verified && !screenout && statusRaw === '2';
  const credit = verified && !screenout && !reversal && (!statusRaw || statusRaw === '1');
  const test = field(fields, 'debug') === '1';
  let kind = 'pending';
  let diamonds = 0;
  if (screenout) {
    kind = 'screenout';
    // Settlement awards 50% of listedDiamonds. A non-zero payoutUsd would be
    // treated as a provider screen-out payment and could double the credit.
    diamonds = 0;
  } else if (reversal) {
    kind = 'reversal';
    diamonds = -Math.abs(listed);
  } else if (credit) {
    kind = 'credit';
    diamonds = listed;
  }
  return {
    userId,
    transactionId,
    referenceId: transactionId,
    kind,
    diamonds,
    listedDiamonds: listed,
    payoutUsd: screenout ? 0 : (Number(field(fields, 'payout')) || 0),
    test,
    fraudFlags: [],
    verified: verified && kind !== 'pending',
  };
}

const offeryAdapter = {
  id: 'offery',
  name: 'Offery',
  requiredEnv: ['OFFERY_API_KEY', 'OFFERY_SECRET_KEY'],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    const userId = ctx?.userId;
    if (!offeryUserId(userId) || !offeryApiKey(env) || !offerySecretKey(env)) return [];
    const payload = await fetchOfferyPayload(ctx);
    if (!payload) {
      ctx?.onIncomplete?.('offery_unreadable');
      return [];
    }
    const share = readShare(env, 'offery');
    const mapped = [];
    for (const row of offerRows(payload)) {
      const offer = mapOfferyAdapterOffer(row, { env, userId, share });
      if (offer && isNativeOfferyOffer(offer)) mapped.push(offer);
      if (mapped.length >= OFFER_LIMIT) break;
    }
    const gated = await applyQualityGate(mapped);
    const visible = await hideCompletedOffers(gated, ctx);
    return visible.filter(isNativeOfferyOffer).map((offer) => ({
      id: offer.id,
      provider: 'offery',
      title: offer.title,
      description: offer.description,
      image: offer.image,
      category: offer.category,
      payoutDiamonds: offer.payoutDiamonds,
      payoutUsd: offer.payoutUsd,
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
    }));
  },

  buildClickUrl(ctx) {
    const env = ctx?.env || process.env;
    const offer = ctx?.offer || {};
    return offeryClickUrl(offer.clickUrl || offer.url, {
      env,
      userId: ctx?.userId,
      offerId: offer.id || offer.offer_id,
    });
  },

  verifyPostback(ctx) {
    const event = parseOfferyPostback({
      query: ctx?.query,
      body: ctx?.body,
      env: ctx?.env || process.env,
    });
    if (!event.verified) return { verified: false };
    return {
      verified: true,
      status: event.test ? 'test' : event.kind,
      userId: event.userId,
      transactionId: event.transactionId,
      diamonds: event.kind === 'screenout'
        ? Math.floor((event.listedDiamonds || 0) * SCREENOUT_SHARE)
        : event.diamonds,
    };
  },

  /** The Offers API takes `id`; a good answer without it means the offer is gone. */
  async stillListed({ offerId, env = process.env, fetchImpl = fetch, signal } = {}) {
    const requestUrl = offeryOfferRequestUrl({ env });
    if (!requestUrl || !/^\d+$/.test(String(offerId || ''))) return null;
    const url = new URL(requestUrl);
    url.searchParams.set('id', String(offerId));
    url.searchParams.delete('countries');
    const response = await fetchImpl(url.toString(), { headers: { Accept: 'application/json' }, signal });
    const payload = response.ok ? await response.json().catch(() => null) : null;
    if (payload?.status !== 'success' || !Array.isArray(payload.data)) return null;
    if (payload.data.some((row) => String(offerBody(row)?.id || '') === String(offerId))) return true;
    // Rows for other offers mean the filter was not applied.
    return payload.data.length === 0 ? false : null;
  },

  async getFallbackTile() {
    // Offery publishes a per-offer API. An empty list is not a hosted wall.
    return null;
  },
};

export default offeryAdapter;
