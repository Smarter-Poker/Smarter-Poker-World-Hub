/**
 * OGAds Offer API helpers. The API key stays on the server.
 * Docs: GET {OGADS_API_ENDPOINT} with Authorization: Bearer <key>.
 * Required query: ip, user_agent. ctype is left unset so every offer type returns.
 */

import { clientIp, ipAllowed, ogadsAffSub4, safeEqual } from './crypto.mjs';
import { diamondsFromUsd, readShare } from './money.mjs';
import { filterOffersByQuality } from './qualityGate.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function stableOfferwallUserId(userId) {
  const id = String(userId || '').trim().toLowerCase();
  return UUID_RE.test(id) ? id : '';
}

const ICON_BYTES = 48 * 1024;

/** OGAds ctype: 1 CPI, 2 CPA, 4 PIN, 8 video. */
export function ogadsCategory(offer) {
  const raw = String(offer?.category || offer?.ctype || '').trim();
  if (raw === '1' || /^cpi$/i.test(raw)) return 'app-installs';
  if (raw === '2' || /^cpa$/i.test(raw)) return 'signups';
  if (raw === '4' || /^pin$/i.test(raw)) return 'signups';
  if (raw === '8' || /^vid(eo)?s?$/i.test(raw)) return 'videos';
  return raw;
}

export function ogadsEndpoint(env) {
  const raw = String(env?.OGADS_API_ENDPOINT || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return '';
    return url.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

export function ogadsOfferRequestUrl({ env, userId, ip, userAgent, lang }) {
  const endpoint = ogadsEndpoint(env);
  const stableId = stableOfferwallUserId(userId);
  const affSub4 = ogadsAffSub4(stableId, env?.OGADS_API_KEY);
  if (!endpoint || !affSub4 || !ip || !userAgent) return '';
  const url = new URL(endpoint);
  url.searchParams.set('ip', ip);
  url.searchParams.set('user_agent', userAgent);
  url.searchParams.set('site', 'smarter.poker');
  if (lang) url.searchParams.set('lang', lang);
  url.searchParams.set('aff_sub4', affSub4);
  return url.toString();
}

/** OGAds sends payout as a decimal string. Also accept a dollar sign or a nested amount. */
export function ogadsPayoutUsd(offer) {
  if (!offer || typeof offer !== 'object') return null;
  const raw = offer.payout;
  const nested = raw && typeof raw === 'object'
    ? (raw.amount ?? raw.usd ?? raw.value ?? raw.payout)
    : raw;
  const text = String(nested ?? '').trim().replace(/[$,\s]/g, '');
  if (!text) return null;
  const amount = Number(text);
  return Number.isFinite(amount) ? amount : null;
}

export function normalizeOgadsOffer(offer, share = 1) {
  if (!offer || typeof offer !== 'object') return null;
  const link = String(offer.link || offer.url || '').trim();
  if (!link) return null;
  const payout = ogadsPayoutUsd(offer);
  // A zero publisher payout cannot credit Diamonds. Hide it instead of showing 0.
  if (payout === null || payout <= 0) return null;
  const diamonds = diamondsFromUsd(payout, share);
  if (diamonds <= 0) return null;
  return {
    id: String(offer.offerid || offer.offer_id || offer.id || link),
    name: String(offer.name_short || offer.name || 'Offer'),
    description: String(offer.adcopy || offer.description || ''),
    payoutUsd: payout,
    diamonds,
    picture: String(offer.picture || offer.icon || ''),
    link,
    rating: offer.rating ?? offer.stars ?? offer.star_rating ?? null,
    conversion: offer.conversion ?? offer.conversion_rate ?? offer.cvr ?? offer.cr ?? null,
    epc: offer.epc ?? null,
    category: ogadsCategory(offer),
    ctype: offer.ctype ?? offer.category ?? '',
    loi: offer.loi ?? offer.estimated_minutes ?? null,
    steps: offer.steps ?? null,
    reversalRate: offer.reversal_rate ?? offer.reversalRate ?? null,
    provider: 'ogads',
  };
}

export function normalizeOgadsOffers(payload, share = 1, { limit = Infinity } = {}) {
  const rows = Array.isArray(payload?.offers) ? payload.offers : Array.isArray(payload) ? payload : [];
  const offers = [];
  for (const row of rows) {
    const offer = normalizeOgadsOffer(row, share);
    if (offer) offers.push(offer);
    if (Number.isFinite(limit) && offers.length >= limit) break;
  }
  return offers;
}

export function filterOgadsOffersByQuality(offers, quality = {}) {
  return filterOffersByQuality(offers, { provider: 'ogads', ...quality });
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

export async function loadOgadsOffers({
  req,
  userId,
  env = process.env,
  fetchImpl = fetch,
  quality = {},
  applyQuality = true,
} = {}) {
  const ip = clientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '').trim();
  const lang = String(req?.headers?.['accept-language'] || '').split(',')[0].trim();
  const requestUrl = ogadsOfferRequestUrl({ env, userId, ip, userAgent, lang });
  if (!requestUrl) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetchImpl(requestUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${env.OGADS_API_KEY}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    if (!response.ok) return [];
    const payload = await response.json();
    const share = readShare(env, 'ogads');
    // Scan the paid list first, then keep only rows that clear the quality gate.
    const normalized = normalizeOgadsOffers(payload, share, { limit: Infinity });
    const offers = applyQuality ? filterOgadsOffersByQuality(normalized, quality) : normalized;
    // Icons are optional. Fetch them together so one slow image cannot hold
    // the whole Earn Diamonds list past the walls request.
    return Promise.all(offers.map(async (offer) => ({
      ...offer,
      picture: await iconDataUrl(offer.picture),
    })));
  } catch (error) {
    console.warn('[offerwall] ogads offers failed', error?.message || error);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export function ogadsTransactionId({ offerId, userId, ran, ts }) {
  const stamp = String(ran || '').trim() || String(ts || '').trim();
  if (!offerId || !userId || !stamp) return '';
  return `${offerId}:${userId}:${stamp}`;
}

/**
 * Hosts OGAds sends conversion postbacks from. OGAds does not sign a postback,
 * so where it came from is part of what proves it. OGADS_POSTBACK_IPS replaces
 * the list. A shared value in OGADS_POSTBACK_SECRET, sent back as `secret`,
 * proves the sender on its own.
 */
export const OGADS_POSTBACK_IPS = Object.freeze([
  '50.18.215.132', '50.18.215.133', '50.18.215.134', '50.18.215.135',
  '107.21.28.235', '107.21.36.214', '107.23.2.46', '107.23.2.50',
  '54.64.15.176', '54.64.21.195',
  '54.94.179.76', '54.207.34.180', '54.207.36.218',
  '54.246.166.8', '54.246.166.9', '54.246.166.12', '54.246.166.17',
  '209.170.120.242', '209.170.120.243', '209.170.120.244',
]);

export function ogadsSenderProven({ ip, secret, env } = {}) {
  const shared = String(env?.OGADS_POSTBACK_SECRET || '').trim();
  if (shared && secret && safeEqual(String(secret), shared)) return true;
  const configured = String(env?.OGADS_POSTBACK_IPS || '').split(',').map((item) => item.trim()).filter(Boolean);
  const source = String(ip || '').trim();
  return Boolean(source) && ipAllowed(source, configured.length ? configured : OGADS_POSTBACK_IPS);
}
