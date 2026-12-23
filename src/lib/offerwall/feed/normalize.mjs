/**
 * Shared offer shape, payout filter, and cross-provider dedupe.
 * Diamonds use the same 100-per-USD math as the postbacks.
 */

import { diamondsFromUsd, readShare } from '../money.mjs';
import { estimateMinutes, mapOfferCategory } from './categories.mjs';

export function dedupeKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function normalizeFeedOffer(input, env = process.env) {
  if (!input || typeof input !== 'object') return null;
  const provider = String(input.provider || '').trim();
  const id = String(input.id || '').trim();
  const title = String(input.title || '').trim();
  const clickUrl = String(input.clickUrl || '').trim();
  if (!provider || !id || !title || !clickUrl) return null;

  const share = readShare(env, provider);
  let diamonds = Number(input.diamonds);
  if (!Number.isFinite(diamonds) || diamonds <= 0) {
    diamonds = diamondsFromUsd(input.payoutUsd, share);
  } else {
    diamonds = Math.floor(diamonds * share);
  }
  if (!Number.isFinite(diamonds) || diamonds <= 0) return null;

  const category = mapOfferCategory(input.categoryText || input.category || `${title} ${input.description || ''}`);
  const estimatedMinutes = estimateMinutes(category, input.estimatedMinutes);
  const requirements = Array.isArray(input.requirements)
    ? input.requirements.map((item) => String(item || '').trim()).filter(Boolean)
    : String(input.requirements || '').trim()
      ? [String(input.requirements).trim()]
      : [];

  return {
    id: `${provider}:${id}`,
    offerId: id,
    provider,
    providerName: String(input.providerName || provider),
    title,
    description: String(input.description || '').trim(),
    image: String(input.image || '').trim(),
    category,
    diamonds,
    estimatedMinutes,
    diamondsPerMinute: diamonds / estimatedMinutes,
    requirements,
    devices: Array.isArray(input.devices) ? input.devices.map(String) : [],
    clickUrl,
    repeatable: Boolean(input.repeatable),
    multiStep: Boolean(input.multiStep),
    remainingDiamonds: Number.isFinite(Number(input.remainingDiamonds)) ? Math.floor(Number(input.remainingDiamonds)) : diamonds,
    kind: input.kind === 'wall' ? 'wall' : 'offer',
    createdAt: input.createdAt || null,
  };
}

/** Keep the highest Diamond payout when two providers list the same offer. */
export function dedupeOffers(offers) {
  const best = new Map();
  for (const offer of offers) {
    if (!offer) continue;
    const key = offer.kind === 'wall' ? offer.id : dedupeKey(offer.title);
    if (!key) continue;
    const current = best.get(key);
    if (!current || offer.diamonds > current.diamonds) best.set(key, offer);
  }
  return [...best.values()];
}

export function sortOffers(offers, sort) {
  const rows = [...offers];
  if (sort === 'reward') rows.sort((a, b) => b.diamonds - a.diamonds || a.title.localeCompare(b.title));
  else if (sort === 'fastest') rows.sort((a, b) => a.estimatedMinutes - b.estimatedMinutes || b.diamonds - a.diamonds);
  else if (sort === 'newest') rows.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')) || b.diamonds - a.diamonds);
  else rows.sort((a, b) => b.diamondsPerMinute - a.diamondsPerMinute || b.diamonds - a.diamonds);
  return rows;
}
