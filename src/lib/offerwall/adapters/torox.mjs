/**
 * Torox native campaign API for Earn Diamonds.
 *
 * Docs: https://torox.io/publisher-integration-guide/ (read 2026-12-26)
 *   GET https://api.wall.torox.io/partner/campaigns?source_id=&token=&goals=all
 *   Click: signed redirect https://api.wall.torox.io/click/r
 *     sig = HMAC-SHA256(token, source_id|campaign_id|uid|ts)
 *   Postback stays on /api/offerwall/torox. Reversals are negative amount/payout.
 *
 * TOROX_ENABLED must be on. The same screen, registry and publication path as
 * every other catalog partner decide which Torox offers a player may see.
 */

import { hideCompletedOneTimeOffers } from '../activity.mjs';
import { filterOffersByQuality } from '../qualityGate.mjs';
import { hmacHex } from '../crypto.mjs';
import { diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';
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
const FEED_CACHE_MS = 10 * 60 * 1000;
export const OFFER_LIMIT = 1500;
const CAMPAIGNS_URL = 'https://api.wall.torox.io/partner/campaigns';
const CLICK_URL = 'https://api.wall.torox.io/click/r';
const feedCache = new Map();

function envValue(env, name) {
  return String(env?.[name] || '').trim();
}

export function toroxPlacementId(env) {
  return envValue(env, 'TOROX_PLACEMENT_ID');
}

export function toroxAppToken(env) {
  return envValue(env, 'TOROX_APP_TOKEN');
}

export function toroxFeedEnabled(env) {
  return flagOn(env?.TOROX_ENABLED) && Boolean(toroxPlacementId(env)) && Boolean(toroxAppToken(env));
}

export function toroxUserId(userId) {
  const raw = String(userId || '').trim().toLowerCase();
  return UUID_RE.test(raw) ? raw : '';
}

export function toroxClickSignature({ sourceId, campaignId, userId, ts, token }) {
  return hmacHex('sha256', token, `${sourceId}|${campaignId}|${userId}|${ts}`);
}

export function toroxClickUrl({ env, userId, campaignId, now = Date.now() } = {}) {
  const uid = toroxUserId(userId);
  const sourceId = toroxPlacementId(env);
  const token = toroxAppToken(env);
  const campaign = String(campaignId || '').trim();
  if (!uid || !sourceId || !token || !campaign) return '';
  const ts = String(Math.floor(Number(now) / 1000));
  const url = new URL(CLICK_URL);
  url.searchParams.set('source_id', sourceId);
  url.searchParams.set('campaign_id', campaign);
  url.searchParams.set('uid', uid);
  url.searchParams.set('ts', ts);
  url.searchParams.set('sig', toroxClickSignature({ sourceId, campaignId: campaign, userId: uid, ts, token }));
  const clickUrl = url.toString();
  return clickUrlCarriesUserId(clickUrl, uid) ? clickUrl : '';
}

function httpsImage(raw) {
  const picture = String(raw || '').trim();
  if (/^https:\/\//i.test(picture)) return picture;
  if (/^http:\/\/.+/i.test(picture)) return picture.replace(/^http:/i, 'https:');
  return '';
}

function asNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim().replace(/[$,%\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function mapToroxOffer(row, { env, userId, share = 1, now } = {}) {
  if (!row || typeof row !== 'object') return null;
  const payoutUsd = asNumber(row.payout);
  if (payoutUsd === null || payoutUsd <= 0) return null;
  const payoutDiamonds = diamondsFromUsd(payoutUsd, share);
  if (payoutDiamonds <= 0) return null;
  const id = String(row.offerId ?? row.campaign_id ?? row.id ?? '').trim();
  const title = String(row.name || row.title || '').trim();
  if (!id || !title) return null;
  const clickUrl = toroxClickUrl({ env, userId, campaignId: id, now });
  if (!clickUrl) return null;
  const ratingCount = asNumber(row.userRatingCount);
  const rating = ratingCount > 0 ? asNumber(row.userRatingAvg) : null;
  const description = String(row.description || row.callToAction || '').trim();
  const events = Array.isArray(row.events) ? row.events : [];
  return {
    id,
    provider: 'torox',
    title,
    description,
    image: httpsImage(row.image || row.coverImage),
    category: mapOfferCategory(row.verticalNames || row.payoutType || `${title} ${description}`),
    payoutDiamonds,
    payoutUsd,
    estimatedMinutes: null,
    devices: normalizeDevices(row.os === 'mobile' ? 'ios,android' : row.os),
    geo: statedCountries({ countries: row.geos === 'AA' ? '*' : row.geos }),
    repeatable: false,
    clickUrl,
    kind: 'offer',
    rating,
    conversion: null,
    requirements: String(row.callToAction || '').trim(),
    events,
    milestones: normalizeMilestones(events, env, 'torox'),
  };
}

export function clearToroxFeedCache() {
  feedCache.clear();
}

async function fetchToroxCampaigns(ctx) {
  const env = ctx?.env || process.env;
  const sourceId = toroxPlacementId(env);
  const token = toroxAppToken(env);
  if (!sourceId || !token) return [];
  const now = Number(ctx?.now) || Date.now();
  const key = `${sourceId}|${ctx?.country || ''}`;
  const hit = feedCache.get(key);
  if (hit && hit.expires > now) return hit.rows;
  const url = new URL(CAMPAIGNS_URL);
  url.searchParams.set('source_id', sourceId);
  url.searchParams.set('token', token);
  url.searchParams.set('goals', 'all');
  const geo = String(ctx?.country || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(geo)) url.searchParams.set('geo', geo);
  const fetchImpl = typeof ctx?.fetchImpl === 'function' ? ctx.fetchImpl : fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_MS);
  try {
    const response = await fetchImpl(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response?.ok) {
      ctx?.onIncomplete?.(`torox_http_${Number(response?.status) || 0}`);
      return [];
    }
    const rows = await response.json().catch(() => null);
    if (!Array.isArray(rows)) {
      ctx?.onIncomplete?.('torox_unreadable');
      return [];
    }
    feedCache.set(key, { expires: now + FEED_CACHE_MS, rows });
    return rows;
  } catch {
    ctx?.onIncomplete?.(controller.signal.aborted ? 'torox_timeout' : 'torox_unreachable');
    return [];
  } finally {
    clearTimeout(timer);
  }
}

const adapter = {
  id: 'torox',
  name: 'Torox',
  requiredEnv: ['TOROX_PLACEMENT_ID', 'TOROX_APP_TOKEN'],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    const userId = toroxUserId(ctx?.userId);
    if (!userId || !toroxFeedEnabled(env)) return [];
    const share = readShare(env, 'torox');
    const mapped = [];
    for (const row of await fetchToroxCampaigns(ctx)) {
      const offer = mapToroxOffer(row, { env, userId, share, now: ctx?.now });
      if (offer) mapped.push(offer);
    }
    const gated = filterOffersByQuality(mapped, { provider: 'torox' });
    const rows = ctx?.activityRows || ctx?.activity;
    const visible = Array.isArray(rows) ? hideCompletedOneTimeOffers(gated, rows, userId) : gated;
    return visible.slice(0, OFFER_LIMIT);
  },

  buildClickUrl(ctx) {
    const env = ctx?.env || process.env;
    const offer = ctx?.offer || {};
    return toroxClickUrl({
      env,
      userId: ctx?.userId,
      campaignId: offer.id || offer.offerId,
      now: ctx?.now,
    });
  },

  verifyPostback(ctx) {
    const parsed = getProvider('torox').parse({
      query: ctx?.query,
      body: ctx?.body,
      env: ctx?.env || process.env,
      ip: ctx?.ip,
    });
    return { ...parsed, status: parsed.kind };
  },

  async getFallbackTile() {
    return null;
  },
};

export default adapter;
