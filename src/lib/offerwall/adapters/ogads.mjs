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
  statedCountries,
  statedOfferMinutes,
  mapOfferCategory,
  normalizeDevices,
  normalizeMilestones,
} from './contract.mjs';

export const OFFER_LIMIT = 1000;
const REQUEST_MS = 8000;

const OGADS_VARIANT_UAS = Object.freeze([
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Mobile Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36',
]);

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
  const category = mapOfferCategory(ogadsCategory(offer) || offer.category || `${title} ${description}`);
  const rawEvents = Array.isArray(offer.events) ? offer.events : Array.isArray(offer.goals) ? offer.goals : [];
  const milestones = normalizeMilestones(rawEvents, { OFFERWALL_USER_SHARE: String(share) }, 'ogads');
  const estimatedMinutes = statedOfferMinutes(offer);
  const mapped = {
    id,
    provider: 'ogads',
    title,
    description,
    image: httpsImage(offer.picture || offer.icon || offer.image),
    category,
    payoutDiamonds,
    payoutUsd,
    estimatedMinutes,
    devices: normalizeDevices(offer.device || offer.devices),
    geo: statedCountries(offer),
    repeatable: false,
    clickUrl,
    kind: 'offer',
  };
  if (milestones.length > 0) mapped.milestones = milestones;
  const rating = offer.rating ?? offer.stars ?? offer.star_rating;
  if (rating !== undefined && rating !== null) mapped.rating = rating;
  const conversion = offer.conversion ?? offer.conversion_rate ?? offer.cvr ?? offer.cr;
  if (conversion !== undefined && conversion !== null) mapped.conversion = conversion;
  if (offer.epc !== undefined && offer.epc !== null) mapped.epc = offer.epc;
  return mapped;
}

function uaFamily(ua) {
  const text = String(ua || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(text)) return 'ios';
  if (/android/.test(text)) return 'android';
  if (/windows|macintosh|x11/.test(text)) return 'desktop';
  return 'other';
}

function buildOgadsUserAgents(primaryUa, strictDevice = false) {
  const cleanPrimary = String(primaryUa || '').trim();
  if (!cleanPrimary) return [];
  if (strictDevice === true) return [cleanPrimary];
  const seenFamilies = new Set([uaFamily(cleanPrimary)]);
  const uas = [cleanPrimary];
  for (const candidate of OGADS_VARIANT_UAS) {
    const fam = uaFamily(candidate);
    if (!seenFamilies.has(fam)) {
      seenFamilies.add(fam);
      uas.push(candidate);
    }
  }
  return uas;
}

async function fetchOgadsPayloadForUa(ctx, userAgent, { allowFail = false } = {}) {
  const env = ctx?.env || process.env;
  if (!ogadsEndpoint(env) || !String(env?.OGADS_API_KEY || '').trim()) return null;
  const requestUrl = ogadsOfferRequestUrl({
    env,
    userId: ctx?.userId,
    ip: String(ctx?.ip || '').trim(),
    userAgent: String(userAgent || '').trim(),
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
      if (allowFail) return null;
      throw new Error(`ogads_http_${response.status}`);
    }
    return await response.json();
  } catch (err) {
    if (allowFail) return null;
    throw err;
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
    const ip = String(ctx?.ip || '').trim();
    const primaryUa = String(ctx?.userAgent || '').trim();
    if (!ip || !primaryUa || !ogadsEndpoint(env) || !String(env?.OGADS_API_KEY || '').trim()) {
      return [];
    }
    const uas = buildOgadsUserAgents(primaryUa, ctx?.strictDevice === true);
    const payloads = await Promise.all(
      uas.map((ua, index) => fetchOgadsPayloadForUa(ctx, ua, { allowFail: index > 0 })),
    );
    if (payloads.some((payload) => !payload)) ctx?.onIncomplete?.('ogads_device_list_missing');
    const share = readShare(env, 'ogads');
    const byId = new Map();
    for (const payload of payloads) {
      if (!payload) continue;
      for (const row of offerRows(payload)) {
        const mapped = mapOgadsAdapterOffer(row, {
          userId: ctx?.userId,
          apiKey: env.OGADS_API_KEY,
          share,
        });
        if (!mapped) continue;
        const existing = byId.get(mapped.id);
        if (!existing) {
          byId.set(mapped.id, mapped);
        } else {
          const mergedDevices = [...new Set([...(existing.devices || []), ...(mapped.devices || [])])];
          byId.set(mapped.id, {
            ...(mapped.payoutDiamonds > existing.payoutDiamonds ? mapped : existing),
            devices: mergedDevices,
          });
        }
        if (byId.size >= OFFER_LIMIT) break;
      }
      if (byId.size >= OFFER_LIMIT) break;
    }
    return [...byId.values()].slice(0, OFFER_LIMIT);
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
      ip: ctx?.ip,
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
