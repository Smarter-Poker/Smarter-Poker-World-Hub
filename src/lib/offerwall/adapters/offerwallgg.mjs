/**
 * Offerwall.GG adapter for the shared Earn Diamonds feed.
 *
 * Docs:
 *   https://offerwall.gg/developers
 *   https://offerwall.gg/developers/quickstart
 *   https://offerwall.gg/openapi.json
 *   https://offerwall.gg/developers/postbacks
 *
 * Per-offer catalogue: GET https://offerwall.gg/api/v1/offers
 *   appId = OFFERWALLGG_PUBLIC_KEY
 *   X-Api-Key = OFFERWALLGG_SECRET_KEY (never in the URL)
 *   userId so every offer carries a clickUrl
 * Click: the API clickUrl, or /wall/{publicKey}/click/{id}?userId=
 * Never the hosted wall iframe URL /wall/{publicKey}?userId=
 * Postback: existing parser in ../providers.mjs
 *
 * This file does not register itself. The aggregator thread wires adapters.
 */

import {
  clickUrlCarriesUserId,
  mapOfferCategory,
  normalizeDevices,
} from './contract.mjs';
import { diamondsFromProviderCurrency, diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';

export const OFFERWALLGG_ID = 'offerwallgg';
export const OFFERWALLGG_REQUIRED_ENV = Object.freeze([
  'OFFERWALLGG_PUBLIC_KEY',
  'OFFERWALLGG_SECRET_KEY',
  'OFFERWALLGG_PLACEMENT_ID',
]);

const OFFERS_ENDPOINT = 'https://offerwall.gg/api/v1/offers';
const WALL_ORIGIN = 'https://offerwall.gg';
const OFFER_LIMIT = 200;
const FETCH_TIMEOUT_MS = 8000;

function envValue(env, name) {
  const value = env?.[name];
  return typeof value === 'string' ? value.trim() : '';
}

function envReady(env) {
  return OFFERWALLGG_REQUIRED_ENV.every((name) => envValue(env, name) !== '');
}

function httpsUrl(raw) {
  const text = String(raw || '').trim();
  if (!/^https:\/\//i.test(text)) return '';
  try {
    const url = new URL(text);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

function offerIdOf(offer) {
  if (!offer || typeof offer !== 'object') return '';
  const raw = offer.id ?? offer.offerId ?? offer.offer_id;
  if (raw === undefined || raw === null || String(raw).trim() === '') return '';
  return String(raw).trim();
}

/**
 * Click URL documented by Offerwall.GG. Records the click, then redirects.
 * Never send the player to the advertiser preview URL.
 */
export function offerwallGgClickUrl({ publicKey, offerId, userId }) {
  const key = String(publicKey || '').trim();
  const id = String(offerId || '').trim();
  const uid = String(userId || '').trim();
  if (!key || !id || !uid) return '';
  return `${WALL_ORIGIN}/wall/${encodeURIComponent(key)}/click/${encodeURIComponent(id)}?userId=${encodeURIComponent(uid)}`;
}

/** Hosted wall iframe, not a per-offer click. Native feed must not use it. */
export function isOfferwallGgHostedWallUrl(raw) {
  const href = httpsUrl(raw);
  if (!href) return false;
  try {
    const url = new URL(href);
    if (url.origin !== WALL_ORIGIN) return false;
    return /^\/wall\/[^/]+\/?$/.test(url.pathname);
  } catch {
    return false;
  }
}

function attributedClickUrl({ apiClickUrl, publicKey, offerId, userId }) {
  const fromApi = httpsUrl(apiClickUrl);
  if (
    fromApi
    && clickUrlCarriesUserId(fromApi, userId)
    && !isOfferwallGgHostedWallUrl(fromApi)
  ) {
    return fromApi;
  }
  return offerwallGgClickUrl({ publicKey, offerId, userId });
}

/**
 * Reward is already in the placement currency. The live postback treats
 * currencyAmount as Diamonds at 100 per USD, so the feed uses the same rule.
 * payoutUsd wins when the catalogue includes it.
 */
export function offerwallGgPayoutDiamonds(offer, env = process.env) {
  const share = readShare(env, OFFERWALLGG_ID);
  if (offer && offer.payoutUsd !== undefined && offer.payoutUsd !== null && offer.payoutUsd !== '') {
    const fromUsd = diamondsFromUsd(offer.payoutUsd, share);
    if (fromUsd > 0) return fromUsd;
  }
  return diamondsFromProviderCurrency(offer?.reward, share);
}

function descriptionOf(offer) {
  const description = String(offer?.description || '').trim();
  const requirements = String(offer?.requirements || '').trim();
  if (description && requirements && description !== requirements) {
    return `${description} ${requirements}`;
  }
  return description || requirements;
}

/**
 * Map one Offerwall.GG catalogue row onto the fields normalizeOffer reads.
 * Returns null when the row cannot credit or cannot carry our user subid.
 */
export function mapOfferwallGgOffer(offer, { userId, env = process.env } = {}) {
  const id = offerIdOf(offer);
  const title = String(offer?.name || offer?.title || '').trim();
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const clickUrl = attributedClickUrl({
    apiClickUrl: offer?.clickUrl,
    publicKey,
    offerId: id,
    userId,
  });
  if (!id || !title || !clickUrl || !clickUrlCarriesUserId(clickUrl, userId)) return null;

  const payoutDiamonds = offerwallGgPayoutDiamonds(offer, env);
  if (!Number.isFinite(payoutDiamonds) || payoutDiamonds <= 0) return null;

  const category = mapOfferCategory(
    offer?.categories || offer?.category || `${title} ${descriptionOf(offer)}`,
  );

  return {
    id,
    provider: OFFERWALLGG_ID,
    title,
    description: descriptionOf(offer),
    image: httpsUrl(offer?.image),
    category,
    payoutDiamonds,
    estimatedMinutes: offer?.lengthMinutes ?? offer?.estimatedMinutes ?? null,
    devices: normalizeDevices(offer?.devices),
    repeatable: Boolean(offer?.multipleConversions),
    clickUrl,
    kind: 'offer',
  };
}

export function offerwallGgOffersRequestUrl({ env, userId, ip, userAgent, country }) {
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const uid = String(userId || '').trim();
  if (!publicKey || !uid) return '';
  const url = new URL(OFFERS_ENDPOINT);
  url.searchParams.set('appId', publicKey);
  url.searchParams.set('userId', uid);
  url.searchParams.set('limit', String(OFFER_LIMIT));
  if (ip) url.searchParams.set('ip', String(ip).trim());
  if (userAgent) url.searchParams.set('userAgent', String(userAgent).trim());
  const iso = String(country || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(iso)) url.searchParams.set('country', iso);
  return url.toString();
}

async function readOffersPayload(response) {
  const payload = await response.json();
  if (!payload || payload.success !== true) return [];
  const rows = payload?.data?.offers;
  return Array.isArray(rows) ? rows : [];
}

/** What the partner said when it refused us, short and without our keys. */
async function refusalReason(response, env) {
  let text = '';
  try {
    text = await response.text();
  } catch {
    return '';
  }
  try {
    const body = JSON.parse(text);
    const error = body?.error && typeof body.error === 'object' ? body.error : body;
    const said = [error?.code, error?.message, typeof body?.error === 'string' ? body.error : '']
      .filter((part) => typeof part === 'string' && part.trim());
    if (said.length) text = said.join(' ');
  } catch {
    // Not JSON (an edge or firewall page); its text is the reason.
    text = text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ');
  }
  for (const name of OFFERWALLGG_REQUIRED_ENV) {
    const value = envValue(env, name);
    if (value) text = text.split(value).join('[key]');
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, 200);
}

async function fetchOffers(ctx = {}) {
  const env = ctx.env || process.env;
  const userId = String(ctx.userId || '').trim();
  if (!envReady(env) || !userId) return [];

  const requestUrl = offerwallGgOffersRequestUrl({
    env,
    userId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    country: ctx.country,
  });
  if (!requestUrl) return [];

  const fetchImpl = typeof ctx.fetchImpl === 'function' ? ctx.fetchImpl : fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetchImpl(requestUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Api-Key': envValue(env, 'OFFERWALLGG_SECRET_KEY'),
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      const reason = await refusalReason(response, env);
      throw new Error(`offerwallgg_http_${response.status}${reason ? `: ${reason}` : ''}`);
    }
    const rows = await readOffersPayload(response);
    const offers = [];
    for (const row of rows) {
      const mapped = mapOfferwallGgOffer(row, { userId, env });
      if (mapped) offers.push(mapped);
    }
    return offers;
  } finally {
    clearTimeout(timer);
  }
}

function buildClickUrl(ctx = {}) {
  const env = ctx.env || process.env;
  const userId = String(ctx.userId || '').trim();
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const offer = ctx.offer && typeof ctx.offer === 'object' ? ctx.offer : null;
  const offerId = offerIdOf(offer) || String(offer?.id || '').replace(/^offerwallgg:/, '');
  if (!offerId) return '';
  return attributedClickUrl({
    apiClickUrl: offer?.clickUrl,
    publicKey,
    offerId,
    userId,
  });
}

function verifyPostback(ctx = {}) {
  const provider = getProvider(OFFERWALLGG_ID);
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

/**
 * Offerwall.GG publishes GET /api/v1/offers, so this partner is not a
 * survey-router wall tile. The contract asks adapters with a per-offer API
 * to return null here.
 */
async function getFallbackTile() {
  return null;
}

const offerwallGgAdapter = {
  id: OFFERWALLGG_ID,
  name: 'Offerwall.GG',
  requiredEnv: [...OFFERWALLGG_REQUIRED_ENV],
  fetchOffers,
  buildClickUrl,
  verifyPostback,
  getFallbackTile,
};

export default offerwallGgAdapter;
