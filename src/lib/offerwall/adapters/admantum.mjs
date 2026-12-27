/**
 * AdMantum offer-feed adapter.
 *
 * Docs: https://www.admantum.com/documentation/
 * Offers API: GET https://admantum.com/api/v3/offers/?appid=&uid=&ip=&device=
 * Click links from that API use `user` as the publisher user id. The hosted
 * wall is https://www.admantum.com/offers?appid=&uid=.
 * Postback hash is MD5 of uid + offer id + virtual currency + secret, verified
 * by the existing parser in ../providers.mjs. Credits stay on
 * /api/offerwall/admantum.
 *
 * Env: ADMANTUM_APP_ID, ADMANTUM_SECRET_KEY. The secret never leaves the server
 * and is not sent to the offers API.
 */

import {
  clickUrlCarriesUserId,
  envReady,
  statedCountries,
  statedOfferMinutes,
  normalizeMilestones,
} from './contract.mjs';
import { diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';

export const ADMANTUM_REQUIRED_ENV = Object.freeze(['ADMANTUM_APP_ID', 'ADMANTUM_SECRET_KEY']);
export const ADMANTUM_OFFERS_ENDPOINT = 'https://admantum.com/api/v3/offers/';
export const ADMANTUM_WALL_BASE = 'https://www.admantum.com/offers';

const FETCH_MS = 8000;
export const OFFER_LIMIT = 2000;
const ADMANTUM_DEVICES = new Set(['android', 'desktop', 'iphone', 'ipad']);

function trim(value) {
  return String(value ?? '').trim();
}

function userIdOf(ctx) {
  return trim(ctx?.userId).toLowerCase();
}

function appIdOf(env) {
  const appid = trim(env?.ADMANTUM_APP_ID);
  return appid && appid !== '0' ? appid : '';
}

/** Map a browser user agent onto AdMantum's one-device filter. */
export function admantumDevice(userAgent) {
  const ua = trim(userAgent).toLowerCase();
  if (!ua) return '';
  if (/\bipad\b/.test(ua)) return 'ipad';
  if (/\b(iphone|ipod)\b/.test(ua)) return 'iphone';
  if (/\bandroid\b/.test(ua)) return 'android';
  return 'desktop';
}

export function admantumOffersUrl({ env, userId, ip, userAgent, strictDevice = false } = {}) {
  const appid = appIdOf(env);
  const uid = trim(userId);
  if (!appid || !uid) return '';
  const url = new URL(ADMANTUM_OFFERS_ENDPOINT);
  url.searchParams.set('appid', appid);
  url.searchParams.set('uid', uid);
  const clientIp = trim(ip);
  if (clientIp) url.searchParams.set('ip', clientIp);
  if (strictDevice === true) {
    const device = admantumDevice(userAgent);
    if (ADMANTUM_DEVICES.has(device)) url.searchParams.set('device', device);
  }
  return url.toString();
}

export function admantumWallUrl({ env, userId } = {}) {
  const appid = appIdOf(env);
  const uid = trim(userId);
  if (!appid || !uid) return '';
  const url = new URL(ADMANTUM_WALL_BASE);
  url.searchParams.set('appid', appid);
  url.searchParams.set('uid', uid);
  return url.toString();
}

/**
 * Keep an https AdMantum click URL and force our stable user subid onto it.
 * Offer links document `user`; wall links document `uid`.
 */
export function admantumClickUrl(rawLink, userId) {
  const uid = trim(userId);
  const link = trim(rawLink);
  if (!uid || !link) return '';
  try {
    const url = new URL(link);
    if (url.protocol !== 'https:') return '';
    if (url.searchParams.has('uid') && !url.searchParams.has('user')) {
      url.searchParams.set('uid', uid);
    } else {
      url.searchParams.set('user', uid);
    }
    const built = url.toString();
    return clickUrlCarriesUserId(built, uid) ? built : '';
  } catch {
    return '';
  }
}

function payoutUsd(offer) {
  const raw = offer?.offer_payout ?? offer?.payoutUsd ?? offer?.payout;
  if (raw === undefined || raw === null || raw === '') return null;
  const amount = Number(String(raw).replace(/[$,\s]/g, ''));
  return Number.isFinite(amount) ? amount : null;
}

function categoryText(offer) {
  const categories = Array.isArray(offer?.offer_categories) ? offer.offer_categories.join(' ') : '';
  return [offer?.offer_type, categories, offer?.offer_title, offer?.offer_description]
    .map((part) => trim(part))
    .filter(Boolean)
    .join(' ');
}

function httpsImage(raw) {
  const image = trim(raw);
  return /^https:\/\//i.test(image) ? image : '';
}

/**
 * Map one AdMantum API row onto a feed offer. Unpaid, untitled, or unlinkable
 * rows return null.
 */
export function normalizeAdmantumOffer(offer, { userId, env } = {}) {
  if (!offer || typeof offer !== 'object') return null;
  const id = trim(offer.offer_id ?? offer.id);
  const title = trim(offer.offer_title ?? offer.title);
  const clickUrl = admantumClickUrl(offer.offer_link || offer.clickUrl || offer.link, userId);
  if (!id || !title || !clickUrl) return null;

  const usd = payoutUsd(offer);
  const share = readShare(env || {}, 'admantum');
  const payoutDiamonds = usd !== null && usd > 0 ? diamondsFromUsd(usd, share) : 0;
  if (payoutDiamonds <= 0) return null;

  const text = categoryText(offer);
  const rawEvents = Array.isArray(offer.offer_events)
    ? offer.offer_events
    : Array.isArray(offer.events)
      ? offer.events
      : [];
  const milestones = normalizeMilestones(rawEvents, env || {}, 'admantum');
  const estimatedMinutes = statedOfferMinutes(offer);
  const mapped = {
    id,
    provider: 'admantum',
    title,
    description: trim(offer.offer_description || offer.offer_requirements || offer.description),
    image: httpsImage(offer.offer_image || offer.image),
    category: text,
    payoutUsd: usd,
    payoutDiamonds,
    estimatedMinutes,
    devices: Array.isArray(offer.offer_devices) ? offer.offer_devices : offer.devices,
    geo: statedCountries(offer),
    repeatable: /\bsurvey/i.test(text),
    clickUrl,
    kind: 'offer',
  };
  if (milestones.length > 0) mapped.milestones = milestones;
  if (rawEvents.length > 0) mapped.events = rawEvents;
  if (offer.offer_requirements) mapped.requirements = trim(offer.offer_requirements);
  if (offer.rating !== undefined && offer.rating !== null) mapped.rating = offer.rating;
  if (offer.conversion !== undefined && offer.conversion !== null) mapped.conversion = offer.conversion;
  return mapped;
}

export function normalizeAdmantumOffers(payload, { userId, env } = {}) {
  if (!payload || payload.success === false) return [];
  const rows = Array.isArray(payload.offers) ? payload.offers : Array.isArray(payload) ? payload : [];
  const offers = [];
  for (const row of rows) {
    const offer = normalizeAdmantumOffer(row, { userId, env });
    if (offer) offers.push(offer);
    if (offers.length >= OFFER_LIMIT) break;
  }
  return offers;
}

async function fetchOffers(ctx = {}) {
  const env = ctx.env || process.env;
  const userId = userIdOf(ctx);
  if (!envReady(env, ADMANTUM_REQUIRED_ENV) || !userId) return [];
  const requestUrl = admantumOffersUrl({
    env,
    userId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    strictDevice: ctx.strictDevice === true,
  });
  if (!requestUrl) return [];

  const fetchImpl = typeof ctx.fetchImpl === 'function' ? ctx.fetchImpl : fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_MS);
  try {
    const response = await fetchImpl(requestUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response?.ok) {
      ctx.onIncomplete?.(`admantum_http_${response?.status || 0}`);
      return [];
    }
    const payload = await response.json();
    if (!payload || payload.success === false) ctx.onIncomplete?.('admantum_refused');
    return normalizeAdmantumOffers(payload, { userId, env });
  } catch (error) {
    console.warn('[offerwall] admantum offers failed', error?.message || error);
    ctx.onIncomplete?.('admantum_unreachable');
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function buildClickUrl(ctx = {}) {
  const userId = userIdOf(ctx);
  const env = ctx.env || process.env;
  if (!userId || !appIdOf(env)) return '';
  const offer = ctx.offer && typeof ctx.offer === 'object' ? ctx.offer : null;
  const fromOffer = admantumClickUrl(offer?.clickUrl || offer?.offer_link || offer?.link, userId);
  if (fromOffer) return fromOffer;
  return admantumWallUrl({ env, userId });
}

function verifyPostback(ctx = {}) {
  const provider = getProvider('admantum');
  if (!provider || typeof provider.parse !== 'function') {
    return { verified: false };
  }
  const parsed = provider.parse({
    query: ctx.query,
    body: ctx.body,
    env: ctx.env || process.env,
    requestUrl: ctx.requestUrl,
  });
  return {
    verified: Boolean(parsed?.verified),
    status: parsed?.kind,
    userId: parsed?.userId,
    transactionId: parsed?.transactionId,
    diamonds: parsed?.diamonds,
  };
}

async function getFallbackTile() {
  // AdMantum publishes a per-offer API, so the feed uses fetchOffers.
  return null;
}

const admantumAdapter = {
  id: 'admantum',
  name: 'AdMantum',
  requiredEnv: [...ADMANTUM_REQUIRED_ENV],
  fetchOffers,
  buildClickUrl,
  verifyPostback,
  getFallbackTile,
};

export default admantumAdapter;
