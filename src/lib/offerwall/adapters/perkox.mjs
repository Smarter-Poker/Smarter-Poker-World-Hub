/**
 * PerkOX Dynamic Offer API, one player at a time.
 *
 * Docs: https://docs.perkox.com/apis/dynamic-api (read 2026-12-26)
 *   GET https://api.perkox.com/offerwall/api/offers
 *   Authorization: Bearer <PERKOX_API_TOKEN>
 *   app_id, player_id required.
 *   Postback HMAC-SHA256 of click_id|conversion_id|payout|status.
 *
 * PERKOX_ENABLED must be on. Credentials are not issued yet.
 */

import { hideCompletedOneTimeOffers } from '../activity.mjs';
import { filterOffersByQuality } from '../qualityGate.mjs';
import { diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';
import {
  clickUrlCarriesUserId,
  envReady,
  flagOn,
  mapOfferCategory,
  normalizeDevices,
  normalizeMilestones,
} from './contract.mjs';

const REQUIRED_ENV = Object.freeze(['PERKOX_API_TOKEN', 'PERKOX_APP_ID', 'PERKOX_POSTBACK_SECRET']);
const OFFERS_URL = 'https://api.perkox.com/offerwall/api/offers';
const REQUEST_MS = 8000;
export const OFFER_LIMIT = 1500;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function httpsImage(raw) {
  const picture = String(raw || '').trim();
  return /^https:\/\//i.test(picture) ? picture : '';
}

function asNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim().replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function perkoxClickUrl(raw, { userId, offerId, appId } = {}) {
  const uid = String(userId || '').trim().toLowerCase();
  if (!UUID_RE.test(uid)) return '';
  let href = String(raw || '').trim();
  if (!href) {
    href = `https://tracking.perkox.com/click?offer_id=${encodeURIComponent(offerId || '')}`;
  }
  href = href.replace(/\{PUB_ID\}/gi, String(appId || '')).replace(/\{OFFER_ID\}/gi, String(offerId || ''));
  try {
    const url = new URL(href);
    const host = url.hostname.toLowerCase();
    const ours = host === 'perkox.com' || host.endsWith('.perkox.com');
    if (url.protocol !== 'https:' || !ours) return '';
    url.searchParams.set('player_id', uid);
    if (offerId) url.searchParams.set('offer_id', String(offerId));
    if (!url.searchParams.get('click_id')) url.searchParams.set('click_id', uid);
    const clickUrl = url.toString();
    return clickUrlCarriesUserId(clickUrl, uid) ? clickUrl : '';
  } catch {
    return '';
  }
}

export function mapPerkoxOffer(row, { env, userId, share = 1 } = {}) {
  if (!row || typeof row !== 'object') return null;
  const payoutUsd = asNumber(row.payout);
  if (payoutUsd === null || payoutUsd <= 0) return null;
  const payoutDiamonds = diamondsFromUsd(payoutUsd, share);
  if (payoutDiamonds <= 0) return null;
  const id = String(row.id ?? row.offer_id ?? '').trim();
  const title = String(row.name || row.title || '').trim();
  if (!id || !title) return null;
  const clickUrl = perkoxClickUrl(row.link || row.clickUrl, {
    userId,
    offerId: id,
    appId: env?.PERKOX_APP_ID,
  });
  if (!clickUrl) return null;
  const description = String(row.description || row.requirements || '').trim();
  const cats = Array.isArray(row.categories)
    ? row.categories.map((item) => (typeof item === 'object' ? item?.name || '' : item)).join(' ')
    : String(row.category || row.model || '');
  const devices = Array.isArray(row.devices)
    ? row.devices.map((item) => (typeof item === 'object' ? item?.name || '' : item))
    : row.devices;
  const events = Array.isArray(row.events) ? row.events : [];
  return {
    id,
    provider: 'perkox',
    title,
    description,
    image: httpsImage(row.thumbnail || row.image),
    category: mapOfferCategory(cats || `${title} ${description}`),
    payoutDiamonds,
    payoutUsd,
    estimatedMinutes: asNumber(row.loi ?? row.estimatedMinutes),
    devices: normalizeDevices(devices),
    geo: [],
    repeatable: false,
    clickUrl,
    kind: 'offer',
    rating: asNumber(row.rating),
    conversion: asNumber(row.conversion_rate ?? row.conversion),
    requirements: String(row.requirements || '').trim(),
    events,
    milestones: normalizeMilestones(events, env, 'perkox'),
  };
}

function offerRows(payload) {
  if (Array.isArray(payload?.data?.data)) return payload.data.data;
  if (Array.isArray(payload?.data?.offers?.data)) return payload.data.offers.data;
  if (Array.isArray(payload?.offers)) return payload.offers;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

const adapter = {
  id: 'perkox',
  name: 'PerkOX',
  requiredEnv: [...REQUIRED_ENV],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    const userId = String(ctx?.userId || '').trim().toLowerCase();
    if (!flagOn(env.PERKOX_ENABLED) || !envReady(env, REQUIRED_ENV) || !UUID_RE.test(userId)) return [];
    const url = new URL(OFFERS_URL);
    url.searchParams.set('app_id', String(env.PERKOX_APP_ID).trim());
    url.searchParams.set('player_id', userId);
    if (ctx?.country) url.searchParams.set('country', String(ctx.country).trim().toUpperCase());
    const response = await (ctx.fetchImpl || fetch)(url.toString(), {
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${String(env.PERKOX_API_TOKEN).trim()}`,
      },
      signal: AbortSignal.timeout(REQUEST_MS),
    });
    if (!response.ok) throw new Error(`perkox_http_${response.status}`);
    const payload = await response.json();
    const share = readShare(env, 'perkox');
    const mapped = offerRows(payload).map((row) => mapPerkoxOffer(row, { env, userId, share })).filter(Boolean);
    const gated = filterOffersByQuality(mapped, { provider: 'perkox' });
    const rows = ctx?.activityRows || ctx?.activity;
    return Array.isArray(rows) ? hideCompletedOneTimeOffers(gated, rows, userId) : gated;
  },

  buildClickUrl(ctx) {
    const env = ctx?.env || process.env;
    const offer = ctx?.offer || {};
    return perkoxClickUrl(offer.clickUrl || offer.link, {
      userId: ctx?.userId,
      offerId: offer.id,
      appId: env.PERKOX_APP_ID,
    });
  },

  verifyPostback(ctx) {
    const parsed = getProvider('perkox').parse({
      query: ctx?.query,
      body: ctx?.body,
      env: ctx?.env || process.env,
    });
    return { ...parsed, status: parsed.kind };
  },

  async getFallbackTile() {
    return null;
  },
};

export default adapter;
