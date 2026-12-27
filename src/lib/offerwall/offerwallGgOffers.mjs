/**
 * Offerwall.GG native offer list.
 * Docs: GET https://offerwall.gg/api/v1/offers
 * Auth: appId query (public key) and X-Api-Key header (secret). Never put the secret in a URL.
 */

import { clientIp } from './crypto.mjs';
import { diamondsFromProviderCurrency, readShare } from './money.mjs';

function deviceFromUserAgent(userAgent) {
  const ua = String(userAgent || '').toLowerCase();
  if (/iphone|ipod/.test(ua)) return 'iphone';
  if (/ipad/.test(ua)) return 'ipad';
  if (/android/.test(ua)) return 'android';
  if (/mac os|macintosh/.test(ua)) return 'macos';
  if (/windows/.test(ua)) return 'windows';
  return 'other';
}

export function offerwallGgOffersUrl({ env, userId, ip, userAgent, page = 1, limit = 200 }) {
  const appId = String(env?.OFFERWALLGG_PUBLIC_KEY || '').trim();
  if (!appId) return '';
  const url = new URL('https://offerwall.gg/api/v1/offers');
  url.searchParams.set('appId', appId);
  if (userId) url.searchParams.set('userId', userId);
  url.searchParams.set('country', 'US');
  url.searchParams.set('device', deviceFromUserAgent(userAgent));
  if (ip) url.searchParams.set('ip', ip);
  if (userAgent) url.searchParams.set('userAgent', userAgent);
  url.searchParams.set('page', String(page));
  url.searchParams.set('limit', String(limit));
  return url.toString();
}

export function normalizeOfferwallGgOffer(offer, share = 1) {
  if (!offer || typeof offer !== 'object') return null;
  const link = String(offer.clickUrl || offer.click_url || '').trim();
  if (!link) return null;
  const reward = Number(offer.reward);
  if (!Number.isFinite(reward) || reward <= 0) return null;
  const diamonds = diamondsFromProviderCurrency(reward, share);
  if (diamonds <= 0) return null;
  // Inventory: 3 live rows pay 0. The next lowest paid row is 100 Diamonds.
  // A dashboard minimum of $1.00 is suggested for the owner; this list still
  // drops unpaid rows and leaves the dashboard unchanged.
  const categories = Array.isArray(offer.categories) ? offer.categories : [];
  return {
    id: String(offer.id || offer.externalId || link),
    name: String(offer.name || 'Offer'),
    description: String(offer.description || offer.requirements || ''),
    payoutUsd: diamonds / 100,
    diamonds,
    picture: String(offer.image || ''),
    link,
    rating: offer.rating ?? null,
    conversion: offer.conversion ?? offer.conversionRate ?? null,
    category: categories.join(' '),
    categories,
    paymentModel: offer.paymentModel || '',
    requirements: String(offer.requirements || ''),
    loi: offer.lengthMinutes ?? offer.estimatedMinutes ?? null,
    type: offer.type || '',
    provider: 'offerwallgg',
  };
}

export function normalizeOfferwallGgOffers(payload, share = 1) {
  const rows = Array.isArray(payload?.data?.offers)
    ? payload.data.offers
    : Array.isArray(payload?.offers)
      ? payload.offers
      : [];
  const offers = [];
  for (const row of rows) {
    const offer = normalizeOfferwallGgOffer(row, share);
    if (offer) offers.push(offer);
  }
  return offers;
}

export async function loadOfferwallGgOffers({
  req,
  userId,
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const secret = String(env?.OFFERWALLGG_SECRET_KEY || '').trim();
  if (!secret) return { ok: false, offers: [] };
  const share = readShare(env, 'offerwallgg');
  const ip = clientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '');
  const offers = [];
  let page = 1;
  let pages = 1;
  try {
    while (page <= pages && page <= 10) {
      const requestUrl = offerwallGgOffersUrl({ env, userId, ip, userAgent, page, limit: 200 });
      if (!requestUrl) return { ok: false, offers: [] };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      let response;
      try {
        response = await fetchImpl(requestUrl, {
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'X-Api-Key': secret,
          },
          signal: controller.signal,
        });
      } finally {
        clearTimeout(timer);
      }
      if (!response.ok) return { ok: false, offers: [] };
      const payload = await response.json();
      offers.push(...normalizeOfferwallGgOffers(payload, share));
      pages = Number(payload?.data?.pagination?.pages || payload?.pagination?.pages || 1) || 1;
      page += 1;
    }
    return { ok: true, offers };
  } catch (error) {
    console.warn('[offerwall] offerwallgg offers failed', error?.message || error);
    return { ok: false, offers: [] };
  }
}
