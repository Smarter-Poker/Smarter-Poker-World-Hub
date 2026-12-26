/**
 * Micro Task provider registry.
 *
 * Adding a partner is an adapter file that follows the #4578 contract, the
 * env secrets named here, and the enabled flag. The daily sync reads this
 * list, so a partner missing from it never stocks the catalog.
 */

import { adapterEnabled, envReady, flagOn, providerEnabledFlagName } from '../adapters/contract.mjs';

export const CATALOG_SYNC_USER_ID = 'a0000000-0000-4000-8000-00000000e001';
export const CATALOG_SYNC_USER_AGENT = 'SmarterPokerMicroTaskEngine/1.0';
export const CATALOG_SYNC_IP = '8.8.8.8';
/** The country the catalog is asked for from, and the only one it serves. */
export const CATALOG_COUNTRY = 'US';
export const DIAMONDS_PER_USD = 100;

/**
 * @typedef {Object} MicroTaskProvider
 * @property {string} id
 * @property {string} name
 * @property {string} adapter Path of the adapter module under adapters/.
 * @property {string[]} credentialEnv
 * @property {string} postbackSecretEnv
 * @property {number} currencyRate Diamonds per USD.
 * @property {boolean} [wallOnly] The partner has a hosted wall and no per-offer
 *   API, so a sync has nothing to list and zero offers is not a fault.
 * @property {boolean} [perPlayer] Every link belongs to one player, so the
 *   offers are asked for with each feed and never stored for everyone.
 * @property {boolean} [defaultOff] RapidoReach stays off unless its flag is on.
 */

/** @type {MicroTaskProvider[]} */
export const MICRO_TASK_PROVIDERS = [
  Object.freeze({
    id: 'ogads',
    name: 'OGAds',
    adapter: 'ogads.mjs',
    credentialEnv: Object.freeze(['OGADS_API_KEY', 'OGADS_AFFILIATE_ID', 'OGADS_API_ENDPOINT']),
    postbackSecretEnv: 'OGADS_API_KEY',
    currencyRate: DIAMONDS_PER_USD,
  }),
  Object.freeze({
    id: 'offerwallgg',
    name: 'Offerwall.GG',
    adapter: 'offerwallgg.mjs',
    credentialEnv: Object.freeze(['OFFERWALLGG_PUBLIC_KEY', 'OFFERWALLGG_SECRET_KEY', 'OFFERWALLGG_PLACEMENT_ID']),
    postbackSecretEnv: 'OFFERWALLGG_SECRET_KEY',
    currencyRate: DIAMONDS_PER_USD,
  }),
  Object.freeze({
    id: 'rewardtym',
    name: 'RewardTym',
    adapter: 'rewardtym.mjs',
    credentialEnv: Object.freeze(['REWARDTYM_PARTNER_ID', 'REWARDTYM_WEBHOOK_SECRET']),
    postbackSecretEnv: 'REWARDTYM_WEBHOOK_SECRET',
    currencyRate: DIAMONDS_PER_USD,
    wallOnly: true,
  }),
  Object.freeze({
    id: 'admantum',
    name: 'AdMantum',
    adapter: 'admantum.mjs',
    credentialEnv: Object.freeze(['ADMANTUM_APP_ID', 'ADMANTUM_SECRET_KEY']),
    postbackSecretEnv: 'ADMANTUM_SECRET_KEY',
    currencyRate: DIAMONDS_PER_USD,
  }),
  Object.freeze({
    id: 'rapidoreach',
    name: 'RapidoReach',
    adapter: 'rapidoreach.mjs',
    credentialEnv: Object.freeze(['RAPIDOREACH_APP_ID', 'RAPIDOREACH_APP_KEY', 'RAPIDOREACH_SECRET']),
    postbackSecretEnv: 'RAPIDOREACH_SECRET',
    currencyRate: DIAMONDS_PER_USD,
    perPlayer: true,
    defaultOff: true,
  }),
  Object.freeze({
    id: 'offery',
    name: 'Offery',
    adapter: 'offery.mjs',
    credentialEnv: Object.freeze(['OFFERY_API_KEY', 'OFFERY_SECRET_KEY']),
    postbackSecretEnv: 'OFFERY_SECRET_KEY',
    currencyRate: DIAMONDS_PER_USD,
  }),
  Object.freeze({
    id: 'bitlabs',
    name: 'BitLabs',
    adapter: 'bitlabs.mjs',
    credentialEnv: Object.freeze(['BITLABS_API_TOKEN', 'BITLABS_APP_SECRET']),
    postbackSecretEnv: 'BITLABS_APP_SECRET',
    currencyRate: DIAMONDS_PER_USD,
    perPlayer: true,
  }),
  Object.freeze({
    id: 'cpx',
    name: 'CPX Research',
    adapter: 'cpx.mjs',
    credentialEnv: Object.freeze(['CPX_APP_ID', 'CPX_SECURE_HASH']),
    postbackSecretEnv: 'CPX_SECURE_HASH',
    currencyRate: DIAMONDS_PER_USD,
    perPlayer: true,
  }),
  Object.freeze({
    id: 'mylead',
    name: 'MyLead',
    adapter: 'mylead.mjs',
    credentialEnv: Object.freeze(['MYLEAD_API_TOKEN']),
    postbackSecretEnv: 'MYLEAD_POSTBACK_SECRET',
    currencyRate: DIAMONDS_PER_USD,
    defaultOff: true,
  }),
  Object.freeze({
    id: 'gemiad',
    name: 'GemiAd',
    adapter: 'gemiad.mjs',
    credentialEnv: Object.freeze(['GEMIAD_API_KEY', 'GEMIAD_SECRET_KEY', 'GEMIAD_PLACEMENT_ID']),
    postbackSecretEnv: 'GEMIAD_SECRET_KEY',
    currencyRate: DIAMONDS_PER_USD,
    defaultOff: true,
  }),
];

export function getMicroTaskProvider(id) {
  return MICRO_TASK_PROVIDERS.find((provider) => provider.id === id) || null;
}

export function providerEnabled(provider, env = process.env) {
  if (!provider) return false;
  if (!envReady(env, provider.credentialEnv)) return false;
  const flagName = providerEnabledFlagName(provider.id);
  const flag = env?.[flagName];
  if (provider.id === 'rapidoreach' || provider.defaultOff) return flagOn(flag);
  if (flag !== undefined && String(flag).trim() !== '' && !flagOn(flag)) return false;
  return true;
}

export function adapterShapeEnabled(adapter, env = process.env) {
  return adapterEnabled(adapter, env);
}
