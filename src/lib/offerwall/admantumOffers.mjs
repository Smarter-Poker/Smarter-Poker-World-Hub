/**
 * AdMantum native offer list.
 * Docs: GET https://admantum.com/api/v3/offers/?appid=&uid=&ip=&device=
 * The secret key stays on the server and is not sent to this offers API.
 */

import { clientIp } from './crypto.mjs';
import { diamondsFromUsd, readShare } from './money.mjs';
import { filterOffersByQuality } from './qualityGate.mjs';

const ICON_BYTES = 48 * 1024;

function deviceFromUserAgent(userAgent) {
  const ua = String(userAgent || '').toLowerCase();
  if (/iphone|ipod/.test(ua)) return 'iphone';
  if (/ipad/.test(ua)) return 'ipad';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

export function admantumOffersUrl({ env, userId, ip, userAgent }) {
  const appId = String(env?.ADMANTUM_APP_ID || '').trim();
  const uid = String(userId || '').trim();
  if (!appId || !uid) return '';
  const url = new URL('https://admantum.com/api/v3/offers/');
  url.searchParams.set('appid', appId);
  url.searchParams.set('uid', uid);
  if (ip) url.searchParams.set('ip', ip);
  url.searchParams.set('device', deviceFromUserAgent(userAgent));
  return url.toString();
}

export function normalizeAdmantumOffer(offer, share = 1) {
  if (!offer || typeof offer !== 'object') return null;
  const link = String(offer.offer_link || offer.link || '').trim();
  if (!link) return null;
  const payout = Number(offer.offer_payout ?? offer.payout);
  if (!Number.isFinite(payout) || payout <= 0) return null;
  const diamonds = diamondsFromUsd(payout, share);
  if (diamonds <= 0) return null;
  const categories = Array.isArray(offer.offer_categories) ? offer.offer_categories : [];
  return {
    id: String(offer.offer_id || offer.id || link),
    name: String(offer.offer_title || offer.name || 'Offer'),
    description: String(offer.offer_description || offer.description || ''),
    payoutUsd: payout,
    diamonds,
    picture: String(offer.offer_image || offer.picture || ''),
    link,
    rating: offer.rating ?? offer.offer_rating ?? null,
    conversion: offer.conversion ?? offer.conversion_rate ?? null,
    epc: offer.offer_epc ?? offer.epc ?? null,
    category: categories.join(' ') || String(offer.offer_type || ''),
    offer_type: offer.offer_type || '',
    offer_categories: categories,
    offer_events: Array.isArray(offer.offer_events) ? offer.offer_events : [],
    events: Array.isArray(offer.offer_events) ? offer.offer_events : [],
    loi: offer.loi ?? null,
    steps: Array.isArray(offer.offer_events) ? offer.offer_events.length : null,
    provider: 'admantum',
  };
}

export function normalizeAdmantumOffers(payload, share = 1) {
  const rows = Array.isArray(payload?.offers) ? payload.offers : [];
  const offers = [];
  for (const row of rows) {
    const offer = normalizeAdmantumOffer(row, share);
    if (offer) offers.push(offer);
  }
  return offers;
}

async function iconDataUrl(picture) {
  const raw = String(picture || '').trim();
  if (!/^https:\/\//i.test(raw)) return '';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(raw, { signal: controller.signal, redirect: 'follow' });
    if (!response.ok) return '';
    const type = String(response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!type.startsWith('image/')) return '';
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > ICON_BYTES) return '';
    return `data:${type};base64,${buffer.toString('base64')}`;
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export async function loadAdmantumOffers({
  req,
  userId,
  env = process.env,
  fetchImpl = fetch,
  quality = {},
  applyQuality = true,
} = {}) {
  const requestUrl = admantumOffersUrl({
    env,
    userId,
    ip: clientIp(req),
    userAgent: String(req?.headers?.['user-agent'] || ''),
  });
  if (!requestUrl) return { ok: false, offers: [] };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetchImpl(requestUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const payload = await response.json();
    const share = readShare(env, 'admantum');
    const normalized = normalizeAdmantumOffers(payload, share);
    const offers = applyQuality
      ? filterOffersByQuality(normalized, { provider: 'admantum', ...quality })
      : normalized;
    const withIcons = await Promise.all(offers.map(async (offer) => ({
      ...offer,
      picture: await iconDataUrl(offer.picture),
    })));
    return { ok: true, offers: withIcons };
  } catch (error) {
    console.warn('[offerwall] admantum offers failed', error?.message || error);
    return { ok: false, offers: [] };
  } finally {
    clearTimeout(timer);
  }
}
