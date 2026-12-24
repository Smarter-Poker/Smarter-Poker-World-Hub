/**
 * MyLead (mylead.global) native Offer API + S2S postback adapter for the
 * shared Earn Diamonds feed and daily Micro Task Engine.
 *
 * Native in-app offers only (ROE-5). The hosted iframe / external wall is
 * never returned; getFallbackTile returns null.
 *
 * Offers API:
 *   GET MYLEAD_OFFERS_ENDPOINT (default https://api.mylead.global/api/external/v1/campaigns)
 *   Authorization: Bearer <MYLEAD_API_TOKEN>
 *   Tracking URLs carry ml_sub1=<userId> and ml_sub2=<offerId>, never secrets.
 *
 * Postback (/api/offerwall/mylead):
 *   https://smarter.poker/api/offerwall/mylead?user_id=[ml_sub1]&offer_id=[ml_sub2]&txid=[transaction_id]&payout=[payout_decimal]&payout_cents=[payout]&status=[status]&secret=<MYLEAD_POSTBACK_SECRET>
 *   Also supports HMAC-SHA256 / SHA-256 signature verification (`sig` / `hash`)
 *   and optional IP allowlist (`MYLEAD_POSTBACK_IPS`).
 *   Credits $1.00 = 100 Diamonds inside the 5,000 daily cap, reverses rejected /
 *   chargeback transactions idempotently, and pays 50% consolation on screen-outs
 *   (ROE-7).
 *
 * Required env for feed: MYLEAD_API_TOKEN (matching engine/registry.mjs).
 * Required env for postback: MYLEAD_POSTBACK_SECRET.
 * Optional flag: MYLEAD_ENABLED (default off when 0/false; hides cleanly when
 * credentials are absent).
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hmacHex, ipAllowed, md5Hex, safeEqual, sha256Hex } from '../crypto.mjs';
import { diamondsFromUsd, readShare } from '../money.mjs';
import { isScreenoutSignal, readListedDiamonds } from '../screenout.mjs';
import {
  clickUrlCarriesUserId,
  estimateOfferMinutes,
  flagOn,
  mapOfferCategory,
  normalizeDevices,
  normalizeMilestones,
} from './contract.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const COMPACT_RE = /^[0-9a-f]{32}$/i;
const REQUEST_MS = 8000;
export const OFFER_LIMIT = 1500;
const MIN_RATING = 4;
const FEED_CACHE_MS = 60 * 1000;
export const MYLEAD_DEFAULT_ENDPOINT = 'https://api.mylead.global/api/external/v1/campaigns';

const BANNED_OFFER_TEXT = /\b(purchase|buy\s+now|deposit|wager|credit\s*cards?|creditcards?|loans?|payday|insurance(?:\s+quote)?|paid\s*trials?|free\s*trials?|payment\s+required|requires?\s+payment|enter\s+(your\s+)?card|casino|gambling|sportsbook|sweepstake|slots?\b|poker\s*room|real[\s-]?money|betting|roulette|blackjack|lottery|adult|xxx|porn|dating)\b/i;
const HOSTED_WALL_PATH = /\/(?:offerwall|reward-wall|wall)\b/i;
const LIB_DIR = dirname(fileURLToPath(import.meta.url));

const feedCache = new Map();

function envValue(env, name) {
  return String(env?.[name] || '').trim();
}

export function myleadApiToken(env) {
  return envValue(env, 'MYLEAD_API_TOKEN') || envValue(env, 'MYLEAD_API_KEY');
}

export function myleadPostbackSecret(env) {
  return envValue(env, 'MYLEAD_POSTBACK_SECRET') || envValue(env, 'MYLEAD_SECRET_KEY');
}

export function myleadOffersEndpoint(env) {
  return envValue(env, 'MYLEAD_OFFERS_ENDPOINT') || MYLEAD_DEFAULT_ENDPOINT;
}

export function myleadPostbackIps(env) {
  return envValue(env, 'MYLEAD_POSTBACK_IPS')
    .split(',')
    .map((ip) => ip.trim())
    .filter(Boolean);
}

export function myleadFeedEnabled(env) {
  if (!myleadApiToken(env)) return false;
  const rawFlag = envValue(env, 'MYLEAD_ENABLED');
  if (rawFlag !== '' && !flagOn(rawFlag)) return false;
  return true;
}

export function myleadUserId(userId) {
  const raw = String(userId || '').trim().toLowerCase();
  if (UUID_RE.test(raw)) return raw;
  if (COMPACT_RE.test(raw)) {
    return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`;
  }
  return '';
}

export function myleadOfferRequestUrl({ env, country, device } = {}) {
  const token = myleadApiToken(env);
  const endpoint = myleadOffersEndpoint(env);
  if (!token || !endpoint) return '';
  try {
    const url = new URL(endpoint);
    if (url.protocol !== 'https:') return '';
    const geo = String(country || env?.MYLEAD_COUNTRIES || '').trim().toUpperCase();
    if (/^[A-Z]{2}(,[A-Z]{2})*$/.test(geo) && !url.searchParams.has('country')) {
      url.searchParams.set('country', geo);
    }
    const dev = String(device || '').trim();
    if (dev && !url.searchParams.has('device')) {
      url.searchParams.set('device', dev);
    }
    return url.toString();
  } catch {
    return '';
  }
}

function httpsImage(raw) {
  const picture = String(raw || '').trim();
  if (/^https:\/\//i.test(picture)) return picture;
  return '';
}

function cleanTrackingHttpsUrl(raw) {
  const href = String(raw || '').trim();
  if (!href) return '';
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:') return '';
    if (url.username || url.password) return '';
    if (HOSTED_WALL_PATH.test(url.pathname) || /[?&]iframe=/i.test(url.search)) return '';
    return url.toString();
  } catch {
    return '';
  }
}

export function myleadClickUrl(raw, { userId, offerId, sub3 } = {}) {
  const uid = myleadUserId(userId);
  if (!uid) return '';
  let href = String(raw || '').trim();
  if (!href) return '';
  href = href
    .replace(/\[ml_sub1\]/gi, uid)
    .replace(/\{ml_sub1\}/gi, uid)
    .replace(/\[USER_ID\]/gi, uid)
    .replace(/\{USER_ID\}/gi, uid);
  if (offerId) {
    const oid = String(offerId).trim();
    href = href
      .replace(/\[ml_sub2\]/gi, oid)
      .replace(/\{ml_sub2\}/gi, oid);
  }
  try {
    const url = new URL(href);
    if (!clickUrlCarriesUserId(url.toString(), uid)) {
      url.searchParams.set('ml_sub1', uid);
    }
    if (offerId && !url.searchParams.get('ml_sub2')) {
      url.searchParams.set('ml_sub2', String(offerId).trim());
    }
    if (sub3 && !url.searchParams.get('ml_sub3')) {
      url.searchParams.set('ml_sub3', String(sub3).trim());
    }
    href = url.toString();
  } catch {
    return '';
  }
  const cleaned = cleanTrackingHttpsUrl(href);
  if (!cleaned) return '';
  return clickUrlCarriesUserId(cleaned, uid) ? cleaned : '';
}

function asNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim().replace(/[$,%\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function payoutUsdFromRow(row) {
  const candidates = [
    row?.payout_decimal,
    row?.payoutDecimal,
    row?.payoutUsd,
    row?.payout_usd,
    row?.rate,
    row?.commission,
    row?.payout,
  ];
  for (const item of candidates) {
    if (item && typeof item === 'object') {
      const nested = asNumber(item.usd ?? item.decimal ?? item.amount ?? item.value ?? item.min);
      if (nested !== null && nested > 0) return nested;
      continue;
    }
    const direct = asNumber(item);
    if (direct !== null && direct > 0) return direct;
  }
  const cents = asNumber(row?.payout_cents ?? row?.payoutCents);
  if (cents !== null && cents > 0) return cents / 100;
  return null;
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

function offerBody(row) {
  if (!row || typeof row !== 'object') return null;
  if (row.campaign && typeof row.campaign === 'object') return { ...row, ...row.campaign };
  if (row.offer && typeof row.offer === 'object') return { ...row, ...row.offer };
  return row;
}

function offerText(row) {
  const body = offerBody(row) || {};
  const cats = Array.isArray(body.categories)
    ? body.categories.map((c) => (typeof c === 'object' ? c?.name || c?.slug || '' : c)).join(' ')
    : String(body.category || '');
  return [
    body.name,
    body.title,
    body.campaign_name,
    body.description,
    body.short_description,
    body.requirements,
    body.conversion_type,
    body.model,
    cats,
  ].map((part) => String(part || '')).join(' ');
}

export function myleadRequiresBannedAction(row) {
  if (!row || typeof row !== 'object') return false;
  if (row.requiresPayment === true || row.paymentRequired === true) return true;
  const model = String(row.model || row.conversion_type || '').trim().toUpperCase();
  if (model === 'CPS' || model === 'REVSHARE') return true;
  return BANNED_OFFER_TEXT.test(offerText(row));
}

export function myleadPassesLocalQuality(row) {
  if (!row || typeof row !== 'object') return false;
  if (myleadRequiresBannedAction(row)) return false;
  const rating = readRating(row);
  if (rating !== null && rating < MIN_RATING) return false;
  return true;
}

export function mapMyleadAdapterOffer(row, { userId, share = 1 } = {}) {
  const body = offerBody(row);
  if (!body) return null;
  const currency = String(body.currency || row?.currency || 'USD').trim().toUpperCase();
  if (currency && currency !== 'USD') return null;
  const payoutUsd = payoutUsdFromRow(row) ?? payoutUsdFromRow(body);
  if (payoutUsd === null || payoutUsd <= 0) return null;
  const payoutDiamonds = diamondsFromUsd(payoutUsd, share);
  if (payoutDiamonds <= 0) return null;
  const id = String(body.id ?? body.campaign_id ?? body.offer_id ?? row?.id ?? '').trim();
  const title = String(body.name || body.title || body.campaign_name || '').trim();
  if (!id || !title) return null;
  const rawUrl = row?.tracking_link || row?.trackingUrl || row?.click_url || row?.clickUrl || row?.url
    || body.tracking_link || body.trackingUrl || body.click_url || body.clickUrl || body.url;
  const clickUrl = myleadClickUrl(rawUrl, { userId, offerId: id });
  if (!clickUrl) return null;
  const description = String(body.short_description || body.description || body.requirements || '').trim();
  const categoryHint = Array.isArray(body.categories)
    ? body.categories.map((c) => (typeof c === 'object' ? c?.name || '' : c)).join(' ')
    : String(body.category || body.conversion_type || body.model || '');
  const category = mapOfferCategory(categoryHint || `${title} ${description}`);
  const rawEvents = Array.isArray(row?.events)
    ? row.events
    : Array.isArray(body.events)
      ? body.events
      : Array.isArray(body.goals)
        ? body.goals
        : [];
  const milestones = normalizeMilestones(rawEvents, { OFFERWALL_USER_SHARE: String(share) }, 'mylead');
  const explicitMinutes = readMinutes(row) ?? readMinutes(body);
  const estimatedMinutes = estimateOfferMinutes({
    ...body,
    ...row,
    category,
    estimatedMinutes: explicitMinutes,
    payoutDiamonds,
    milestones,
  });
  const mapped = {
    id,
    provider: 'mylead',
    title,
    description,
    image: httpsImage(body.image || body.logo || body.icon || body.banner || body.preview_url),
    category,
    payoutDiamonds,
    payoutUsd,
    estimatedMinutes,
    devices: normalizeDevices(row?.devices || body.devices || body.device || body.os || body.platform),
    repeatable: Boolean(body.repeatable || body.multiple_conversions),
    clickUrl,
    kind: 'offer',
    rating: readRating(row) ?? readRating(body),
    conversion: readConversion(row) ?? readConversion(body),
    epc: asNumber(row?.epc ?? body.epc),
    requirements: String(body.requirements || '').trim(),
    events: rawEvents,
    milestones,
    model: body.model || body.conversion_type || '',
  };
  if (!myleadPassesLocalQuality(mapped)) return null;
  return mapped;
}

function offerRows(payload) {
  if (Array.isArray(payload?.campaigns)) return payload.campaigns;
  if (Array.isArray(payload?.offers)) return payload.offers;
  if (Array.isArray(payload?.data?.campaigns)) return payload.data.campaigns;
  if (Array.isArray(payload?.data?.offers)) return payload.data.offers;
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload)) return payload;
  return [];
}

async function optionalModule(fileName) {
  const abs = join(LIB_DIR, '..', fileName);
  if (!existsSync(abs)) return null;
  try {
    return await import(pathToFileURL(abs).href);
  } catch {
    return null;
  }
}

async function applyQualityGate(offers) {
  const gate = await optionalModule('qualityGate.mjs');
  if (gate && typeof gate.filterOffersByQuality === 'function') {
    return gate.filterOffersByQuality(offers, { provider: 'mylead' });
  }
  const engineQuality = await optionalModule('engine/quality.mjs');
  if (engineQuality && typeof engineQuality.offerPassesCatalogQuality === 'function') {
    return offers.filter((offer) => engineQuality.offerPassesCatalogQuality(offer));
  }
  return offers;
}

async function hideCompletedOffers(offers, ctx) {
  const activity = await optionalModule('activity.mjs');
  const rows = ctx?.activityRows || ctx?.activity;
  if (activity && typeof activity.hideCompletedOneTimeOffers === 'function' && Array.isArray(rows)) {
    return activity.hideCompletedOneTimeOffers(offers, rows, ctx?.userId);
  }
  const listed = ctx?.completedOfferIds || ctx?.completedOffers;
  if (!Array.isArray(listed) || listed.length === 0) return offers;
  const completed = new Set(
    listed.map((item) => String(item || '').trim().replace(/^mylead:/, '')).filter(Boolean),
  );
  return offers.filter((offer) => offer.repeatable || !completed.has(String(offer.id)));
}

export function clearMyleadFeedCache() {
  feedCache.clear();
}

async function fetchMyleadPayload(ctx) {
  const env = ctx?.env || process.env;
  const token = myleadApiToken(env);
  if (!token) return null;
  const requestUrl = myleadOfferRequestUrl({ env, country: ctx?.country });
  if (!requestUrl) return null;
  const now = Number(ctx?.now) || Date.now();
  const hit = feedCache.get(requestUrl);
  if (hit && hit.expires > now) return hit.payload;

  const fetchImpl = typeof ctx?.fetchImpl === 'function' ? ctx.fetchImpl : fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_MS);
  try {
    const response = await fetchImpl(requestUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!response?.ok) return null;
    const payload = await response.json().catch(() => null);
    if (!payload || typeof payload !== 'object' || payload.error || payload.success === false) {
      return null;
    }
    feedCache.set(requestUrl, { expires: now + FEED_CACHE_MS, payload });
    return payload;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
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

export function myleadPostbackSignature({ userId, transactionId, payout, secret }) {
  return hmacHex('sha256', secret, `${userId}:${transactionId}:${payout}`);
}

export function myleadSignatureValid({ fields, headers, secret, userId, offerId, transactionId, payoutRaw }) {
  if (!secret) return false;
  const bearer = String(headers?.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const headerSecret = String(headers?.['x-mylead-secret'] || '').trim();
  const querySecret = field(fields, 'secret', 'secret_key', 'token');
  for (const candidate of [querySecret, headerSecret, bearer]) {
    if (candidate && safeEqual(candidate, secret)) return true;
  }

  const receivedSig = field(fields, 'sig', 'signature', 'hash').trim().toLowerCase();
  if (!receivedSig || !userId || !transactionId) return false;

  const hmacExpected = myleadPostbackSignature({
    userId,
    transactionId,
    payout: payoutRaw,
    secret,
  }).toLowerCase();
  if (safeEqual(hmacExpected, receivedSig)) return true;

  const shaExpected = sha256Hex(`${userId}${offerId || ''}${transactionId}${secret}`).toLowerCase();
  if (safeEqual(shaExpected, receivedSig)) return true;

  const md5Expected = md5Hex(`${userId}${transactionId}${payoutRaw}${secret}`).toLowerCase();
  return safeEqual(md5Expected, receivedSig);
}

function parsePayoutUsd(fields) {
  const decimalRaw = field(fields, 'payout_decimal', 'payoutDecimal', 'payout_usd', 'payoutUsd', 'payout', 'amount_usd');
  if (decimalRaw !== '') {
    const parsed = Number(decimalRaw);
    if (Number.isFinite(parsed)) return parsed;
  }
  const centsRaw = field(fields, 'payout_cents', 'payoutCents');
  if (centsRaw !== '') {
    const cents = Number(centsRaw);
    if (Number.isFinite(cents)) return cents / 100;
  }
  return 0;
}

/**
 * Parse a MyLead S2S postback into the settle event shape used by
 * /api/offerwall/mylead.
 */
export function parseMyleadPostback({ query, body, headers, env, ip } = {}) {
  const fields = {
    ...(query && typeof query === 'object' ? query : {}),
    ...(body && typeof body === 'object' && !Array.isArray(body) ? body : {}),
  };
  const secret = myleadPostbackSecret(env);
  const share = readShare(env, 'mylead');
  const userId = myleadUserId(field(fields, 'user_id', 'userId', 'ml_sub1', 'subid', 'cid', 'uid'));
  const offerId = field(fields, 'offer_id', 'offerId', 'campaign_id', 'ml_sub2');
  const transactionId = field(fields, 'txid', 'transaction_id', 'transactionId', 'lead_id').trim();
  const payoutRaw = field(fields, 'payout_decimal', 'payoutDecimal', 'payout_usd', 'payout', 'payout_cents');
  const payoutUsd = parsePayoutUsd(fields);
  const baseDiamonds = Math.abs(diamondsFromUsd(Math.abs(payoutUsd), share));
  const explicitListed = readListedDiamonds(fields, share);
  const listedDiamonds = explicitListed > 0 ? explicitListed : baseDiamonds;

  const allow = myleadPostbackIps(env);
  const ipOk = ipAllowed(ip, allow);
  const sigOk = myleadSignatureValid({
    fields,
    headers,
    secret,
    userId,
    offerId,
    transactionId,
    payoutRaw,
  });
  const verified = sigOk && ipOk && Boolean(userId) && Boolean(transactionId);

  const statusRaw = field(fields, 'status', 'lead_status', 'type').trim().toLowerCase();
  const reversal = payoutUsd < 0 || /^(rejected|reversed|chargeback|cancel(?:led|ed)|-1|2|0)$/.test(statusRaw);
  const screenout = !reversal && (
    /^(screen[\s_-]?out|screened[\s_-]?out|disqualif(?:y|ied)|quota[\s_-]?full|3)$/.test(statusRaw)
    || isScreenoutSignal(statusRaw)
  );
  const pending = !reversal && !screenout && /^(pending|pre_approved|hold|waiting)$/.test(statusRaw);
  const credit = !reversal && !screenout && !pending && (
    statusRaw === '' || /^(approved|completed|credited|1|ok|paid)$/.test(statusRaw)
  );

  let kind = 'pending';
  let diamonds = 0;
  if (reversal) {
    kind = 'reversal';
    diamonds = -Math.abs(baseDiamonds);
  } else if (screenout) {
    kind = 'screenout';
    // Provider payout on screen-out is 0 unless MyLead explicitly paid a screen-out fee;
    // fn_offerwall_settle awards 50% of listedDiamonds when listedDiamonds > 0.
    const providerPaid = field(fields, 'screenout_paid') === '1' ? baseDiamonds : 0;
    diamonds = providerPaid;
  } else if (credit) {
    kind = 'credit';
    diamonds = baseDiamonds;
  }

  // Provider payout on screen-out is 0 unless MyLead explicitly paid a screen-out fee;
  // payoutUsd must also be 0 when unpaid so fn_offerwall_settle / createMemoryLedger
  // treat it purely as 50% consolation of listedDiamonds without adding provider_diamonds.
  const screenoutPaid = field(fields, 'screenout_paid') === '1';
  const effectivePayoutUsd = screenout && !screenoutPaid ? 0 : payoutUsd;

  return {
    userId,
    offerId,
    transactionId,
    referenceId: field(fields, 'reference_id', 'ref_id') || transactionId,
    kind,
    diamonds,
    listedDiamonds,
    payoutUsd: effectivePayoutUsd,
    test: field(fields, 'test', 'debug') === '1' || field(fields, 'test', 'debug') === 'true',
    fraudFlags: [],
    ...(allow.length > 0 ? { ipAllowlist: allow } : {}),
    verified,
  };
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

export const MYLEAD_ENGINE_PROVIDER = Object.freeze({
  id: 'mylead',
  name: 'MyLead',
  adapter: 'mylead.mjs',
  credentialEnv: Object.freeze(['MYLEAD_API_TOKEN']),
  postbackSecretEnv: 'MYLEAD_POSTBACK_SECRET',
  currencyRate: 100,
});

export async function registerMyleadWithMicroTaskEngine() {
  const registry = await optionalModule('engine/registry.mjs');
  if (!registry || typeof registry.registerFutureProvider !== 'function') return false;
  return registry.registerFutureProvider(MYLEAD_ENGINE_PROVIDER);
}

const myleadAdapter = {
  id: 'mylead',
  name: 'MyLead',
  requiredEnv: ['MYLEAD_API_TOKEN'],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    const userId = myleadUserId(ctx?.userId);
    if (!userId || !myleadFeedEnabled(env)) return [];
    const payload = await fetchMyleadPayload(ctx);
    if (!payload) return [];
    const share = readShare(env, 'mylead');
    const mapped = [];
    for (const row of offerRows(payload)) {
      const offer = mapMyleadAdapterOffer(row, { userId, share });
      if (offer) mapped.push(offer);
    }
    const gated = await applyQualityGate(rankOffers(mapped));
    const visible = await hideCompletedOffers(gated, ctx);
    return visible.slice(0, OFFER_LIMIT).map((offer) => ({
      id: offer.id,
      provider: 'mylead',
      title: offer.title,
      description: offer.description,
      image: offer.image,
      category: offer.category,
      payoutDiamonds: offer.payoutDiamonds,
      estimatedMinutes: offer.estimatedMinutes,
      devices: offer.devices,
      repeatable: offer.repeatable,
      clickUrl: offer.clickUrl,
      kind: 'offer',
      rating: offer.rating,
      conversion: offer.conversion,
      epc: offer.epc,
      requirements: offer.requirements,
      ...(Array.isArray(offer.milestones) && offer.milestones.length > 0 ? { milestones: offer.milestones } : {}),
      payoutUsd: offer.payoutUsd,
    }));
  },

  buildClickUrl(ctx) {
    const offer = ctx?.offer || {};
    return myleadClickUrl(offer.clickUrl || offer.tracking_link || offer.url, {
      userId: ctx?.userId,
      offerId: offer.id,
    });
  },

  verifyPostback(ctx) {
    const event = parseMyleadPostback({
      query: ctx?.query,
      body: ctx?.body,
      headers: ctx?.headers,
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

export default myleadAdapter;
