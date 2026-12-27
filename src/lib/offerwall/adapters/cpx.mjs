/**
 * CPX Research surveys, one player at a time.
 *
 * Docs: https://cpx-research.com/en/doc.php (read 2026-12-24)
 *   GET https://live-api.cpx-research.com/api/get-surveys.php
 *   An entry link may be shown only to the player it was made for, and a list
 *   may be kept 120 seconds at most. So surveys never enter the shared catalog
 *   (perPlayer in ../engine/registry.mjs) and are asked for with each feed.
 *   CPX copies subid_1 onto the entry link. It carries the player id, because
 *   our launch route opens only a link that names the signed-in player.
 */
import { cpxWallHash } from '../crypto.mjs';
import { diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';
import { clickUrlCarriesUserId, envReady, flagOn } from './contract.mjs';
import { applyCpxMatchParams } from '../surveyPartnerMatch.mjs';

const REQUIRED_ENV = Object.freeze(['CPX_APP_ID', 'CPX_SECURE_HASH']);
const SURVEYS_URL = 'https://live-api.cpx-research.com/api/get-surveys.php';
const REQUEST_MS = 4000;
const SURVEY_LIMIT = 30;

function surveyLink(raw) {
  try {
    const url = new URL(String(raw || ''));
    const ours = url.hostname === 'cpx-research.com' || url.hostname.endsWith('.cpx-research.com');
    return url.protocol === 'https:' && ours ? url.toString() : '';
  } catch {
    return '';
  }
}

export function mapCpxSurvey(row, env = {}, userId = '') {
  const id = String(row?.id || '').trim();
  const payoutUsd = Number(row?.payout_publisher_usd);
  const clickUrl = surveyLink(row?.href_new || row?.href);
  const payoutDiamonds = diamondsFromUsd(payoutUsd, readShare(env, 'cpx'));
  if (!id || !clickUrlCarriesUserId(clickUrl, userId) || !(payoutDiamonds > 0)) return null;
  const minutes = Number(row.loi);
  const rated = Number(row.statistics_rating_count) > 0;
  return {
    id,
    provider: 'cpx',
    title: `Survey ${id}`,
    description: 'Share your opinion in a short survey.',
    category: 'surveys',
    payoutUsd,
    payoutDiamonds,
    estimatedMinutes: minutes > 0 ? minutes : undefined,
    clickUrl,
    ...(rated ? { rating: Number(row.statistics_rating_avg) } : {}),
    ...(Number(row.conversion_rate) > 0 ? { conversion: Number(row.conversion_rate) } : {}),
  };
}

const adapter = {
  id: 'cpx',
  name: 'CPX Research',
  requiredEnv: [...REQUIRED_ENV],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    const userId = String(ctx?.userId || '').trim();
    const ip = String(ctx?.ip || '').trim();
    if (!flagOn(env.CPX_ENABLED) || !envReady(env, REQUIRED_ENV) || !userId || !ip) return [];
    const url = new URL(SURVEYS_URL);
    url.search = new URLSearchParams({
      app_id: String(env.CPX_APP_ID).trim(),
      ext_user_id: userId,
      subid_1: userId,
      output_method: 'api',
      ip_user: ip,
      user_agent: String(ctx.userAgent || ''),
      limit: String(SURVEY_LIMIT),
      secure_hash: cpxWallHash(userId, String(env.CPX_SECURE_HASH).trim()),
    });
    applyCpxMatchParams(url.searchParams, ctx?.partnerMatch || null);
    url.search = url.searchParams.toString();
    const response = await (ctx.fetchImpl || fetch)(url.toString(), {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(REQUEST_MS),
    });
    if (!response.ok) throw new Error(`cpx_http_${response.status}`);
    const payload = await response.json();
    return (Array.isArray(payload?.surveys) ? payload.surveys : []).map((row) => mapCpxSurvey(row, env, userId)).filter(Boolean);
  },

  async buildClickUrl(ctx) {
    return surveyLink(ctx?.offer?.clickUrl);
  },

  verifyPostback(ctx) {
    const parsed = getProvider('cpx').parse({ query: ctx?.query, body: ctx?.body, env: ctx?.env || process.env, ip: ctx?.ip });
    return { ...parsed, status: parsed.kind };
  },

  async getFallbackTile() {
    return null;
  },
};

export default adapter;
