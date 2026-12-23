/**
 * Build one Earn Diamonds feed from every enabled adapter.
 * A provider failure drops only that provider. Results cache for a few minutes.
 */

import { clientIp } from '../crypto.mjs';
import { readDailyCap } from '../money.mjs';
import { enabledOfferwallAdapters } from '../adapters/index.mjs';
import { FEED_CATEGORIES } from './categories.mjs';
import { applyActivity, completedHistory } from './activity.mjs';
import { dedupeOffers, normalizeFeedOffer, sortOffers } from './normalize.mjs';

const CACHE_MS = 3 * 60 * 1000;
const cache = new Map();

function cacheKey(userId, ip, userAgent) {
  return `${userId}|${ip}|${String(userAgent || '').slice(0, 80)}`;
}

function countryOf(req) {
  const raw = req?.headers?.['x-vercel-ip-country'];
  const country = String(raw || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : '';
}

export async function loadProviderOffers({ req, userId, env = process.env, fetchImpl = fetch }) {
  const ip = clientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '');
  const country = countryOf(req);
  const key = cacheKey(userId, ip, userAgent);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;

  const adapters = enabledOfferwallAdapters(env);
  const providers = [];
  const collected = [];

  await Promise.all(adapters.map(async (adapter) => {
    const ctx = { req, userId, env, ip, userAgent, country, fetchImpl };
    try {
      let raw = await adapter.fetchOffers(ctx);
      if (!Array.isArray(raw)) raw = [];
      if (raw.length === 0 && typeof adapter.getFallbackTile === 'function') {
        const tile = adapter.getFallbackTile(ctx);
        if (tile) raw = [tile];
      }
      const offers = raw.map((offer) => normalizeFeedOffer({
        ...offer,
        provider: offer.provider || adapter.id,
        providerName: offer.providerName || adapter.name,
      }, env)).filter(Boolean);
      collected.push(...offers);
      providers.push({ id: adapter.id, name: adapter.name, ok: true, count: offers.length });
    } catch (error) {
      console.warn('[offerwall] feed provider failed', adapter.id, error?.message || error);
      providers.push({ id: adapter.id, name: adapter.name, ok: false, count: 0, error: `${adapter.name} Could Not Load.` });
    }
  }));

  const value = { offers: dedupeOffers(collected), providers };
  cache.set(key, { expires: Date.now() + CACHE_MS, value });
  return value;
}

export function presentFeed({ offers, providers, events, earnedToday, dailyCap, sort = 'rate', category = '' }) {
  const { visible, pending } = applyActivity(offers, events);
  const filtered = category ? visible.filter((offer) => offer.category === category) : visible;
  const sorted = sortOffers(filtered, sort);
  const counts = Object.fromEntries(FEED_CATEGORIES.map((item) => [item.id, 0]));
  for (const offer of visible) counts[offer.category] = (counts[offer.category] || 0) + 1;
  const okCount = providers.filter((provider) => provider.ok).length;
  const health = providers.length === 0 ? 'down' : okCount === 0 ? 'down' : okCount < providers.length ? 'degraded' : 'live';
  return {
    offers: sorted,
    quickWins: sortOffers(visible.filter((offer) => offer.estimatedMinutes < 5), 'rate').slice(0, 8),
    pending,
    completed: completedHistory(events),
    categories: FEED_CATEGORIES.map((item) => ({ ...item, count: counts[item.id] || 0 })),
    availableCount: visible.length,
    earnedToday,
    dailyCap,
    providers,
    health,
  };
}

export function clearFeedCache() {
  cache.clear();
}

export { readDailyCap };
