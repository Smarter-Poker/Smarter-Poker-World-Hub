/**
 * RapidoReach surveys, one player at a time.
 *
 * Docs: https://docs.rapidoreach.com/docs/v2/api/apiendpoints
 *   POST https://www.rapidoreach.com/getallsurveys-api
 *   Header X-RapidoReach-Api-Key is RAPIDOREACH_APP_KEY.
 *   Body UserId, AppId, IpAddress, City, CountryLanguageCode.
 *   Open SurveyUrl unchanged. Do not use Link.
 *
 * SurveyUrl is bound to the player it was asked for, and what is listed depends
 * on that player's address, city and country. So surveys never enter the shared
 * catalog (perPlayer in ../engine/registry.mjs) and are asked for with each feed.
 *
 * The feed stays off unless RAPIDOREACH_ENABLED is on. Postbacks stay on
 * /api/offerwall/rapidoreach while the three credential keys are set. The hosted
 * wall is never listed: a wall has no reward or time to show.
 */

import { diamondsFromProviderCurrency, diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';
import {
  clickUrlCarriesUserId,
  envReady,
  flagOn,
} from './contract.mjs';

export const RAPIDOREACH_SURVEYS_URL = 'https://www.rapidoreach.com/getallsurveys-api';
export const RAPIDOREACH_REQUIRED_ENV = Object.freeze([
  'RAPIDOREACH_APP_ID',
  'RAPIDOREACH_APP_KEY',
  'RAPIDOREACH_SECRET',
]);

// A player waits for this with the page, so a slow partner is left out of it.
const SURVEY_TIMEOUT_MS = 2500;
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

/** `country` is where the player is; the browser's own region only stands in for it. */
export function rapidoreachCountryLanguageCode(lang, country = '') {
  const [first = '', region = ''] = String(lang || '').trim().split(/[-_]/);
  const known = LANG_TO_RAPIDO[first.toLowerCase()];
  const where = [country, region].map((item) => String(item || '').trim().toUpperCase()).find((item) => /^[A-Z]{2}$/.test(item));
  if (known || /^[A-Za-z]{3}$/.test(first)) return `${known || first.toUpperCase()}-${where || 'US'}`;
  return `ENG-${where || 'US'}`;
}

function surveyTitle(row) {
  const named = String(row?.Survey?.SurveyName || row?.SurveyName || '').trim();
  if (named) return named;
  return `Survey ${String(row?.SurveyNumber || '').trim()}`;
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
    description: 'Share your opinion in a short survey.',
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
    CountryLanguageCode: rapidoreachCountryLanguageCode(ctx.lang, ctx.country),
  };
  if (ctx.dateOfBirth) body.DateOfBirth = String(ctx.dateOfBirth);
  if (ctx.gender === 'M' || ctx.gender === 'F') body.Gender = ctx.gender;
  if (ctx.zipCode) body.ZipCode = String(ctx.zipCode);

  const response = await (ctx.fetchImpl || fetch)(RAPIDOREACH_SURVEYS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-RapidoReach-Api-Key': String(env.RAPIDOREACH_APP_KEY).trim(),
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(SURVEY_TIMEOUT_MS),
  });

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
    return existing && clickUrlCarriesUserId(existing, ctx.userId) ? existing : '';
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

  async getFallbackTile() {
    return null;
  },
};

export default adapter;
