/**
 * RapidoReach Earn Diamonds adapter.
 *
 * Survey inventory: POST https://www.rapidoreach.com/getallsurveys-api
 *   Header X-RapidoReach-Api-Key is RAPIDOREACH_APP_KEY.
 *   Body UserId, AppId, IpAddress, City, CountryLanguageCode.
 *   Open SurveyUrl unchanged. Do not use Link.
 *   Docs: https://docs.rapidoreach.com/docs/v2/api/apiendpoints
 *
 * Wall fallback: https://www.rapidoreach.com/ofw/?userId=<UID>
 *   UID is internalUserId-appId-md5(internalUserId-appId-appKey).
 *   Internal user id has hyphens stripped; RapidoReach splits the UID on '-'.
 *   Docs: https://docs.rapidoreach.com/docs/v2/sdk/GenerateUserID
 *
 * The feed stays off unless RAPIDOREACH_ENABLED is on. Postbacks stay on
 * /api/offerwall/rapidoreach while the three credential keys are set.
 * This module does not register itself; the aggregator thread imports it.
 */

import { rapidoreachUid } from '../crypto.mjs';
import { diamondsFromProviderCurrency, diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';
import {
  clickUrlCarriesUserId,
  envReady,
  flagOn,
} from './contract.mjs';

export const RAPIDOREACH_SURVEYS_URL = 'https://www.rapidoreach.com/getallsurveys-api';
export const RAPIDOREACH_WALL_ORIGIN = 'https://www.rapidoreach.com/ofw/';
export const RAPIDOREACH_REQUIRED_ENV = Object.freeze([
  'RAPIDOREACH_APP_ID',
  'RAPIDOREACH_APP_KEY',
  'RAPIDOREACH_SECRET',
]);

const SURVEY_TIMEOUT_MS = 10000;
const EMPTY_INVENTORY_CODES = new Set([
  'NOT_FOUND',
  'FRAUD_BLOCKED',
  'INVALID_PROFILE',
  'COUNTRY_LANGUAGE_UNSUPPORTED',
]);

const LANG_TO_RAPIDO = Object.freeze({
  en: 'ENG',
  eng: 'ENG',
  es: 'SPA',
  spa: 'SPA',
  fr: 'FRE',
  fre: 'FRE',
  de: 'GER',
  ger: 'GER',
  pt: 'POR',
  por: 'POR',
  it: 'ITA',
  ita: 'ITA',
  nl: 'DUT',
  dut: 'DUT',
  ja: 'JPN',
  jpn: 'JPN',
  zh: 'CHI',
  chi: 'CHI',
  ko: 'KOR',
  kor: 'KOR',
  hi: 'HIN',
  hin: 'HIN',
  ar: 'ARA',
  ara: 'ARA',
  ru: 'RUS',
  rus: 'RUS',
  pl: 'POL',
  pol: 'POL',
  tr: 'TUR',
  tur: 'TUR',
});

function rapidoreachFeedOn(env) {
  return envReady(env, RAPIDOREACH_REQUIRED_ENV) && flagOn(env?.RAPIDOREACH_ENABLED);
}

/** RapidoReach rejects a hyphen in the internal user id. */
export function rapidoreachInternalUserId(userId) {
  return String(userId || '').trim().toLowerCase().replace(/-/g, '');
}

export function rapidoreachCountryLanguageCode(lang) {
  const raw = String(lang || '').trim();
  if (/^[A-Za-z]{3}-[A-Za-z]{2}$/.test(raw)) {
    const [language, country] = raw.split('-');
    return `${language.toUpperCase()}-${country.toUpperCase()}`;
  }
  const match = raw.match(/^([A-Za-z]{2,3})(?:[-_]([A-Za-z]{2}))?$/);
  if (!match) return 'ENG-US';
  const language = LANG_TO_RAPIDO[match[1].toLowerCase()] || match[1].toUpperCase();
  const country = (match[2] || 'US').toUpperCase();
  if (language.length !== 3) return 'ENG-US';
  return `${language}-${country}`;
}

export function rapidoreachWallUrl({ userId, env }) {
  const internalUserId = rapidoreachInternalUserId(userId);
  const appId = String(env?.RAPIDOREACH_APP_ID || '').trim();
  const appKey = String(env?.RAPIDOREACH_APP_KEY || '').trim();
  if (!internalUserId || !appId || !appKey) return '';
  const uid = rapidoreachUid(internalUserId, appId, appKey);
  return `${RAPIDOREACH_WALL_ORIGIN}?userId=${encodeURIComponent(uid)}`;
}

function surveyTitle(row) {
  const named = String(row?.Survey?.SurveyName || row?.SurveyName || '').trim();
  if (named) return named;
  const number = String(row?.SurveyNumber || '').trim();
  return number ? `Survey ${number}` : 'RapidoReach Survey';
}

function surveyPayout(row, env) {
  const share = readShare(env, 'rapidoreach');
  const fromUsd = diamondsFromUsd(row?.CPI, share);
  if (fromUsd > 0) return { payoutUsd: Number(row.CPI), payoutDiamonds: fromUsd };
  const fromReward = diamondsFromProviderCurrency(row?.Reward, share);
  if (fromReward > 0) return { payoutDiamonds: fromReward };
  return null;
}

function surveyClickUrl(row, userId) {
  const clickUrl = String(row?.SurveyUrl || '').trim();
  if (!clickUrl) return '';
  try {
    const parsed = new URL(clickUrl);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.hostname !== 'www.rapidoreach.com' && parsed.hostname !== 'rapidoreach.com') return '';
  } catch {
    return '';
  }
  return clickUrlCarriesUserId(clickUrl, userId) ? clickUrl : '';
}

function mapSurvey(row, ctx) {
  if (!row || typeof row !== 'object') return null;
  const id = String(row.SurveyNumber || '').trim();
  const clickUrl = surveyClickUrl(row, ctx.userId);
  const payout = surveyPayout(row, ctx.env);
  if (!id || !clickUrl || !payout) return null;
  const loi = Number(row.LOI);
  return {
    id,
    provider: 'rapidoreach',
    title: surveyTitle(row),
    description: String(row.ProvidedBy || 'RapidoReach').trim(),
    image: '',
    category: 'surveys',
    payoutDiamonds: payout.payoutDiamonds,
    payoutUsd: payout.payoutUsd,
    estimatedMinutes: Number.isFinite(loi) && loi > 0 ? loi : undefined,
    devices: [],
    repeatable: false,
    clickUrl,
    kind: 'offer',
  };
}

async function postSurveyInventory(ctx) {
  const env = ctx.env || {};
  const userId = rapidoreachInternalUserId(ctx.userId);
  const ip = String(ctx.ip || '').trim();
  const city = String(ctx.city || '').trim();
  if (!userId || !ip || !city) return [];

  const body = {
    UserId: userId,
    AppId: String(env.RAPIDOREACH_APP_ID).trim(),
    IpAddress: ip,
    City: city,
    CountryLanguageCode: rapidoreachCountryLanguageCode(ctx.lang || ctx.countryLanguageCode),
  };
  if (ctx.dateOfBirth) body.DateOfBirth = String(ctx.dateOfBirth);
  if (ctx.gender === 'M' || ctx.gender === 'F') body.Gender = ctx.gender;
  if (ctx.zipCode) body.ZipCode = String(ctx.zipCode);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SURVEY_TIMEOUT_MS);
  let response;
  try {
    response = await fetch(RAPIDOREACH_SURVEYS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-RapidoReach-Api-Key': String(env.RAPIDOREACH_APP_KEY).trim(),
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }

  const payload = await response.json().catch(() => null);
  const errorCode = String(payload?.ErrorCode || '').trim();
  if (EMPTY_INVENTORY_CODES.has(errorCode)) return [];
  if (!response.ok || errorCode !== 'SUCCESS') {
    throw new Error(errorCode || `rapidoreach_http_${response.status}`);
  }

  const rows = Array.isArray(payload?.Data) ? payload.Data : [];
  const offers = [];
  for (const row of rows) {
    const mapped = mapSurvey(row, ctx);
    if (mapped) offers.push(mapped);
  }
  return offers;
}

const adapter = {
  id: 'rapidoreach',
  name: 'RapidoReach',
  requiredEnv: [...RAPIDOREACH_REQUIRED_ENV],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    if (!rapidoreachFeedOn(env)) return [];
    if (!rapidoreachInternalUserId(ctx?.userId)) return [];
    return postSurveyInventory({ ...ctx, env });
  },

  buildClickUrl(ctx) {
    const env = ctx?.env || process.env;
    if (!rapidoreachFeedOn(env)) return '';
    const existing = String(ctx?.offer?.clickUrl || '').trim();
    if (existing && clickUrlCarriesUserId(existing, ctx.userId)) return existing;
    return rapidoreachWallUrl({ userId: ctx?.userId, env });
  },

  verifyPostback(ctx) {
    const env = ctx?.env || process.env;
    if (!envReady(env, RAPIDOREACH_REQUIRED_ENV)) return { verified: false };
    const provider = getProvider('rapidoreach');
    if (!provider || typeof provider.parse !== 'function') return { verified: false };
    const parsed = provider.parse({
      query: ctx?.query,
      body: ctx?.body,
      env,
      ip: ctx?.ip,
      requestUrl: ctx?.requestUrl,
    });
    return {
      verified: Boolean(parsed?.verified),
      status: parsed?.kind,
      userId: parsed?.userId,
      transactionId: parsed?.transactionId,
      diamonds: parsed?.diamonds,
    };
  },

  async getFallbackTile(ctx) {
    const env = ctx?.env || process.env;
    if (!rapidoreachFeedOn(env)) return null;
    const clickUrl = rapidoreachWallUrl({ userId: ctx?.userId, env });
    if (!clickUrl || !clickUrlCarriesUserId(clickUrl, ctx.userId)) return null;
    return {
      id: 'wall-rapidoreach',
      provider: 'rapidoreach',
      title: 'RapidoReach Surveys',
      description: 'Complete a RapidoReach survey to earn Diamonds.',
      image: '',
      category: 'surveys',
      payoutDiamonds: 50,
      estimatedMinutes: null,
      devices: [],
      repeatable: true,
      clickUrl,
      kind: 'wall',
    };
  },
};

export default adapter;
