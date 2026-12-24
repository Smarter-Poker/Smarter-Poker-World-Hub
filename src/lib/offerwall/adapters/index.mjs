/**
 * Offer-feed registry.
 *
 * Adapter PRs add one file each under this folder and do not edit this
 * module. ensureOfferwallAdaptersLoaded() registers every adapter file that
 * is present. A missing file is skipped. Nothing here invents offers.
 *
 * Existing wall postbacks stay in ../providers.mjs. Do not invent a second
 * offerwall home.
 */

import { existsSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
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
import gemiadAdapter, { registerGemiadWithMicroTaskEngine } from './gemiad.mjs';
import myleadAdapter from './mylead.mjs';

const ADAPTER_DIR = dirname(fileURLToPath(import.meta.url));
const SKIP_FILES = new Set(['index.mjs', 'contract.mjs', 'shared.mjs']);
const ADAPTER_MODULE_FILE = /^[A-Za-z0-9][A-Za-z0-9._-]*\.mjs$/;

/**
 * Webpack rewrites import.meta.url to the compiled chunk directory. The
 * adapter files themselves are traced to src/lib/offerwall/adapters, so a
 * lookup beside the chunk finds nothing and the live feed stays empty.
 */
export function adapterSearchDirs() {
  const dirs = [];
  const add = (dir) => {
    const value = String(dir || '').trim();
    if (value && !dirs.includes(value)) dirs.push(value);
  };
  add(ADAPTER_DIR);
  add(join(process.cwd(), 'src/lib/offerwall/adapters'));
  add('/var/task/src/lib/offerwall/adapters');
  return dirs;
}

const BUNDLED_ADAPTERS = Object.freeze([
  offerwallGgAdapter,
  rewardtymAdapter,
  admantumAdapter,
  ogadsAdapter,
  rapidoreachAdapter,
  offeryAdapter,
  smarterpokerAdapter,
  gemiadAdapter,
  myleadAdapter,
]);

/**
 * Named load paths for partner adapters. A path is imported only when that
 * file exists. Adapter PRs land the file; this list is the registration door.
 */
export const ADAPTER_LOAD_PATHS = Object.freeze([
  'smarterpoker.mjs',
  'offerwallgg.mjs',
  'rewardtym.mjs',
  'admantum.mjs',
  'ogads.mjs',
  'rapidoreach.mjs',
  'offery.mjs',
  'gemiad.mjs',
  'mylead.mjs',
  'bitlabs.mjs',
  'ayet.mjs',
  'cpx.mjs',
  'theoremreach.mjs',
  'adgem.mjs',
  'lootably.mjs',
  'torox.mjs',
  'adgate.mjs',
  'revu.mjs',
  'monlix.mjs',
  'inbrain.mjs',
  'timewall.mjs',
  'primesurveys.mjs',
  'tapresearch.mjs',
]);

/** @type {import('./contract.mjs').OfferwallAdapter[]} */
export const OFFERWALL_ADAPTERS = [];

let loadPromise = null;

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

function adapterFromModule(mod) {
  if (!mod || typeof mod !== 'object') return null;
  if (isOfferwallAdapter(mod.default)) return mod.default;
  if (isOfferwallAdapter(mod.adapter)) return mod.adapter;
  if (isOfferwallAdapter(mod.offerwallAdapter)) return mod.offerwallAdapter;
  if (isOfferwallAdapter(mod)) return mod;
  return null;
}

/** True only for adapter module filenames. README.md and other files stay out. */
export function isAdapterModuleFile(fileName) {
  const name = String(fileName || '');
  if (!ADAPTER_MODULE_FILE.test(name) || SKIP_FILES.has(name)) return false;
  return true;
}

function discoveredAdapterFiles() {
  const names = new Set(ADAPTER_LOAD_PATHS.filter((file) => isAdapterModuleFile(file)));
  for (const dir of adapterSearchDirs()) {
    try {
      for (const file of readdirSync(dir)) {
        if (!isAdapterModuleFile(file)) continue;
        names.add(file);
      }
    } catch {
      // Directory listing can fail in a bundled runtime. Named paths still load.
    }
  }
  return [...names];
}

async function importAdapterFile(fileName) {
  if (!isAdapterModuleFile(fileName)) return null;
  for (const dir of adapterSearchDirs()) {
    const abs = join(dir, fileName);
    if (!existsSync(abs)) continue;
    try {
      return await import(pathToFileURL(abs).href);
    } catch (error) {
      console.warn('[offerwall] adapter file failed to load', fileName, error?.message || error);
    }
  }
  try {
    // Restrict webpack's directory context to adapter modules. A bare
    // `./${fileName}` import matches every file, including README.md.
    return await import(
      /* webpackInclude: /\.mjs$/ */
      /* webpackExclude: /(?:^|[\\/])(?:index|contract|shared)\.mjs$/ */
      `./${fileName}`
    );
  } catch (error) {
    if (ADAPTER_LOAD_PATHS.includes(fileName)) return null;
    console.warn('[offerwall] adapter file failed to load', fileName, error?.message || error);
    return null;
  }
}

async function loadAdapterFiles() {
  for (const adapter of BUNDLED_ADAPTERS) {
    registerOfferwallAdapter(adapter);
  }
  for (const fileName of discoveredAdapterFiles()) {
    if (!isAdapterModuleFile(fileName)) continue;
    const mod = await importAdapterFile(fileName);
    const adapter = adapterFromModule(mod);
    if (adapter) registerOfferwallAdapter(adapter);
  }
  try {
    await registerGemiadWithMicroTaskEngine();
  } catch {
    // Engine registry is optional until the Micro Task Engine lands on main.
  }
  if (OFFERWALL_ADAPTERS.length === 0) {
    console.warn('[offerwall] no adapters registered');
  }
  return OFFERWALL_ADAPTERS;
}

/**
 * Load adapter files that exist on disk and register each valid adapter.
 * Safe to call more than once. Missing files are skipped.
 */
export async function ensureOfferwallAdaptersLoaded() {
  if (!loadPromise) loadPromise = loadAdapterFiles();
  return loadPromise;
}

/** Test helper: forget the load cache so a newly written adapter file can register. */
export function resetOfferwallAdapterLoadForTests() {
  loadPromise = null;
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
 * @returns {Promise<{ offers: import('./contract.mjs').NormalizedOffer[], failures: { provider: string, error: string }[] }>}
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

  const results = await Promise.all(adapters.map((adapter) => isolateProvider(adapter.id, async () => {
    const fetched = await adapter.fetchOffers({ ...ctx, env });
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

  return { offers, failures };
}
