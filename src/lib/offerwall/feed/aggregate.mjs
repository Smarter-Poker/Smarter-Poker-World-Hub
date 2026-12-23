/**
 * Merge registered Earn Diamonds adapters into one feed.
 *
 * Drops missing or zero payouts, keeps the highest Diamond payout when two
 * providers list the same offer, and drops only a failed provider. Results
 * cache per user and geo for a few minutes.
 */

import { clientIp } from '../crypto.mjs';
import { microTaskArtSrc } from '../microTaskArt.mjs';
import { readDailyCap } from '../money.mjs';
import { filterOffersByQuality } from '../qualityGate.mjs';
import { OFFER_CATEGORIES, dedupeOffersByHighestPayout, dropUnpaidOffers } from '../adapters/contract.mjs';
import {
  OFFERWALL_ADAPTERS,
  enabledOfferwallAdapters,
  ensureOfferwallAdaptersLoaded,
  loadRegisteredOffers,
} from '../adapters/index.mjs';

const HIDDEN_HOSTED_WALL_PROVIDERS = new Set(['admantum', 'rewardtym', 'offerwallgg', 'gemiad', 'mylead']);

export const OFFER_FEED_CACHE_MS = 3 * 60 * 1000;

const cache = new Map();

function headerText(value) {
  if (Array.isArray(value)) return String(value[0] || '').trim();
  return String(value || '').trim();
}

function countryOf(req) {
  const country = headerText(req?.headers?.['x-vercel-ip-country']).toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : '';
}

export function offerFeedCacheKey({ userId, ip, country, lang, userAgent, surveyCompleted = false }) {
  return [
    String(userId || ''),
    String(country || ''),
    String(ip || ''),
    String(lang || ''),
    String(userAgent || '').slice(0, 80),
    surveyCompleted ? '1' : '0',
  ].join('|');
}

export function readOfferFeedCache(key, now = Date.now()) {
  const hit = cache.get(key);
  if (!hit || hit.expires <= now) {
    if (hit) cache.delete(key);
    return null;
  }
  return hit.value;
}

export function writeOfferFeedCache(key, value, now = Date.now()) {
  cache.set(key, { expires: now + OFFER_FEED_CACHE_MS, value });
}

export function clearOfferFeedCache() {
  cache.clear();
}

function sortByHighestPayout(offers) {
  return [...offers].sort((left, right) => {
    const delta = (right.payoutDiamonds || 0) - (left.payoutDiamonds || 0);
    if (delta !== 0) return delta;
    return String(left.id || '').localeCompare(String(right.id || ''));
  });
}

/** Hosted walls stay hidden for AdMantum, RewardTym, and Offerwall.GG. Native API offers stay. */
export function dropHiddenHostedWalls(offers) {
  return (Array.isArray(offers) ? offers : []).filter((offer) => {
    if (offer?.kind !== 'wall') return true;
    return !HIDDEN_HOSTED_WALL_PROVIDERS.has(String(offer.provider || ''));
  });
}

export function isFeaturedPlayerSurvey(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.featured === true) return true;
  if (String(offer.provider || '').trim().toLowerCase() === 'smarterpoker') return true;
  return /smarter\.?poker\s+player\s+survey/i.test(String(offer.title || ''));
}

export function pinFeaturedOffers(offers) {
  const featured = [];
  const rest = [];
  for (const offer of Array.isArray(offers) ? offers : []) {
    if (isFeaturedPlayerSurvey(offer)) featured.push(offer);
    else rest.push(offer);
  }
  return { featured: featured[0] || null, offers: [...featured, ...rest] };
}

function applyCuratedQualityGate(offers) {
  try {
    return filterOffersByQuality(offers);
  } catch (error) {
    console.warn('[offerwall] quality gate failed', error?.message || error);
    return [];
  }
}

function providerCounts(offers, adapters) {
  return adapters.map((adapter) => ({
    id: adapter.id,
    count: offers.filter((offer) => offer.provider === adapter.id).length,
  }));
}

export function isFirstPartyOfferImage(raw) {
  const src = String(raw || '').trim();
  if (!src) return false;
  if (src.startsWith('/')) return true;
  try {
    const url = new URL(src);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host === 'smarter.poker' || host.endsWith('.smarter.poker');
  } catch {
    return false;
  }
}

export function withFirstPartyHeroImage(offer) {
  if (!offer || typeof offer !== 'object') return offer;
  const rawImage = String(offer.image || '').trim();
  if (isFirstPartyOfferImage(rawImage)) return offer;
  return {
    ...offer,
    partnerImage: rawImage,
    image: `https://smarter.poker${microTaskArtSrc(offer, 1200)}`,
  };
}

/**
 * @param {{ req?: object, userId: string, env?: NodeJS.ProcessEnv|Record<string, string|undefined>, now?: number, surveyCompleted?: boolean }} input
 */
export async function buildOfferFeed({
  req,
  userId,
  env = process.env,
  now = Date.now(),
  surveyCompleted = false,
} = {}) {
  await ensureOfferwallAdaptersLoaded();

  const completed = Boolean(surveyCompleted);
  const ip = clientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '');
  const lang = String(req?.headers?.['accept-language'] || '').split(',')[0].trim();
  const country = countryOf(req);
  const key = offerFeedCacheKey({ userId, ip, country, lang, userAgent, surveyCompleted: completed });
  const cached = readOfferFeedCache(key, now);
  if (cached) {
    return { ...cached, cached: true };
  }

  const loaded = await loadRegisteredOffers({
    userId,
    env,
    ip,
    userAgent,
    lang,
    req,
    country,
    surveyCompleted: completed,
  });

  const unpaidDropped = dropHiddenHostedWalls(
    dedupeOffersByHighestPayout(dropUnpaidOffers(loaded.offers, env)),
  );
  const featuredKept = unpaidDropped.filter((offer) => isFeaturedPlayerSurvey(offer));
  const gated = applyCuratedQualityGate(
    unpaidDropped.filter((offer) => !isFeaturedPlayerSurvey(offer)),
  );
  const pinned = pinFeaturedOffers(
    sortByHighestPayout([...featuredKept, ...gated]).map((offer) => withFirstPartyHeroImage(offer)),
  );
  const offers = pinned.offers;

  const enabled = enabledOfferwallAdapters(env);
  const failed = new Set(loaded.failures.map((item) => item.provider));
  const before = providerCounts(unpaidDropped, enabled);
  const providers = enabled.map((adapter) => ({
    id: adapter.id,
    name: adapter.name,
    ok: !failed.has(adapter.id),
    count: offers.filter((offer) => offer.provider === adapter.id).length,
    countBeforeGate: before.find((row) => row.id === adapter.id)?.count || 0,
  }));

  const value = {
    featured: pinned.featured,
    offers,
    failures: loaded.failures,
    providers,
    beforeGate: unpaidDropped.length,
    afterGate: offers.length,
    categories: OFFER_CATEGORIES.map((item) => ({
      ...item,
      count: offers.filter((offer) => offer.category === item.id).length,
    })),
    dailyCap: readDailyCap(env),
    cached: false,
    generatedAt: new Date(now).toISOString(),
  };

  console.info('[offerwall] feed', {
    adapters: OFFERWALL_ADAPTERS.length,
    enabled: enabled.length,
    beforeGate: value.beforeGate,
    afterGate: value.afterGate,
    failures: loaded.failures.map((item) => item.provider),
  });

  if (OFFERWALL_ADAPTERS.length > 0) {
    writeOfferFeedCache(key, value, now);
  }
  return value;
}
