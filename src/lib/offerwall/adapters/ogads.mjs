/**
 * OGAds Offer API adapter for the shared Earn Diamonds feed.
 *
 * Docs: GET {OGADS_API_ENDPOINT} (https://appcomplete.org/api/v2) with
 * Authorization: Bearer <OGADS_API_KEY>. Required query: ip, user_agent.
 * Recommended: lang, site. Optional: ctype, max, aff_sub4 / aff_sub5.
 * ctype is left unset so every offer type returns.
 *
 * Click URLs carry aff_sub4=<uid>.<hmac>, the same signed subid the existing
 * /api/offerwall/ogads postback verifies. Credits still settle there.
 *
 * This file does not register itself. The aggregator thread imports it.
 */

import { ogadsAffSub4 } from '../crypto.mjs';
import { diamondsFromUsd, readShare } from '../money.mjs';
import {
  ogadsCategory,
  ogadsEndpoint,
  ogadsOfferRequestUrl,
  ogadsPayoutUsd,
  ogadsTransactionId,
} from '../ogads.mjs';
import { getProvider } from '../providers.mjs';
import {
  clickUrlCarriesUserId,
  mapOfferCategory,
  normalizeDevices,
} from './contract.mjs';

const OFFER_LIMIT = 40;
const REQUEST_MS = 8000;

function httpsImage(raw) {
  const picture = String(raw || '').trim();
  return /^https:\/\//i.test(picture) ? picture : '';
}

function offerRows(payload) {
  if (Array.isArray(payload?.offers)) return payload.offers;
  if (Array.isArray(payload)) return payload;
  return [];
}

/**
 * Put our signed OGAds subid on a tracking link. The UUID stays in the URL
 * so clickUrlCarriesUserId can see it, and the hmac is what the postback checks.
 */
export function attachOgadsUserSubid(link, userId, apiKey) {
  const href = String(link || '').trim();
  const affSub4 = ogadsAffSub4(userId, apiKey);
  if (!href || !affSub4) return '';
  try {
    const url = new URL(href);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    url.searchParams.set('aff_sub4', affSub4);
    const clickUrl = url.toString();
    return clickUrlCarriesUserId(clickUrl, userId) ? clickUrl : '';
  } catch {
    return '';
  }
}

export function mapOgadsAdapterOffer(offer, { userId, apiKey, share = 1 } = {}) {
  if (!offer || typeof offer !== 'object') return null;
  const payoutUsd = ogadsPayoutUsd(offer);
  if (payoutUsd === null || payoutUsd <= 0) return null;
  const payoutDiamonds = diamondsFromUsd(payoutUsd, share);
  if (payoutDiamonds <= 0) return null;
  const clickUrl = attachOgadsUserSubid(offer.link || offer.url || offer.clickUrl, userId, apiKey);
  if (!clickUrl) return null;
  const title = String(offer.name_short || offer.name || offer.title || '').trim();
  const id = String(offer.offerid || offer.offer_id || offer.id || '').trim();
  if (!title || !id) return null;
  const description = String(offer.adcopy || offer.description || '').trim();
  const mapped = {
    id,
    provider: 'ogads',
    title,
    description,
    image: httpsImage(offer.picture || offer.icon || offer.image),
    category: mapOfferCategory(ogadsCategory(offer) || offer.category || `${title} ${description}`),
    payoutDiamonds,
    payoutUsd,
    estimatedMinutes: null,
    devices: normalizeDevices(offer.device || offer.devices),
    repeatable: false,
    clickUrl,
    kind: 'offer',
  };
  const rating = offer.rating ?? offer.stars ?? offer.star_rating;
  if (rating !== undefined && rating !== null) mapped.rating = rating;
  const conversion = offer.conversion ?? offer.conversion_rate ?? offer.cvr ?? offer.cr;
  if (conversion !== undefined && conversion !== null) mapped.conversion = conversion;
  if (offer.epc !== undefined && offer.epc !== null) mapped.epc = offer.epc;
  return mapped;
}

async function fetchOgadsPayload(ctx) {
  const env = ctx?.env || process.env;
  if (!ogadsEndpoint(env) || !String(env?.OGADS_API_KEY || '').trim()) return null;
  const requestUrl = ogadsOfferRequestUrl({
    env,
    userId: ctx?.userId,
    ip: String(ctx?.ip || '').trim(),
    userAgent: String(ctx?.userAgent || '').trim(),
    lang: String(ctx?.lang || '').trim(),
  });
  if (!requestUrl) return null;

  const fetchImpl = typeof ctx?.fetchImpl === 'function' ? ctx.fetchImpl : fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_MS);
  try {
    const response = await fetchImpl(requestUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${env.OGADS_API_KEY}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`ogads_http_${response.status}`);
    }
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

const ogadsAdapter = {
  id: 'ogads',
  name: 'OGAds',
  requiredEnv: ['OGADS_API_KEY', 'OGADS_AFFILIATE_ID', 'OGADS_API_ENDPOINT'],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    const payload = await fetchOgadsPayload(ctx);
    if (!payload) return [];
    const share = readShare(env, 'ogads');
    const offers = [];
    for (const row of offerRows(payload)) {
      const mapped = mapOgadsAdapterOffer(row, {
        userId: ctx?.userId,
        apiKey: env.OGADS_API_KEY,
        share,
      });
      if (mapped) offers.push(mapped);
      if (offers.length >= OFFER_LIMIT) break;
    }
    return offers;
  },

  buildClickUrl(ctx) {
    const env = ctx?.env || process.env;
    const offer = ctx?.offer || {};
    return attachOgadsUserSubid(
      offer.clickUrl || offer.link || offer.url,
      ctx?.userId,
      env.OGADS_API_KEY,
    );
  },

  verifyPostback(ctx) {
    const env = ctx?.env || process.env;
    const query = {
      ...(ctx?.query && typeof ctx.query === 'object' ? ctx.query : {}),
      ...(ctx?.body && typeof ctx.body === 'object' && !Array.isArray(ctx.body) ? ctx.body : {}),
    };
    const provider = getProvider('ogads');
    if (!provider) return { verified: false };
    const event = provider.parse({
      query,
      body: ctx?.body,
      env,
      requestUrl: ctx?.requestUrl,
    });
    const userId = String(event?.userId || '');
    const transactionId = String(event?.transactionId || ogadsTransactionId({
      offerId: query.offer_id,
      userId,
      ran: query.ran,
      ts: query.ts || query.datetime,
    }) || '');
    return {
      verified: Boolean(event?.verified),
      status: event?.kind,
      userId,
      transactionId,
      diamonds: Number(event?.diamonds) || 0,
    };
  },

  async getFallbackTile() {
    // OGAds has a per-offer API. An empty list is not a hosted wall.
    return null;
  },
};

export default ogadsAdapter;
