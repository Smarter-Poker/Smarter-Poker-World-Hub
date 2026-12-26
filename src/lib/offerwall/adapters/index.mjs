/**
 * Offer-feed registry.
 *
 * Every adapter is a static import listed in BUNDLED_ADAPTERS, so the bundler
 * ships it. Files are never looked up on disk at runtime: in production the
 * source folder is not importable, so every lookup failed there while passing
 * in tests. A new partner is one adapter file plus one import line here.
 *
 * Existing wall postbacks stay in ../providers.mjs. Do not invent a second
 * offerwall home.
 */

import { getMicroTaskProvider } from '../engine/registry.mjs';
import { playerSurveys } from '../playerSurveys.mjs';
import {
  adapterEnabled,
  dropUnpaidOffers,
  isolateProvider,
  isOfferwallAdapter,
  normalizeOffer,
} from './contract.mjs';
import offerwallGgAdapter from './offerwallgg.mjs';
import rewardtymAdapter from './rewardtym.mjs';
import admantumAdapter from './admantum.mjs';
import ogadsAdapter from './ogads.mjs';
import rapidoreachAdapter from './rapidoreach.mjs';
import offeryAdapter from './offery.mjs';
import smarterpokerAdapter from './smarterpoker.mjs';
import gemiadAdapter from './gemiad.mjs';
import myleadAdapter from './mylead.mjs';
import cpxAdapter from './cpx.mjs';
import bitlabsAdapter from './bitlabs.mjs';
import toroxAdapter from './torox.mjs';
import primeSurveysAdapter from './primesurveys.mjs';
import bradiumAdapter from './bradium.mjs';
import perkoxAdapter from './perkox.mjs';

export const BUNDLED_ADAPTERS = Object.freeze([
  offerwallGgAdapter,
  rewardtymAdapter,
  admantumAdapter,
  ogadsAdapter,
  rapidoreachAdapter,
  offeryAdapter,
  smarterpokerAdapter,
  gemiadAdapter,
  myleadAdapter,
  cpxAdapter,
  bitlabsAdapter,
  toroxAdapter,
  primeSurveysAdapter,
  bradiumAdapter,
  perkoxAdapter,
]);

/** @type {import('./contract.mjs').OfferwallAdapter[]} */
export const OFFERWALL_ADAPTERS = [];

/**
 * Register an adapter if it implements the contract and is not already listed.
 * Duplicate ids are refused.
 *
 * @param {import('./contract.mjs').OfferwallAdapter} adapter
 * @returns {boolean}
 */
export function registerOfferwallAdapter(adapter) {
  if (!isOfferwallAdapter(adapter)) return false;
  if (OFFERWALL_ADAPTERS.some((item) => item.id === adapter.id)) return false;
  OFFERWALL_ADAPTERS.push(adapter);
  return true;
}

/** Register every bundled adapter. Safe to call more than once. */
export async function ensureOfferwallAdaptersLoaded() {
  for (const adapter of BUNDLED_ADAPTERS) registerOfferwallAdapter(adapter);
  return OFFERWALL_ADAPTERS;
}

/**
 * Adapters whose files are registered AND whose env keys are present.
 *
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 * @returns {import('./contract.mjs').OfferwallAdapter[]}
 */
export function enabledOfferwallAdapters(env = process.env) {
  return OFFERWALL_ADAPTERS.filter((adapter) => adapterEnabled(adapter, env));
}

export function getOfferwallAdapter(id) {
  return OFFERWALL_ADAPTERS.find((adapter) => adapter.id === id) || null;
}

/**
 * Load normalized offers from every enabled adapter. A failed provider is
 * isolated: the rest of the feed still returns. Empty survey-router APIs may
 * contribute one fallback wall tile. Offerwall.GG never does: it is native
 * API offers only.
 *
 * @param {import('./contract.mjs').OfferwallAdapterContext} ctx
 * `pending` is true while a survey partner has not answered yet. `madeAt` is when
 * the oldest survey answer in the list arrived, or null.
 *
 * @returns {Promise<{ offers: import('./contract.mjs').NormalizedOffer[], failures: { provider: string, error: string }[], pending: boolean, madeAt: number|null }>}
 */
export async function loadRegisteredOffers(ctx) {
  await ensureOfferwallAdaptersLoaded();
  const env = ctx?.env || process.env;
  const skipSet = ctx?.skipProviders instanceof Set
    ? ctx.skipProviders
    : new Set(Array.isArray(ctx?.skipProviders) ? ctx.skipProviders : []);
  const adapters = enabledOfferwallAdapters(env).filter((adapter) => !skipSet.has(adapter.id));
  const failures = [];
  const offers = [];
  let pending = false;
  let madeAt = null;

  const results = await Promise.all(adapters.map((adapter) => isolateProvider(adapter.id, async () => {
    let fetched;
    if (getMicroTaskProvider(adapter.id)?.perPlayer) {
      const answer = await playerSurveys(adapter, { ...ctx, env });
      if (answer.pending) pending = true;
      else if (answer.offers.length) madeAt = Math.min(madeAt ?? answer.at, answer.at);
      fetched = answer.offers;
    } else {
      fetched = await adapter.fetchOffers({ ...ctx, env });
    }
    const rows = Array.isArray(fetched) ? fetched : [];
    const normalized = [];
    for (const row of rows) {
      const offer = normalizeOffer({ ...row, provider: row?.provider || adapter.id }, env);
      if (offer) normalized.push(offer);
    }
    // Offerwall.GG, GemiAd, and MyLead have per-offer APIs. Never substitute a hosted wall.
    if (
      normalized.length === 0
      && adapter.id !== 'offerwallgg'
      && adapter.id !== 'gemiad'
      && adapter.id !== 'mylead'
      && adapter.id !== 'torox'
      && adapter.id !== 'primesurveys'
      && adapter.id !== 'perkox'
      && typeof adapter.getFallbackTile === 'function'
    ) {
      const tile = await adapter.getFallbackTile({ ...ctx, env });
      const wall = tile ? normalizeOffer({ ...tile, provider: tile.provider || adapter.id, kind: 'wall' }, env) : null;
      if (wall) normalized.push(wall);
    }
    return dropUnpaidOffers(normalized, env);
  })));

  for (const result of results) {
    if (!result.ok) {
      failures.push({ provider: result.provider, error: result.error || 'provider_failed' });
      continue;
    }
    offers.push(...(result.value || []));
  }

  return { offers, failures, pending, madeAt };
}
