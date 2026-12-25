/** Pairs every engine provider with its bundled adapter, or null when it has none. */

import { isOfferwallAdapter } from '../adapters/contract.mjs';
import { ensureOfferwallAdaptersLoaded, getOfferwallAdapter } from '../adapters/index.mjs';
import { MICRO_TASK_PROVIDERS } from './registry.mjs';

export async function loadAdapterModule(providerId) {
  await ensureOfferwallAdaptersLoaded();
  const adapter = getOfferwallAdapter(String(providerId || '').trim());
  return isOfferwallAdapter(adapter) ? adapter : null;
}

export async function loadRegisteredAdapters(providers = MICRO_TASK_PROVIDERS) {
  const loaded = [];
  for (const provider of providers) {
    loaded.push({ provider, adapter: await loadAdapterModule(provider.id) });
  }
  return loaded;
}
