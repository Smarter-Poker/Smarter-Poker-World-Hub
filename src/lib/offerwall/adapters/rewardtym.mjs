/**
 * RewardTym Earn Diamonds adapter.
 *
 * Official docs: https://rewardtym.online/docs
 * The published partner integration is the hosted wall:
 *   https://rewardtym.online/offerwall?partnerid=PARTNER_ID&userid=USER_ID
 * plus the S2S postback already handled at /api/offerwall/rewardtym.
 *
 * RewardTym does not publish a partner per-offer list API (no URL, auth, or
 * response schema). fetchOffers therefore returns no campaign rows, and
 * getFallbackTile returns one repeatable wall tile whose click URL carries
 * our stable user subid.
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
    estimatedMinutes: 6,
    devices: [],
    repeatable: true,
    clickUrl,
    kind: 'wall',
  };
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
    const tile = wallTile(ctx);
    return tile ? [tile] : [];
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
    return wallTile(ctx);
  },
};

export default adapter;
