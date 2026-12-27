/**
 * BitLabs surveys, one player at a time.
 *
 * Docs (read 2026-12-25):
 *   https://developer.bitlabs.ai/docs/user-based-survey-api
 *   https://developer.bitlabs.ai/reference/getsurveysv2
 *   https://developer.bitlabs.ai/docs/custom-parameters-in-callbacks
 *   GET https://api.bitlabs.ai/v2/client/surveys with X-Api-Token and X-User-Id.
 *   Each list and click_url is made for one user, so surveys never enter the
 *   shared catalog (perPlayer in ../engine/registry.mjs).
 *   `tags` on click_url comes back on the signed callback. It carries the player
 *   id, because our launch route opens only a link that names the signed-in
 *   player, and the survey id, because no callback macro names the survey.
 *
 * BitLabs has to allow calls from a server, and client_ip and client_useragent,
 * for our account. Until it does, it answers for our server's own country, so a
 * survey for another country than the player's is dropped.
 */
import { diamondsFromUsd, readShare } from '../money.mjs';
import { getProvider } from '../providers.mjs';
import { clickUrlCarriesUserId, envReady } from './contract.mjs';
import { bitlabsImportBody } from '../surveyPartnerMatch.mjs';

const REQUIRED_ENV = Object.freeze(['BITLABS_API_TOKEN', 'BITLABS_APP_SECRET']);
const SURVEYS_URL = 'https://api.bitlabs.ai/v2/client/surveys';
const REQUEST_MS = 2500;

function surveyLink(raw, { id, userId }) {
  try {
    const url = new URL(String(raw || ''));
    const ours = url.hostname === 'bitlabs.ai' || url.hostname.endsWith('.bitlabs.ai');
    if (url.protocol !== 'https:' || !ours) return '';
    url.searchParams.set('tags', new URLSearchParams({ player: userId, survey_id: id }).toString());
    return url.toString();
  } catch {
    return '';
  }
}

export function mapBitlabsSurvey(row, { env = {}, userId = '', country = '' } = {}) {
  const id = String(row?.id || '').trim();
  const payoutUsd = Number(row?.cpi);
  const payoutDiamonds = diamondsFromUsd(payoutUsd, readShare(env, 'bitlabs'));
  const forCountry = String(row?.country || '').trim().toUpperCase();
  if (!id || !userId || !(payoutDiamonds > 0)) return null;
  // The start bonus and profile questions are not surveys a player is paid for here.
  if (row.type && row.type !== 'survey') return null;
  if (country && forCountry && forCountry !== country) return null;
  const clickUrl = surveyLink(row.click_url, { id, userId });
  if (!clickUrl) return null;
  const minutes = Number(row.loi);
  return {
    id,
    provider: 'bitlabs',
    title: 'Opinion Survey',
    description: 'Share your opinion in a short survey.',
    category: 'surveys',
    payoutUsd,
    payoutDiamonds,
    estimatedMinutes: minutes > 0 ? minutes : undefined,
    geo: forCountry ? [forCountry] : [],
    clickUrl,
  };
}

const adapter = {
  id: 'bitlabs',
  name: 'BitLabs',
  requiredEnv: [...REQUIRED_ENV],

  async fetchOffers(ctx) {
    const env = ctx?.env || process.env;
    const userId = String(ctx?.userId || '').trim();
    const ip = String(ctx?.ip || '').trim();
    if (!envReady(env, REQUIRED_ENV) || !userId || !ip) return [];
    const importBody = bitlabsImportBody(userId, ctx?.partnerMatch || null);
    const s2s = String(env.BITLABS_S2S_TOKEN || '').trim();
    if (importBody && s2s) {
      try {
        await (ctx.fetchImpl || fetch)('https://api.bitlabs.ai/v1/publishers/users', {
          method: 'POST',
          headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'X-S2S-Token': s2s },
          body: JSON.stringify(importBody),
          signal: AbortSignal.timeout(REQUEST_MS),
        });
      } catch {
        // Matching is optional. A failed import still lists surveys without it.
      }
    }
    const url = new URL(SURVEYS_URL);
    url.search = new URLSearchParams({ client_ip: ip, client_useragent: String(ctx.userAgent || '') }).toString();
    const response = await (ctx.fetchImpl || fetch)(url.toString(), {
      headers: { Accept: 'application/json', 'X-Api-Token': String(env.BITLABS_API_TOKEN).trim(), 'X-User-Id': userId },
      signal: AbortSignal.timeout(REQUEST_MS),
    });
    if (!response.ok) throw new Error(`bitlabs_http_${response.status}`);
    const payload = await response.json();
    return (Array.isArray(payload?.data?.surveys) ? payload.data.surveys : [])
      .map((row) => mapBitlabsSurvey(row, { env, userId, country: ctx.country })).filter(Boolean);
  },

  async buildClickUrl(ctx) {
    const link = String(ctx?.offer?.clickUrl || '');
    return clickUrlCarriesUserId(link, ctx?.userId) ? link : '';
  },

  verifyPostback(ctx) {
    const parsed = getProvider('bitlabs').parse({ query: ctx?.query, env: ctx?.env || process.env, requestUrl: ctx?.requestUrl });
    return { ...parsed, status: parsed.kind };
  },

  async getFallbackTile() {
    return null;
  },
};

export default adapter;
