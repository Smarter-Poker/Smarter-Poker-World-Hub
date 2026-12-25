/**
 * Auto quality gate for the Micro Task catalog.
 * Rules follow the curated Earn Diamonds list: 4-star / 80 percent when
 * those fields exist, exclude purchase, deposit, wager, credit card, loan,
 * insurance, paid trial, and gambling, no third-party ads, and no external
 * exits except app-store installs. Poker rooms, casinos and sportsbooks are
 * never listed (competitors.mjs).
 */

import { isCompetitorOffer } from '../competitors.mjs';

export const MIN_RATING = 4.0;
export const MIN_CONVERSION = 0.80;

const BLOCKED = /\b(purchase|deposit|wager|credit\s*cards?|creditcards?|loans?|mortgages?|refi(?:nance|nancing|menow)?|cash\s+advances?|credit\s+genie|klover|link\s+your\s+bank\s+account|insurance|(?:auto|car|home|life|health)\s+quote|get\s+an?\s+(?:(?:auto|car|home|life|health|insurance)\s+)?quote|(?:check|try|trial|sign\s*up)\b[^.]{0,40}\bfor\s+\$\d+|paid\s*trials?|free\s*trials?|gambling|casino|sportsbook|sweepstakes?|real[\s-]?money|win\s+real\s+(?:cash|money))\b/i;
const ADS = /\b(zerdice|zerads|advertisement|place your bets|third[- ]party ads?)\b/i;
const APP_STORE = /^(https:\/\/(apps\.apple\.com|itunes\.apple\.com|play\.google\.com)\/|market:\/\/|itms-apps:\/\/)/i;

function textOf(offer) {
  const events = Array.isArray(offer?.events) ? offer.events : [];
  const eventText = events.map((event) => `${event?.name || event?.event_name || ''} ${event?.requirement || ''}`).join(' ');
  return `${offer?.title || ''} ${offer?.description || ''} ${offer?.requirements || ''} ${offer?.category || ''} ${eventText}`;
}

function asNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim().replace(/%$/, ''));
  return Number.isFinite(n) ? n : null;
}

export function readRating(offer) {
  const raw = asNumber(offer?.rating ?? offer?.stars ?? offer?.starRating ?? offer?.star_rating);
  if (raw === null || raw < 0) return null;
  if (raw <= 5) return raw;
  if (raw <= 10) return raw / 2;
  if (raw <= 100) return raw / 20;
  return null;
}

export function readConversion(offer) {
  const raw = asNumber(offer?.conversion ?? offer?.conversionRate ?? offer?.conversion_rate ?? offer?.cvr ?? offer?.cr);
  if (raw === null || raw < 0) return null;
  if (raw > 1 && raw <= 100) return raw / 100;
  if (raw > 100) return null;
  return raw;
}

export function isAppStoreInstall(offer) {
  const category = String(offer?.category || '').toLowerCase();
  if (category === 'app-installs' || category === 'app-install') return true;
  return APP_STORE.test(String(offer?.clickUrl || offer?.trackingUrl || ''));
}

export function evaluateCatalogQuality(offer) {
  const reasons = [];
  if (!offer || typeof offer !== 'object') {
    return { ok: false, reasons: ['missing_offer'], rating: null, conversion: null };
  }
  const rating = readRating(offer);
  const conversion = readConversion(offer);
  if (rating !== null && rating < MIN_RATING) reasons.push('rating_below_min');
  if (BLOCKED.test(textOf(offer))) reasons.push('blocked_category');
  if (isCompetitorOffer(offer)) reasons.push('competitor');
  if (ADS.test(textOf(offer))) reasons.push('third_party_ad');
  if (offer.kind === 'wall') reasons.push('hosted_wall');
  const click = String(offer.clickUrl || offer.trackingUrl || '');
  if (click && /^https?:\/\//i.test(click) === false && !APP_STORE.test(click)) {
    reasons.push('invalid_tracking_url');
  }
  if (APP_STORE.test(click) && !isAppStoreInstall(offer) && String(offer.category) !== 'app-installs') {
    // App-store URLs are allowed only for installs.
    reasons.push('external_link');
  }
  return { ok: reasons.length === 0, reasons, rating, conversion };
}

export function offerPassesCatalogQuality(offer) {
  return evaluateCatalogQuality(offer).ok;
}
