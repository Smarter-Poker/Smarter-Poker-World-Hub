/**
 * Load partner adapters when their files exist. Missing files are skipped.
 * A future partner is one adapter file plus env secrets.
 */

import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { isOfferwallAdapter } from '../adapters/contract.mjs';
import { MICRO_TASK_PROVIDERS } from './registry.mjs';

const ADAPTER_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'adapters');

export async function loadAdapterModule(providerId) {
  const id = String(providerId || '').trim();
  if (!id || id.includes('/') || id.includes('\\') || id.includes('..')) return null;
  const file = join(ADAPTER_DIR, `${id}.mjs`);
  if (!existsSync(file)) return null;
  try {
    const mod = await import(pathToFileURL(file).href);
    const adapter = mod?.default || mod?.adapter || null;
    return isOfferwallAdapter(adapter) ? adapter : null;
  } catch {
    return null;
  }
}

export async function loadRegisteredAdapters(providers = MICRO_TASK_PROVIDERS) {
  const loaded = [];
  for (const provider of providers) {
    const adapter = await loadAdapterModule(provider.id);
    loaded.push({ provider, adapter });
  }
  return loaded;
}
