/**
 * Prime Surveys, one player at a time.
 *
 * Surveys API (needs PRIME_SURVEYS_API_TOKEN):
 *   https://docs.primeearn.com/surveys/api
 *   GET https://partners.primeearn.com/{API_TOKEN}/api/surveys
 *     ?output=API&app={APP_KEY}&external_user_id=&ip=&user_agent=
 *
 * Survey wall (APP_KEY only, no API token):
 *   https://docs.primeearn.com/surveys/iframe
 *   https://monetize.primeearn.com/?app={APP_KEY}&uuid={USER_ID}
 *
 * Postback stays on /api/offerwall/primesurveys.
 * PRIMESURVEYS_ENABLED must be on.
 */

import { diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';
import { clickUrlCarriesUserId, envReady, flagOn } from './contract.mjs';

const REQUIRED_ENV = Object.freeze(['PRIME_SURVEYS_APP_KEY']);
const REQUEST_MS = 4000;
const SURVEY_LIMIT = 50;
export const OFFER_LIMIT = 1000;
export const PRIME_WALL_TILE_DIAMONDS = 1;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function primeSurveyWallUrl({ userId, env } = {}) {
  return getProvider('primesurveys').buildWallUrl({ userId, env });
}

function surveyLink(raw, userId) {
  try {
    const url = new URL(String(raw || ''));
    const host = url.hostname.toLowerCase();
    const ours = host === 'primeearn.com' || host.endsWith('.primeearn.com')
      || host === 'primesurveys.com' || host.endsWith('.primesurveys.com')
      || host === 'prmin.net' || host.endsWith('.prmin.net');
    if (url.protocol !== 'https:' || !ours) return '';
    if (!clickUrlCarriesUserId(url.toString(), userId)) {
      url.searchParams.set('external_user_id', userId);
    }
    const clickUrl = url.toString();
    return clickUrlCarriesUserId(clickUrl, userId) ? clickUrl : '';
  } catch {
    return '';
  }
}

function asNumber(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(String(value).trim().replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

export function mapPrimeSurvey(row, env = {}, userId = '') {
  const id = String(row?.id ?? row?.survey_id ?? row?.surveyId ?? '').trim();
  const payoutUsd = asNumber(row?.publisher_payout ?? row?.payout ?? row?.cpi);
  const clickUrl = surveyLink(row?.survey_url || row?.url || row?.href || row?.link, userId);
  const payoutDiamonds = diamondsFromUsd(payoutUsd, readShare(env, 'primesurveys'));
  if (!id || !clickUrl || !(payoutDiamonds > 0)) return null;
  const minutes = asNumber(row?.loi ?? row?.LOI ?? row?.estimatedMinutes);
  const rating = asNumber(row?.rating ?? row?.score);
  const conversion = asNumber(row?.conversion_rate ?? row?.conversion);
  return {
    id,
    provider: 'primesurveys',
    title: String(row?.name || row?.title || `Survey ${id}`).trim(),
    description: 'Share your opinion in a short survey.',
    category: 'surveys',
    payoutUsd,
    payoutDiamonds,
    estimatedMinutes: minutes > 0 ? minutes : null,
    clickUrl,
    kind: 'offer',
    ...(rating !== null && rating > 0 ? { rating: rating > 5 ? rating / 20 : rating } : {}),
    ...(conversion !== null && conversion > 0 ? { conversion: conversion > 1 ? conversion / 100 : conversion } : {}),
  };
}

function wallTile(ctx = {}) {
  const env = ctx.env || {};
  const userId = String(ctx.userId || '').trim().toLowerCase();
  if (!flagOn(env.PRIMESURVEYS_ENABLED) || !envReady(env, REQUIRED_ENV)) return null;
  const clickUrl = primeSurveyWallUrl({ userId, env });
  if (!clickUrl || !clickUrlCarriesUserId(clickUrl, userId)) return null;
  return {
    id: 'wall',
    provider: 'primesurveys',
    title: 'Prime Surveys',
    description: 'Open the Prime survey wall and complete a survey to earn Diamonds.',
    image: '',
    category: 'surveys',
    payoutDiamonds: PRIME_WALL_TILE_DIAMONDS,
    estimatedMinutes: null,
    devices: [],
    repeatable: true,
    clickUrl,
    kind: 'wall',
  };
}

const adapter = {
  id: 'primesurveys',
  name: 'Prime Surveys',
  requiredEnv: [...REQUIRED_ENV],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    const userId = String(ctx?.userId || '').trim().toLowerCase();
    const ip = String(ctx?.ip || '').trim();
    if (!flagOn(env.PRIMESURVEYS_ENABLED) || !envReady(env, REQUIRED_ENV) || !UUID_RE.test(userId)) {
      return [];
    }
    const token = String(env.PRIME_SURVEYS_API_TOKEN || '').trim();
    if (!token) {
      const tile = wallTile({ ...ctx, env, userId });
      return tile ? [tile] : [];
    }
    if (!ip) return [];
    const url = new URL(`https://partners.primeearn.com/${encodeURIComponent(token)}/api/surveys`);
    url.search = new URLSearchParams({
      output: 'API',
      app: String(env.PRIME_SURVEYS_APP_KEY).trim(),
      external_user_id: userId,
      ip,
      user_agent: String(ctx.userAgent || 'SmarterPoker'),
      limit: String(SURVEY_LIMIT),
    }).toString();
    const response = await (ctx.fetchImpl || fetch)(url.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_MS),
    });
    if (!response.ok) throw new Error(`primesurveys_http_${response.status}`);
    const payload = await response.json();
    const rows = Array.isArray(payload?.surveys) ? payload.surveys : [];
    return rows.map((row) => mapPrimeSurvey(row, env, userId)).filter(Boolean);
  },

  async buildClickUrl(ctx) {
    const userId = String(ctx?.userId || '').trim().toLowerCase();
    return surveyLink(ctx?.offer?.clickUrl, userId) || primeSurveyWallUrl({ userId, env: ctx?.env || process.env });
  },

  verifyPostback(ctx) {
    const parsed = getProvider('primesurveys').parse({
      query: ctx?.query,
      body: ctx?.body,
      env: ctx?.env || process.env,
      ip: ctx?.ip,
      requestUrl: ctx?.requestUrl,
    });
    return { ...parsed, status: parsed.kind };
  },

  async getFallbackTile(ctx) {
    return wallTile(ctx);
  },
};

export default adapter;
