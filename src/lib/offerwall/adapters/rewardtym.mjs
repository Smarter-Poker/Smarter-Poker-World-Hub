/**
 * RewardTym Earn Diamonds adapter.
 *
 * Official docs: https://rewardtym.online/docs
 * The published partner integration is the hosted wall:
 *   https://rewardtym.online/offerwall?partnerid=PARTNER_ID&userid=USER_ID
 * plus the S2S postback already handled at /api/offerwall/rewardtym.
 *
 * RewardTym does not publish a partner per-offer list API (no URL, auth, or
 * response schema). fetchOffers and getFallbackTile therefore return one
 * repeatable wall tile whose click URL carries our stable user subid.
 *
 * Credits still settle through providers.mjs and fn_offerwall_settle.
 * The aggregator thread registers this adapter; this file does not.
 */

import {
  clickUrlCarriesUserId,
  envReady,
} from './contract.mjs';
import { getProvider } from '../providers.mjs';

export const REWARDTYM_ADAPTER_ID = 'rewardtym';
export const REWARDTYM_REQUIRED_ENV = Object.freeze([
  'REWARDTYM_PARTNER_ID',
  'REWARDTYM_WEBHOOK_SECRET',
]);

/** Wall tiles have no listed campaign payout. normalizeOffer drops a zero. */
export const REWARDTYM_WALL_TILE_DIAMONDS = 50;

const WALL_ORIGIN = 'https://rewardtym.online/offerwall';

function stableUserId(userId) {
  return String(userId || '').trim().toLowerCase();
}

function partnerId(env) {
  return String(env?.REWARDTYM_PARTNER_ID || '').trim();
}

/**
 * Documented hosted-wall URL. Both partnerid and userid are required.
 * @param {{ userId?: string, env?: Record<string, string|undefined> }} ctx
 * @returns {string}
 */
export function buildRewardtymWallUrl(ctx = {}) {
  const userId = stableUserId(ctx.userId);
  const partner = partnerId(ctx.env);
  if (!userId || !partner) return '';
  const url = new URL(WALL_ORIGIN);
  url.searchParams.set('partnerid', partner);
  url.searchParams.set('userid', userId);
  return url.toString();
}

function wallTile(ctx = {}) {
  const env = ctx.env || {};
  if (!envReady(env, REWARDTYM_REQUIRED_ENV)) return null;
  const userId = stableUserId(ctx.userId);
  const clickUrl = buildRewardtymWallUrl({ userId, env });
  if (!clickUrl || !clickUrlCarriesUserId(clickUrl, userId)) return null;
  return {
    id: 'wall',
    provider: REWARDTYM_ADAPTER_ID,
    title: 'Offers From RewardTym',
    description: 'Open the RewardTym wall and complete an offer to earn Diamonds.',
    image: '',
    category: 'other',
    payoutDiamonds: REWARDTYM_WALL_TILE_DIAMONDS,
    estimatedMinutes: null,
    devices: [],
    repeatable: true,
    clickUrl,
    kind: 'wall',
  };
}

/**
 * Structured reason a RewardTym fetch returned zero tiles. Never throws, so a
 * sync can record why the partner is empty instead of dropping it silently.
 */
export function diagnoseRewardtymEmpty(ctx = {}) {
  const env = ctx?.env || {};
  const missingEnv = REWARDTYM_REQUIRED_ENV.filter((name) => !String(env?.[name] || '').trim());
  if (missingEnv.length) {
    return { provider: REWARDTYM_ADAPTER_ID, code: 'missing_env', missingEnv, offers: 0 };
  }
  if (!stableUserId(ctx?.userId)) {
    return { provider: REWARDTYM_ADAPTER_ID, code: 'missing_user', missingEnv: [], offers: 0 };
  }
  const url = buildRewardtymWallUrl({ userId: ctx.userId, env });
  if (!url || !clickUrlCarriesUserId(url, stableUserId(ctx.userId))) {
    return { provider: REWARDTYM_ADAPTER_ID, code: 'wall_url_invalid', missingEnv: [], offers: 0 };
  }
  return { provider: REWARDTYM_ADAPTER_ID, code: 'ok', missingEnv: [], offers: 1 };
}

/**
 * Tolerant reader for any partner list payload (array, or an object holding
 * offers, data, items or results). A malformed payload yields an empty list and
 * a diagnostic, never an exception, and a valid row is never dropped for an
 * unrelated bad row.
 */
export function parseRewardtymOfferRows(payload) {
  const diagnostics = { code: 'ok', received: 0, usable: 0, skipped: 0 };
  let rows = [];
  try {
    if (Array.isArray(payload)) rows = payload;
    else if (payload && typeof payload === 'object') {
      for (const key of ['offers', 'data', 'items', 'results', 'campaigns']) {
        if (Array.isArray(payload[key])) {
          rows = payload[key];
          break;
        }
        if (payload[key] && typeof payload[key] === 'object' && Array.isArray(payload[key].offers)) {
          rows = payload[key].offers;
          break;
        }
      }
    }
  } catch {
    rows = [];
  }
  diagnostics.received = rows.length;
  if (rows.length === 0) diagnostics.code = payload == null ? 'empty_response' : 'no_offer_list';
  const usable = [];
  for (const row of rows) {
    const id = String(row?.id ?? row?.offer_id ?? row?.offerId ?? '').trim();
    const title = String(row?.title ?? row?.name ?? '').trim();
    if (id && title) usable.push(row);
    else diagnostics.skipped += 1;
  }
  diagnostics.usable = usable.length;
  if (rows.length > 0 && usable.length === 0) diagnostics.code = 'all_rows_unusable';
  return { rows: usable, diagnostics };
}

function postbackResult(parsed) {
  if (!parsed || typeof parsed !== 'object') {
    return { verified: false };
  }
  return {
    verified: Boolean(parsed.verified),
    status: parsed.kind,
    userId: parsed.userId,
    transactionId: parsed.transactionId,
    diamonds: parsed.diamonds,
  };
}

const adapter = {
  id: REWARDTYM_ADAPTER_ID,
  name: 'RewardTym',
  requiredEnv: [...REWARDTYM_REQUIRED_ENV],

  /**
   * No documented partner per-offer API. Return the wall tile so a feed
   * that only reads fetchOffers still has a RewardTym entry.
   * @param {import('./contract.mjs').OfferwallAdapterContext} ctx
   */
  async fetchOffers(ctx) {
    try {
      const tile = wallTile(ctx);
      if (tile) return [tile];
      const diagnostic = diagnoseRewardtymEmpty(ctx);
      console.warn('[offerwall] rewardtym returned 0 offers', JSON.stringify(diagnostic));
      return [];
    } catch (error) {
      console.warn('[offerwall] rewardtym fetch failed', error?.message || error);
      return [];
    }
  },

  /**
   * @param {import('./contract.mjs').OfferwallAdapterContext} ctx
   * @returns {string}
   */
  buildClickUrl(ctx) {
    const userId = stableUserId(ctx?.userId);
    const existing = String(ctx?.offer?.clickUrl || '').trim();
    if (existing && clickUrlCarriesUserId(existing, userId)) return existing;
    return buildRewardtymWallUrl({ userId, env: ctx?.env });
  },

  /**
   * Reuse the existing RewardTym postback parser. Does not settle credits.
   * @param {import('./contract.mjs').OfferwallAdapterContext} ctx
   */
  verifyPostback(ctx) {
    const provider = getProvider(REWARDTYM_ADAPTER_ID);
    if (!provider || typeof provider.parse !== 'function') {
      return { verified: false };
    }
    const parsed = provider.parse({
      query: ctx?.query,
      body: ctx?.body,
      env: ctx?.env || {},
      requestUrl: ctx?.requestUrl,
    });
    return postbackResult(parsed);
  },

  /**
   * One repeatable wall tile. RewardTym has no published per-offer API.
   * @param {import('./contract.mjs').OfferwallAdapterContext} ctx
   */
  async getFallbackTile(ctx) {
    try {
      return wallTile(ctx);
    } catch {
      return null;
    }
  },
};

export default adapter;
