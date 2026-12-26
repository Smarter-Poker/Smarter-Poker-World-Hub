/**
 * Offerwall.GG adapter for the shared Earn Diamonds feed.
 *
 * Docs:
 *   https://offerwall.gg/developers
 *   https://offerwall.gg/developers/quickstart
 *   https://offerwall.gg/openapi.json
 *   https://offerwall.gg/developers/postbacks
 *
 * Per-offer catalogue: GET https://offerwall.gg/api/v1/offers
 *   appId = OFFERWALLGG_PUBLIC_KEY
 *   X-Api-Key = OFFERWALLGG_SECRET_KEY (never in the URL)
 *   userId so every offer carries a clickUrl
 * Click: the API clickUrl, or /wall/{publicKey}/click/{id}?userId=
 * Never the hosted wall iframe URL /wall/{publicKey}?userId=
 * Postback: existing parser in ../providers.mjs
 *
 * This file does not register itself. The aggregator thread wires adapters.
 */

import {
  clickUrlCarriesUserId,
  statedCountries,
  statedOfferMinutes,
  mapOfferCategory,
  normalizeDevices,
  normalizeMilestones,
} from './contract.mjs';
import { diamondsFromProviderCurrency, diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';

export const OFFERWALLGG_ID = 'offerwallgg';
export const OFFERWALLGG_REQUIRED_ENV = Object.freeze([
  'OFFERWALLGG_PUBLIC_KEY',
  'OFFERWALLGG_SECRET_KEY',
  'OFFERWALLGG_PLACEMENT_ID',
]);

const OFFERS_ENDPOINT = 'https://offerwall.gg/api/v1/offers';
const SURVEYS_ENDPOINT = 'https://offerwall.gg/api/v1/surveys';
const WALL_ORIGIN = 'https://offerwall.gg';
const PAGE_LIMIT = 200;
const MAX_PAGES = 10;
export const OFFER_LIMIT = PAGE_LIMIT * MAX_PAGES;
const FETCH_TIMEOUT_MS = 8000;
/** The single-offer endpoint allows 60 calls a minute. */
export const STEPS_PER_RUN = 55;

function envValue(env, name) {
  const value = env?.[name];
  return typeof value === 'string' ? value.trim() : '';
}

function envReady(env) {
  return OFFERWALLGG_REQUIRED_ENV.every((name) => envValue(env, name) !== '');
}

function httpsUrl(raw) {
  const text = String(raw || '').trim();
  if (!/^https:\/\//i.test(text)) return '';
  try {
    const url = new URL(text);
    return url.protocol === 'https:' ? url.toString() : '';
  } catch {
    return '';
  }
}

function offerIdOf(offer) {
  if (!offer || typeof offer !== 'object') return '';
  const raw = offer.id ?? offer.offerId ?? offer.offer_id;
  if (raw === undefined || raw === null || String(raw).trim() === '') return '';
  return String(raw).trim();
}

/**
 * Click URL documented by Offerwall.GG. Records the click, then redirects.
 * Never send the player to the advertiser preview URL.
 */
export function offerwallGgClickUrl({ publicKey, offerId, userId }) {
  const key = String(publicKey || '').trim();
  const id = String(offerId || '').trim();
  const uid = String(userId || '').trim();
  if (!key || !id || !uid) return '';
  return `${WALL_ORIGIN}/wall/${encodeURIComponent(key)}/click/${encodeURIComponent(id)}?userId=${encodeURIComponent(uid)}`;
}

/** Hosted wall iframe, not a per-offer click. Native feed must not use it. */
export function isOfferwallGgHostedWallUrl(raw) {
  const href = httpsUrl(raw);
  if (!href) return false;
  try {
    const url = new URL(href);
    if (url.origin !== WALL_ORIGIN) return false;
    return /^\/wall\/[^/]+\/?$/.test(url.pathname);
  } catch {
    return false;
  }
}

function attributedClickUrl({ apiClickUrl, publicKey, offerId, userId }) {
  const fromApi = httpsUrl(apiClickUrl);
  if (
    fromApi
    && clickUrlCarriesUserId(fromApi, userId)
    && !isOfferwallGgHostedWallUrl(fromApi)
  ) {
    return fromApi;
  }
  return offerwallGgClickUrl({ publicKey, offerId, userId });
}

/**
 * Reward is already in the placement currency. The live postback treats
 * currencyAmount as Diamonds at 100 per USD, so the feed uses the same rule.
 * payoutUsd wins when the catalogue includes it.
 */
export function offerwallGgPayoutDiamonds(offer, env = process.env) {
  const share = readShare(env, OFFERWALLGG_ID);
  if (offer && offer.payoutUsd !== undefined && offer.payoutUsd !== null && offer.payoutUsd !== '') {
    const fromUsd = diamondsFromUsd(offer.payoutUsd, share);
    if (fromUsd > 0) return fromUsd;
  }
  return diamondsFromProviderCurrency(offer?.reward, share);
}

function descriptionOf(offer) {
  const description = String(offer?.description || '').trim();
  const requirements = String(offer?.requirements || '').trim();
  if (description && requirements && description !== requirements) {
    return `${description} ${requirements}`;
  }
  return description || requirements;
}

export function isPublicOfferwallGgIp(rawIp) {
  const ip = String(rawIp || '').trim().replace(/^::ffff:/i, '');
  if (!ip) return false;
  if (ip === '127.0.0.1' || ip === '0.0.0.0' || ip === '8.8.8.8' || ip === '8.8.4.4' || ip === '1.1.1.1' || ip === '::1') {
    return false;
  }
  if (/^(10\.|127\.|192\.168\.|169\.254\.|0\.)/.test(ip)) return false;
  const m172 = ip.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return false;
  }
  if (/^(fc|fd|fe80):/i.test(ip)) return false;
  return true;
}

/**
 * Map one Offerwall.GG catalogue row onto the fields normalizeOffer reads.
 * Returns null when the row cannot credit or cannot carry our user subid.
 */
export function mapOfferwallGgOffer(offer, { userId, env = process.env } = {}) {
  const id = offerIdOf(offer);
  const title = String(offer?.name || offer?.title || '').trim();
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const clickUrl = attributedClickUrl({
    apiClickUrl: offer?.clickUrl || offer?.click_url,
    publicKey,
    offerId: id,
    userId,
  });
  if (!id || !title || !clickUrl || !clickUrlCarriesUserId(clickUrl, userId)) return null;

  const payoutDiamonds = offerwallGgPayoutDiamonds(offer, env);
  if (!Number.isFinite(payoutDiamonds) || payoutDiamonds <= 0) return null;

  const category = mapOfferCategory(
    offer?.categories || offer?.category || `${title} ${descriptionOf(offer)}`,
  );
  const rawEvents = Array.isArray(offer?.events)
    ? offer.events
    : Array.isArray(offer?.goals)
      ? offer.goals
      : Array.isArray(offer?.steps)
        ? offer.steps
        : [];
  const milestones = normalizeMilestones(rawEvents, env, OFFERWALLGG_ID);
  const estimatedMinutes = statedOfferMinutes(offer);

  const mapped = {
    id,
    provider: OFFERWALLGG_ID,
    title,
    description: descriptionOf(offer),
    image: httpsUrl(offer?.image),
    category,
    payoutDiamonds,
    estimatedMinutes,
    devices: normalizeDevices(offer?.devices),
    geo: statedCountries(offer),
    repeatable: Boolean(offer?.multipleConversions),
    clickUrl,
    kind: 'offer',
  };
  if (offer?.externalId) mapped.externalOfferId = String(offer.externalId).trim();
  if (String(offer?.type || '').toLowerCase() === 'multistep') mapped.multiStep = true;
  if (milestones.length > 0) mapped.milestones = milestones;
  if (rawEvents.length > 0) mapped.events = rawEvents;
  if (offer?.requirements) mapped.requirements = String(offer.requirements).trim();
  if (offer?.rating !== undefined && offer?.rating !== null) mapped.rating = offer.rating;
  if (offer?.conversion !== undefined && offer?.conversion !== null) mapped.conversion = offer.conversion;
  if (offer?.payoutUsd !== undefined && offer?.payoutUsd !== null) mapped.payoutUsd = offer.payoutUsd;
  return mapped;
}

export function mapOfferwallGgSurvey(survey, { userId, env = process.env } = {}) {
  if (!survey || typeof survey !== 'object') return null;
  const rawId = offerIdOf(survey) || String(survey.surveyId ?? survey.survey_id ?? '').trim();
  if (!rawId) return null;
  const id = rawId.startsWith('survey-') ? rawId : `survey-${rawId}`;
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const clickUrl = attributedClickUrl({
    apiClickUrl: survey.clickUrl || survey.click_url || survey.url || survey.link,
    publicKey,
    offerId: rawId,
    userId,
  });
  if (!clickUrl || !clickUrlCarriesUserId(clickUrl, userId)) return null;

  const payoutDiamonds = offerwallGgPayoutDiamonds(survey, env);
  if (!Number.isFinite(payoutDiamonds) || payoutDiamonds <= 0) return null;

  const estimatedMinutes = statedOfferMinutes(survey);
  const baseTitle = String(survey.name || survey.title || survey.providerName || 'Opinion Survey').trim();
  const title = /^survey$/i.test(baseTitle)
    ? `Opinion Survey${estimatedMinutes ? ` (${estimatedMinutes} Min)` : ''}`
    : baseTitle;

  const mapped = {
    id,
    provider: OFFERWALLGG_ID,
    title,
    description: descriptionOf(survey)
      || `Complete this ${estimatedMinutes ? `${estimatedMinutes}-minute ` : ''}survey to earn Diamonds.`,
    image: httpsUrl(survey.image || survey.icon),
    category: 'surveys',
    payoutDiamonds,
    estimatedMinutes,
    devices: normalizeDevices(survey.devices),
    repeatable: false,
    clickUrl,
    kind: 'offer',
  };
  if (survey.rating !== undefined && survey.rating !== null) mapped.rating = survey.rating;
  if (survey.conversion !== undefined && survey.conversion !== null) mapped.conversion = survey.conversion;
  if (survey.payoutUsd !== undefined && survey.payoutUsd !== null) mapped.payoutUsd = survey.payoutUsd;
  return mapped;
}

export function offerwallGgOffersRequestUrl({ env, userId, ip, userAgent, country, page = 1, limit = PAGE_LIMIT }) {
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const uid = String(userId || '').trim();
  if (!publicKey || !uid) return '';
  const url = new URL(OFFERS_ENDPOINT);
  url.searchParams.set('appId', publicKey);
  url.searchParams.set('userId', uid);
  url.searchParams.set('limit', String(limit));
  if (Number(page) > 1) url.searchParams.set('page', String(Math.floor(Number(page))));
  if (ip) url.searchParams.set('ip', String(ip).trim());
  if (userAgent) url.searchParams.set('userAgent', String(userAgent).trim());
  const iso = String(country || '').trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(iso)) url.searchParams.set('country', iso);
  return url.toString();
}

export function offerwallGgSurveysRequestUrl({ env, userId, ip, userAgent, country }) {
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const uid = String(userId || '').trim();
  const cleanIp = String(ip || '').trim();
  if (!publicKey || !uid || !isPublicOfferwallGgIp(cleanIp)) return '';
  const rawCountry = String(country || '').trim().toUpperCase();
  const iso = /^[A-Z]{2}$/.test(rawCountry) ? rawCountry : 'US';
  const url = new URL(SURVEYS_ENDPOINT);
  url.searchParams.set('appId', publicKey);
  url.searchParams.set('userId', uid);
  url.searchParams.set('ip', cleanIp);
  url.searchParams.set('country', iso);
  if (userAgent) url.searchParams.set('userAgent', String(userAgent).trim());
  return url.toString();
}

async function fetchJsonWithKey(fetchImpl, requestUrl, secretKey) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetchImpl(requestUrl, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'X-Api-Key': secretKey,
      },
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function readOffersPage(response) {
  const payload = await response.json();
  if (!payload || payload.success === false) return { rows: [], pages: 1, refused: true };
  const rows = Array.isArray(payload?.data?.offers)
    ? payload.data.offers
    : Array.isArray(payload?.offers)
      ? payload.offers
      : [];
  const totalPages = Math.max(
    1,
    Math.min(MAX_PAGES, Number(payload?.data?.pagination?.pages ?? payload?.pagination?.pages ?? 1) || 1),
  );
  return { rows, pages: totalPages };
}

async function readSurveysPayload(response) {
  const payload = await response.json().catch(() => null);
  if (!payload || payload.success === false) return [];
  if (Array.isArray(payload?.data?.surveys)) return payload.data.surveys;
  if (Array.isArray(payload?.surveys)) return payload.surveys;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

async function fetchSurveysSafe({ fetchImpl, env, userId, ip, userAgent, country, secretKey }) {
  const surveysUrl = offerwallGgSurveysRequestUrl({ env, userId, ip, userAgent, country });
  if (!surveysUrl) return [];
  try {
    const response = await fetchJsonWithKey(fetchImpl, surveysUrl, secretKey);
    if (!response?.ok) return [];
    const rows = await readSurveysPayload(response);
    const surveys = [];
    for (const row of rows) {
      const mapped = mapOfferwallGgSurvey(row, { userId, env });
      if (mapped) surveys.push(mapped);
    }
    return surveys;
  } catch {
    return [];
  }
}

/** What the partner said when it refused us, short and without our keys. */
async function refusalReason(response, env) {
  let text = '';
  try {
    text = await response.text();
  } catch {
    return '';
  }
  try {
    const body = JSON.parse(text);
    const error = body?.error && typeof body.error === 'object' ? body.error : body;
    const said = [error?.code, error?.message, typeof body?.error === 'string' ? body.error : '']
      .filter((part) => typeof part === 'string' && part.trim());
    if (said.length) text = said.join(' ');
  } catch {
    // Not JSON (an edge or firewall page); its text is the reason.
    text = text.replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ');
  }
  for (const name of OFFERWALLGG_REQUIRED_ENV) {
    const value = envValue(env, name);
    if (value) text = text.split(value).join('[key]');
  }
  return text.replace(/\s+/g, ' ').trim().slice(0, 200);
}

async function fetchOffers(ctx = {}) {
  const env = ctx.env || process.env;
  const userId = String(ctx.userId || '').trim();
  if (!envReady(env) || !userId) return [];

  const firstPageUrl = offerwallGgOffersRequestUrl({
    env,
    userId,
    ip: ctx.ip,
    userAgent: ctx.userAgent,
    country: ctx.country,
    page: 1,
    limit: PAGE_LIMIT,
  });
  if (!firstPageUrl) return [];

  const fetchImpl = typeof ctx.fetchImpl === 'function' ? ctx.fetchImpl : fetch;
  const secretKey = envValue(env, 'OFFERWALLGG_SECRET_KEY');

  const [firstOffersResponse, surveyOffers] = await Promise.all([
    fetchJsonWithKey(fetchImpl, firstPageUrl, secretKey),
    fetchSurveysSafe({
      fetchImpl,
      env,
      userId,
      ip: ctx.ip,
      userAgent: ctx.userAgent,
      country: ctx.country,
      secretKey,
    }),
  ]);

  if (!firstOffersResponse.ok) {
    const reason = await refusalReason(firstOffersResponse, env);
    throw new Error(`offerwallgg_http_${firstOffersResponse.status}${reason ? `: ${reason}` : ''}`);
  }

  const firstPage = await readOffersPage(firstOffersResponse);
  if (firstPage.refused) ctx.onIncomplete?.('offerwallgg_refused');
  const allRows = [...firstPage.rows];

  if (firstPage.pages > 1) {
    const pageNumbers = [];
    for (let page = 2; page <= firstPage.pages; page += 1) pageNumbers.push(page);
    const restPages = await Promise.all(
      pageNumbers.map(async (page) => {
        const pageUrl = offerwallGgOffersRequestUrl({
          env,
          userId,
          ip: ctx.ip,
          userAgent: ctx.userAgent,
          country: ctx.country,
          page,
          limit: PAGE_LIMIT,
        });
        if (!pageUrl) return [];
        try {
          const resp = await fetchJsonWithKey(fetchImpl, pageUrl, secretKey);
          if (!resp?.ok) throw new Error(`http_${resp?.status}`);
          const parsed = await readOffersPage(resp);
          if (parsed.refused) throw new Error('refused');
          return parsed.rows;
        } catch {
          ctx.onIncomplete?.(`offerwallgg_page_${page}_missing`);
          return [];
        }
      }),
    );
    for (const rows of restPages) allRows.push(...rows);
  }

  const seenIds = new Set();
  const offers = [];
  for (const row of allRows) {
    const mapped = mapOfferwallGgOffer(row, { userId, env });
    if (!mapped || seenIds.has(mapped.id)) continue;
    seenIds.add(mapped.id);
    offers.push(mapped);
    if (offers.length >= OFFER_LIMIT) break;
  }
  for (const survey of surveyOffers) {
    if (seenIds.has(survey.id)) continue;
    seenIds.add(survey.id);
    offers.push(survey);
  }
  return offers;
}

/**
 * The steps of multi-step offers. The offer list says an offer has steps but
 * leaves them out; only GET /offers/{offer} carries `goals`. That endpoint
 * allows 60 calls a minute, so the caller passes the offers it needs most.
 * An offer whose call failed is absent from the result.
 */
export async function fetchOfferwallGgSteps(offerIds, {
  env = process.env,
  fetchImpl = fetch,
  concurrency = 6,
  budgetMs = 20_000,
} = {}) {
  const steps = new Map();
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const secretKey = envValue(env, 'OFFERWALLGG_SECRET_KEY');
  const queue = [...new Set((offerIds || []).map((id) => String(id || '').trim()).filter(Boolean))].slice(0, STEPS_PER_RUN);
  if (!publicKey || !secretKey || !queue.length) return steps;
  const deadline = Date.now() + budgetMs;
  let refused = false;
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, async () => {
    while (queue.length && !refused && Date.now() < deadline) {
      const id = queue.shift();
      const url = new URL(`${OFFERS_ENDPOINT}/${encodeURIComponent(id)}`);
      url.searchParams.set('appId', publicKey);
      try {
        const response = await fetchJsonWithKey(fetchImpl, url.toString(), secretKey);
        if (response?.status === 429) refused = true;
        if (!response?.ok) continue;
        const payload = await response.json();
        const goals = payload?.data?.offer?.goals ?? payload?.offer?.goals;
        if (Array.isArray(goals)) steps.set(id, normalizeMilestones(goals, env, OFFERWALLGG_ID));
      } catch {
        // This offer keeps the steps it already has.
      }
    }
  }));
  return steps;
}

/** GET /offers/{offer} answers 404 for an offer that is blocked, inactive or gone. */
async function stillListed({ offerId, env = process.env, fetchImpl = fetch, signal } = {}) {
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const secretKey = envValue(env, 'OFFERWALLGG_SECRET_KEY');
  // Surveys are listed per player and have no single-offer address.
  if (!publicKey || !secretKey || !/^\d+$/.test(String(offerId || ''))) return null;
  const url = new URL(`${OFFERS_ENDPOINT}/${offerId}`);
  url.searchParams.set('appId', publicKey);
  const response = await fetchImpl(url.toString(), { headers: { Accept: 'application/json', 'X-Api-Key': secretKey }, signal });
  if (response.ok) return true;
  if (response.status !== 404) return null;
  const body = await response.json().catch(() => null);
  // The same status says our own key is unknown, and that says nothing about the offer.
  return body?.success === false && !/app ?id|placement/i.test(String(body.error || '')) ? false : null;
}

function buildClickUrl(ctx = {}) {
  const env = ctx.env || process.env;
  const userId = String(ctx.userId || '').trim();
  const publicKey = envValue(env, 'OFFERWALLGG_PUBLIC_KEY');
  const offer = ctx.offer && typeof ctx.offer === 'object' ? ctx.offer : null;
  const offerId = offerIdOf(offer) || String(offer?.id || '').replace(/^offerwallgg:/, '');
  if (!offerId) return '';
  return attributedClickUrl({
    apiClickUrl: offer?.clickUrl,
    publicKey,
    offerId,
    userId,
  });
}

function verifyPostback(ctx = {}) {
  const provider = getProvider(OFFERWALLGG_ID);
  if (!provider || typeof provider.parse !== 'function') {
    return { verified: false };
  }
  const parsed = provider.parse({
    query: ctx.query,
    body: ctx.body,
    env: ctx.env || process.env,
    requestUrl: ctx.requestUrl,
  });
  return {
    verified: Boolean(parsed?.verified),
    status: parsed?.kind,
    userId: parsed?.userId,
    transactionId: parsed?.transactionId,
    diamonds: parsed?.diamonds,
  };
}

/**
 * Offerwall.GG publishes GET /api/v1/offers, so this partner is not a
 * survey-router wall tile. The contract asks adapters with a per-offer API
 * to return null here.
 */
async function getFallbackTile() {
  return null;
}

const offerwallGgAdapter = {
  id: OFFERWALLGG_ID,
  name: 'Offerwall.GG',
  requiredEnv: [...OFFERWALLGG_REQUIRED_ENV],
  fetchOffers,
  buildClickUrl,
  verifyPostback,
  getFallbackTile,
  stillListed,
};

export default offerwallGgAdapter;
