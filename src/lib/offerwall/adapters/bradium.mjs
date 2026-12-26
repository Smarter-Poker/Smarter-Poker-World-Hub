/**
 * RevBoost / Bradium hosted wall.
 *
 * Docs: https://docs.bradium.com/ (read 2026-12-26)
 *   Wall: https://wall.bradium.com/embed/{WALL_ID}?user_id=
 *   No public per-offer API. fetchOffers returns one in-app wall tile.
 *   Postback: POST /api/offerwall/bradium, HMAC-SHA256 of t + "." + raw body.
 *
 * BRADIUM_ENABLED must be on. Credentials are not issued yet.
 */

import { clickUrlCarriesUserId, envReady, flagOn } from './contract.mjs';
import { getProvider } from '../providers.mjs';

const REQUIRED_ENV = Object.freeze(['BRADIUM_WALL_ID', 'BRADIUM_WHSEC', 'BRADIUM_PUBLISHER_ID']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const BRADIUM_WALL_TILE_DIAMONDS = 1;

export function bradiumWallUrl({ userId, env } = {}) {
  const uid = String(userId || '').trim().toLowerCase();
  const wallId = String(env?.BRADIUM_WALL_ID || '').trim();
  if (!UUID_RE.test(uid) || !wallId) return '';
  const url = new URL(`https://wall.bradium.com/embed/${encodeURIComponent(wallId)}`);
  url.searchParams.set('user_id', uid);
  const clickUrl = url.toString();
  return clickUrlCarriesUserId(clickUrl, uid) ? clickUrl : '';
}

function wallTile(ctx = {}) {
  const env = ctx.env || {};
  if (!flagOn(env.BRADIUM_ENABLED) || !envReady(env, REQUIRED_ENV)) return null;
  const clickUrl = bradiumWallUrl({ userId: ctx.userId, env });
  if (!clickUrl) return null;
  return {
    id: 'wall',
    provider: 'bradium',
    title: 'Offers From RevBoost',
    description: 'Open the RevBoost wall and complete an offer to earn Diamonds.',
    image: '',
    category: 'other',
    payoutDiamonds: BRADIUM_WALL_TILE_DIAMONDS,
    estimatedMinutes: null,
    devices: [],
    repeatable: true,
    clickUrl,
    kind: 'wall',
  };
}

const adapter = {
  id: 'bradium',
  name: 'RevBoost / Bradium',
  requiredEnv: [...REQUIRED_ENV],

  async fetchOffers(ctx) {
    const tile = wallTile(ctx);
    return tile ? [tile] : [];
  },

  buildClickUrl(ctx) {
    return bradiumWallUrl({ userId: ctx?.userId, env: ctx?.env || process.env });
  },

  verifyPostback(ctx) {
    const parsed = getProvider('bradium').parse({
      query: ctx?.query,
      body: ctx?.body,
      rawBody: ctx?.rawBody,
      headers: ctx?.headers,
      env: ctx?.env || process.env,
    });
    return { ...parsed, status: parsed.kind };
  },

  async getFallbackTile(ctx) {
    return wallTile(ctx);
  },
};

export default adapter;
