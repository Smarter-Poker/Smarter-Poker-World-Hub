/**
 * Curated Earn Diamonds quality gate.
 *
 * Keep best-paying, likely offers. When a provider reports a star rating,
 * require 4 or more. Drop gambling, deposits, purchases, credit cards,
 * loans, insurance, and paid trials. Missing rating or conversion does
 * not hide an otherwise allowed offer.
 */

export const MIN_RATING = 4;

const BLOCKED_TEXT = /\b(gambling|casino|sportsbook|slot\s*machines?|poker\s*room|real[\s-]?money|betting|wager|deposit|purchase|buy\s+now|credit\s*cards?|creditcards?|loans?|insurance(?:\s+quote)?|paid\s*trials?|payment\s+required|requires?\s+payment)\b/i;

function firstPresent(offer, keys) {
  if (!offer || typeof offer !== 'object') return undefined;
  for (const key of keys) {
    if (offer[key] !== undefined && offer[key] !== null && offer[key] !== '') {
      return offer[key];
    }
  }
  return undefined;
}

function asNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim().replace(/%$/, ''));
  return Number.isFinite(n) ? n : null;
}

function asRate(value) {
  const n = asNumber(value);
  if (n === null || n < 0) return null;
  if (n > 1 && n <= 100) return n / 100;
  if (n > 100) return null;
  return n;
}

export function readOfferRating(offer) {
  const raw = asNumber(firstPresent(offer, [
    'rating', 'stars', 'starRating', 'star_rating', 'ratingAvg', 'offer_rating',
  ]));
  if (raw === null || raw < 0) return null;
  if (raw <= 5) return raw;
  if (raw <= 10) return raw / 2;
  if (raw <= 100) return raw / 20;
  return null;
}

export function readOfferConversion(offer) {
  return asRate(firstPresent(offer, [
    'conversion', 'conversionRate', 'conversion_rate', 'cvr', 'cr', 'completionRate',
  ]));
}

function offerText(offer) {
  const categories = Array.isArray(offer?.categories) ? offer.categories.join(' ') : '';
  return [
    offer?.title,
    offer?.name,
    offer?.description,
    offer?.requirements,
    offer?.category,
    offer?.offer_type,
    categories,
  ].map((part) => String(part || '')).join(' ');
}

export function offerRequiresBlockedAction(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.requiresPayment === true || offer.paymentRequired === true) return true;
  return BLOCKED_TEXT.test(offerText(offer));
}

export function offerPassesQualityGate(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.kind === 'wall') return false;
  if (offerRequiresBlockedAction(offer)) return false;
  const rating = readOfferRating(offer);
  if (rating !== null && rating < MIN_RATING) return false;
  return true;
}

export function qualityScore(offer) {
  const payout = Math.max(0, Number(offer?.payoutDiamonds) || 0);
  const conversion = readOfferConversion(offer);
  const likely = conversion === null ? 1 : Math.max(0, conversion);
  const rating = readOfferRating(offer);
  const stars = rating === null ? 1 : Math.max(0, rating) / 5;
  return payout * likely * stars;
}

export function filterOffersByQuality(offers) {
  const kept = [];
  for (const offer of Array.isArray(offers) ? offers : []) {
    if (offerPassesQualityGate(offer)) kept.push(offer);
  }
  kept.sort((left, right) => {
    const delta = qualityScore(right) - qualityScore(left);
    if (delta !== 0) return delta;
    return String(left.id || '').localeCompare(String(right.id || ''));
  });
  return kept;
}
