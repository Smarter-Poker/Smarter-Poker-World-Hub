/**
 * One partner's catalog, through its adapter. Secrets stay in env.
 *
 * Until 2026-12-25 this file also held a second reader for each partner, used
 * when the adapter was missing. That is how the partner list could name an
 * adapter that did not exist, and the copies had drifted from the adapters.
 */

import { normalizeOffer } from '../adapters/contract.mjs';
import {
  CATALOG_SYNC_IP,
  CATALOG_SYNC_USER_AGENT,
  CATALOG_SYNC_USER_ID,
} from './registry.mjs';

function envValue(env, name) {
  return String(env?.[name] || '').trim();
}

function catalogCtx(env, extra = {}) {
  return {
    env,
    userId: CATALOG_SYNC_USER_ID,
    ip: envValue(env, 'MICRO_TASK_SYNC_IP') || CATALOG_SYNC_IP,
    userAgent: CATALOG_SYNC_USER_AGENT,
    lang: 'en',
    ...extra,
  };
}

/** `onIncomplete` is called when part of the partner's answer is missing. */
export async function fetchProviderCatalog({ provider, adapter, env = process.env, fetchImpl = fetch, onIncomplete }) {
  if (typeof adapter?.fetchOffers !== 'function') throw new Error('adapter_missing');
  const extra = provider?.id === 'offerwallgg'
    ? { fetchImpl, onIncomplete, ip: envValue(env, 'MICRO_TASK_SYNC_IP'), userAgent: '' }
    : { fetchImpl, onIncomplete };
  const rows = await adapter.fetchOffers(catalogCtx(env, extra));
  const offers = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    const normalized = normalizeOffer({ ...row, provider: row?.provider || provider.id }, env) || row;
    if (!normalized || normalized.kind === 'wall') continue;
    offers.push({
      ...normalized,
      payoutUsd: row.payoutUsd || (normalized.payoutDiamonds / 100),
      trackingUrl: normalized.clickUrl,
      rating: row.rating ?? null,
      conversion: row.conversion ?? null,
      requirements: row.requirements || '',
    });
  }
  return offers;
}
