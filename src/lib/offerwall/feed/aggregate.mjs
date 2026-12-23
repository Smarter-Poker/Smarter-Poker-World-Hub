/**
 * Merge registered Earn Diamonds adapters into one feed.
 *
 * Drops missing or zero payouts, keeps the highest Diamond payout when two
 * providers list the same offer, and drops only a failed provider. Results
 * cache per user and geo for a few minutes.
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { clientIp } from '../crypto.mjs';
import { readDailyCap } from '../money.mjs';
import { OFFER_CATEGORIES, dedupeOffersByHighestPayout, dropUnpaidOffers } from '../adapters/contract.mjs';
import {
  enabledOfferwallAdapters,
  ensureOfferwallAdaptersLoaded,
  loadRegisteredOffers,
} from '../adapters/index.mjs';

const QUALITY_GATE_FILE = join(dirname(fileURLToPath(import.meta.url)), '../qualityGate.mjs');
const HIDDEN_HOSTED_WALL_PROVIDERS = new Set(['admantum', 'rewardtym', 'offerwallgg', 'mylead']);

export const OFFER_FEED_CACHE_MS = 3 * 60 * 1000;

const cache = new Map();

function countryOf(req) {
  const raw = req?.headers?.['x-vercel-ip-country'];
  const country = String(raw || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : '';
}

export function offerFeedCacheKey({ userId, ip, country, lang, userAgent }) {
  return [
    String(userId || ''),
    String(country || ''),
    String(ip || ''),
    String(lang || ''),
    String(userAgent || '').slice(0, 80),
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

async function applyCuratedQualityGate(offers) {
  if (!existsSync(QUALITY_GATE_FILE)) return offers;
  try {
    const gate = await import(pathToFileURL(QUALITY_GATE_FILE).href);
    if (typeof gate.filterOffersByQuality !== 'function') return [];
    return gate.filterOffersByQuality(offers);
  } catch (error) {
    console.warn('[offerwall] quality gate failed', error?.message || error);
    return [];
  }
}

/**
 * @param {{ req?: object, userId: string, env?: NodeJS.ProcessEnv|Record<string, string|undefined>, now?: number }} input
 */
export async function buildOfferFeed({ req, userId, env = process.env, now = Date.now() } = {}) {
  await ensureOfferwallAdaptersLoaded();

  const ip = clientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '');
  const lang = String(req?.headers?.['accept-language'] || '').split(',')[0].trim();
  const country = countryOf(req);
  const key = offerFeedCacheKey({ userId, ip, country, lang, userAgent });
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
  });

  const unpaidDropped = dropHiddenHostedWalls(
    dedupeOffersByHighestPayout(dropUnpaidOffers(loaded.offers, env)),
  );
  const featuredKept = unpaidDropped.filter((offer) => isFeaturedPlayerSurvey(offer));
  const gated = await applyCuratedQualityGate(
    unpaidDropped.filter((offer) => !isFeaturedPlayerSurvey(offer)),
  );
  const pinned = pinFeaturedOffers(sortByHighestPayout([...featuredKept, ...gated]));
  const offers = pinned.offers;

  const enabled = enabledOfferwallAdapters(env);
  const failed = new Set(loaded.failures.map((item) => item.provider));
  const providers = enabled.map((adapter) => ({
    id: adapter.id,
    name: adapter.name,
    ok: !failed.has(adapter.id),
    count: offers.filter((offer) => offer.provider === adapter.id).length,
  }));

  const value = {
    featured: pinned.featured,
    offers,
    failures: loaded.failures,
    providers,
    categories: OFFER_CATEGORIES.map((item) => ({
      ...item,
      count: offers.filter((offer) => offer.category === item.id).length,
    })),
    dailyCap: readDailyCap(env),
    cached: false,
    generatedAt: new Date(now).toISOString(),
  };

  writeOfferFeedCache(key, value, now);
  return value;
}
