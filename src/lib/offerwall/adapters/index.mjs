/**
 * Stub offer-feed registry.
 *
 * This PR ships the contract only. Provider adapters land later as one file
 * each under this folder; import them here and push onto OFFERWALL_ADAPTERS.
 * The Earn Diamonds UI does not change when a partner is added.
 *
 * Existing wall postbacks stay in ../providers.mjs. Do not invent a second
 * offerwall home.
 */

import {
  adapterEnabled,
  dropUnpaidOffers,
  isolateProvider,
  isOfferwallAdapter,
  normalizeOffer,
} from './contract.mjs';

/** @type {import('./contract.mjs').OfferwallAdapter[]} */
export const OFFERWALL_ADAPTERS = [];

/**
 * Register an adapter if it implements the contract and is not already listed.
 * Later adapter modules call this, or the owning thread appends to the array
 * in one place. Duplicate ids are refused.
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
 * isolated: the rest of the feed still returns. Empty per-offer APIs may
 * contribute one fallback wall tile.
 *
 * @param {import('./contract.mjs').OfferwallAdapterContext} ctx
 * @returns {Promise<{ offers: import('./contract.mjs').NormalizedOffer[], failures: { provider: string, error: string }[] }>}
 */
export async function loadRegisteredOffers(ctx) {
  const env = ctx?.env || process.env;
  const adapters = enabledOfferwallAdapters(env);
  const failures = [];
  const offers = [];

  const results = await Promise.all(adapters.map((adapter) => isolateProvider(adapter.id, async () => {
    const fetched = await adapter.fetchOffers({ ...ctx, env });
    const rows = Array.isArray(fetched) ? fetched : [];
    const normalized = [];
    for (const row of rows) {
      const offer = normalizeOffer({ ...row, provider: row?.provider || adapter.id }, env);
      if (offer) normalized.push(offer);
    }
    if (normalized.length === 0 && typeof adapter.getFallbackTile === 'function') {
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

  return { offers, failures };
}
