/**
 * Shared Earn Diamonds offer-feed contract.
 *
 * Later provider adapters implement OfferwallAdapter and register in
 * ./index.mjs. The Earn Diamonds UI reads NormalizedOffer rows only, so a
 * new partner is an adapter file plus env keys. Credits still settle through
 * the existing postbacks at /api/offerwall/<id>.
 *
 * Diamond math stays in ../money.mjs: 100 Diamonds per USD, player share
 * OFFERWALL_USER_SHARE (default 1), daily cap OFFERWALL_DAILY_DIAMOND_CAP
 * (default 5000).
 */

import { diamondsFromProviderCurrency, diamondsFromUsd, readShare } from '../money.mjs';

/** @typedef {'surveys'|'games'|'app-installs'|'videos'|'signups'|'shopping'|'quizzes'|'other'} OfferCategoryId */

/**
 * @typedef {Object} OfferCategory
 * @property {OfferCategoryId} id
 * @property {string} label
 */

/**
 * Device or OS the offer can run on. Empty means unrestricted.
 * @typedef {'ios'|'android'|'desktop'|'web'} OfferDevice
 */

/**
 * Normalized offer every adapter must return from fetchOffers / getFallbackTile.
 *
 * @typedef {Object} NormalizedOffer
 * @property {string} id Provider offer id. The feed prefixes it as `${provider}:${id}`.
 * @property {string} provider Adapter id, matching the existing postback provider id.
 * @property {string} title
 * @property {string} description
 * @property {string} image Absolute https URL, or empty.
 * @property {OfferCategoryId} category
 * @property {number} payoutDiamonds Whole Diamonds the player would receive. Must be > 0.
 * @property {number|null} estimatedMinutes Stated by the partner. Null when it stated none.
 * @property {OfferDevice[]} devices
 * @property {boolean} repeatable
 * @property {string} clickUrl Must carry our stable user subid so the postback can credit.
 * @property {'offer'|'wall'} [kind] `wall` is a fallback tile for a survey router with no per-offer API.
 */

/**
 * Context passed into every adapter call. Secrets stay on the server.
 *
 * @typedef {Object} OfferwallAdapterContext
 * @property {string} userId Stable offerwall user id (Supabase auth UUID, lowercase).
 * @property {NodeJS.ProcessEnv|Record<string, string|undefined>} env
 * @property {string} [ip]
 * @property {string} [userAgent]
 * @property {string} [lang]
 * @property {NormalizedOffer|object} [offer] Present for buildClickUrl.
 * @property {object} [query] Present for verifyPostback.
 * @property {object} [body] Present for verifyPostback.
 * @property {string} [requestUrl] Present for verifyPostback.
 * @property {string} [city]
 * @property {string} [country] ISO 3166-1 alpha-2.
 * @property {(reason: string) => void} [onIncomplete] Called when part of the
 *   partner's answer is missing. Offers that are absent then prove nothing.
 */

/**
 * Result of verifyPostback. Credits still go through the existing
 * /api/offerwall/<id> handler and fn_offerwall_settle.
 *
 * @typedef {Object} OfferwallPostbackResult
 * @property {boolean} verified
 * @property {string} [status]
 * @property {string} [userId]
 * @property {string} [transactionId]
 * @property {number} [diamonds]
 */

/**
 * One provider adapter. A partner joins the feed when this object is
 * registered AND every name in requiredEnv is set.
 *
 * @typedef {Object} OfferwallAdapter
 * @property {string} id
 * @property {string} name
 * @property {string[]} requiredEnv Env names that must all be non-empty.
 * @property {(ctx: OfferwallAdapterContext) => Promise<NormalizedOffer[]>} fetchOffers
 * @property {(ctx: OfferwallAdapterContext) => string|Promise<string>} buildClickUrl
 *   Must return a URL that carries ctx.userId (or the provider's documented subid form).
 * @property {(ctx: OfferwallAdapterContext) => OfferwallPostbackResult|Promise<OfferwallPostbackResult>} verifyPostback
 * @property {(ctx: { offerId: string, env: object, fetchImpl?: typeof fetch, signal?: AbortSignal }) => Promise<boolean|null>} [stillListed]
 *   Does the partner still list this one offer? null when it could not tell.
 * @property {(ctx: OfferwallAdapterContext) => NormalizedOffer|null|Promise<NormalizedOffer|null>} getFallbackTile
 *   Survey routers with no per-offer API return one repeatable wall tile. Others return null.
 */

export const OFFER_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'surveys', label: 'Surveys' }),
  Object.freeze({ id: 'games', label: 'Games' }),
  Object.freeze({ id: 'app-installs', label: 'App Installs' }),
  Object.freeze({ id: 'videos', label: 'Videos' }),
  Object.freeze({ id: 'signups', label: 'Sign-ups/Trials' }),
  Object.freeze({ id: 'shopping', label: 'Shopping/Cashback' }),
  Object.freeze({ id: 'quizzes', label: 'Quizzes' }),
  Object.freeze({ id: 'other', label: 'Other' }),
]);

export const OFFER_CATEGORY_IDS = Object.freeze(OFFER_CATEGORIES.map((item) => item.id));

const CATEGORY_SET = new Set(OFFER_CATEGORY_IDS);

const CATEGORY_RULES = [
  ['surveys', /\bsurvey|questionnaire|poll\b/i],
  ['quizzes', /\bquiz|trivia\b/i],
  ['videos', /\bvideo\b(?!\s*(?:poker|game|slot))|watch|ptc|paid.?to.?click/i],
  ['shopping', /\bshop|cashback|purchase|buy|order|checkout|coupon\b/i],
  ['signups', /\bsign.?up|signup|trial|register|registration|subscribe|lead\b/i],
  ['games', /\bgame|cpe|level|casino|puzzle|poker\b/i],
  ['app-installs', /\binstall|cpi|\bapp\b/i],
];

const DEVICE_ALIASES = Object.freeze({
  ios: 'ios',
  iphone: 'ios',
  ipad: 'ios',
  android: 'android',
  desktop: 'desktop',
  windows: 'desktop',
  mac: 'desktop',
  web: 'web',
});

export function isOfferCategoryId(value) {
  return CATEGORY_SET.has(value);
}

export function mapOfferCategory(raw) {
  if (isOfferCategoryId(raw)) return raw;
  const text = Array.isArray(raw) ? raw.join(' ') : String(raw || '');
  if (isOfferCategoryId(text)) return text;
  for (const [id, pattern] of CATEGORY_RULES) {
    if (pattern.test(text)) return id;
  }
  return 'other';
}

/**
 * Normalize multi-step events / goals / milestones onto [{ id, title, payoutDiamonds }].
 */
export function normalizeMilestones(raw, env = process.env, provider = '') {
  const list = Array.isArray(raw) ? raw : [];
  if (!list.length) return [];
  const share = readShare(env, String(provider || ''));
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const title = String(
      item.title ?? item.name ?? item.event_name ?? item.eventName ?? item.goal ?? item.requirement ?? item.description ?? '',
    ).trim();
    if (!title) continue;
    let payoutDiamonds = 0;
    const directDiamonds = Number(item.payoutDiamonds ?? item.diamonds);
    if (Number.isFinite(directDiamonds) && directDiamonds > 0) {
      payoutDiamonds = Math.floor(directDiamonds);
    } else {
      const usdRaw = item.payoutUsd ?? item.payout_usd ?? item.payout ?? item.usd ?? item.amount_usd ?? item.revenue;
      const usdNum = usdRaw !== undefined && usdRaw !== null && usdRaw !== ''
        ? Number(String(usdRaw).replace(/[$,\s]/g, ''))
        : NaN;
      if (Number.isFinite(usdNum) && usdNum > 0) {
        payoutDiamonds = diamondsFromUsd(usdNum, share);
      } else {
        const currRaw = item.reward ?? item.points ?? item.currencyAmount ?? item.virtual_currency;
        if (currRaw !== undefined && currRaw !== null && currRaw !== '') {
          payoutDiamonds = diamondsFromProviderCurrency(currRaw, share);
        }
      }
    }
    const rawId = String(item.id ?? item.event_id ?? item.eventId ?? item.goal_id ?? item.goalId ?? `${i + 1}`).trim();
    out.push({
      ...(rawId ? { id: rawId } : {}),
      title,
      payoutDiamonds: Math.max(0, payoutDiamonds),
      ...(item.optional === true ? { optional: true } : {}),
    });
  }
  return out;
}

/**
 * Minutes the partner stated for this offer, or null when it stated none.
 * Nothing is guessed from the category or the payout: a player reads this
 * number as a fact about the task, so an unknown time stays unknown.
 */
export function statedOfferMinutes(offer) {
  if (!offer || typeof offer !== 'object') return null;
  const candidates = [
    offer.estimatedMinutes,
    offer.estimated_minutes,
    offer.lengthMinutes,
    offer.length_minutes,
    offer.loi,
    offer.LOI,
    offer.minutes,
    offer.duration,
    offer.timeToComplete,
    offer.time_to_complete,
  ];
  for (const candidate of candidates) {
    if (candidate === undefined || candidate === null || candidate === '') continue;
    const n = Number(candidate);
    if (Number.isFinite(n) && n > 0) return Math.max(1, Math.round(n));
  }
  return null;
}

export function categoryLabel(id) {
  return OFFER_CATEGORIES.find((item) => item.id === id)?.label || 'Other';
}

export function normalizeDevices(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(/[,|/]/);
  const devices = [];
  for (const item of list) {
    const key = String(item || '').trim().toLowerCase();
    const mapped = DEVICE_ALIASES[key];
    if (mapped && !devices.includes(mapped)) devices.push(mapped);
  }
  return devices;
}

export function normalizeGeo(raw) {
  const list = Array.isArray(raw) ? raw : String(raw || '').split(/[,|/]/);
  const geo = [];
  for (const item of list) {
    const code = String(item || '').trim().toUpperCase();
    if (code && !geo.includes(code)) geo.push(code);
  }
  return geo;
}

const COUNTRY_ALIASES = Object.freeze({ USA: 'US', UK: 'GB', WORLDWIDE: '*', GLOBAL: '*', ALL: '*', WW: '*' });
// AdMantum and OGAds end a title with the network's own code: "Rextrix - CPE - US,BR,MX".
const TITLE_COUNTRIES = /\bCP[A-Z]\s*-\s*([A-Z]{2}(?:\s*,\s*[A-Z]{2})*)\s*$/;

function countryCodes(raw) {
  const list = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,|/;]/);
  const codes = [];
  for (const item of list) {
    const text = String(item && typeof item === 'object' ? item.code ?? item.iso ?? item.country ?? '?' : item ?? '').trim().toUpperCase();
    if (!text) continue;
    const code = COUNTRY_ALIASES[text] || text;
    // One name we cannot read makes the list incomplete, and an incomplete list hides people it should not.
    if (code !== '*' && !/^[A-Z]{2}$/.test(code)) return [];
    if (!codes.includes(code)) codes.push(code);
  }
  return codes;
}

/**
 * The countries a partner says an offer is open in, from its raw row. `!DE` is a
 * country it excludes. [] when it states none that we can read: unknown, never
 * "nowhere".
 */
export function statedCountries(row) {
  if (!row || typeof row !== 'object') return [];
  const targeting = row.geo_targeting ?? row.geoTargeting ?? {};
  const stated = [
    targeting.allowed_countries, row.countries, row.country, row.offer_countries, row.offer_country, row.country_codes,
    TITLE_COUNTRIES.exec(String(row.name ?? row.offer_title ?? row.title ?? '').trim())?.[1],
  ];
  let allowed = [];
  for (const value of stated) {
    allowed = countryCodes(value);
    if (allowed.length) break;
  }
  const excluded = countryCodes(targeting.excluded_countries ?? row.excluded_countries);
  return [...allowed, ...excluded.filter((code) => code !== '*').map((code) => `!${code}`)];
}

const PLAYER_PLACEHOLDER = /(?:\{\{|\{|\[|%7B%7B|%7B|%5B)\s*USER_ID\s*(?:\}\}|\}|\]|%7D%7D|%7D|%5D)/gi;

/**
 * Puts the player where a partner's link asks for one, brackets included. An adapter that knew one
 * spelling left the brackets of another around the id, and the partner could not credit that player.
 */
export function fillPlayerPlaceholder(link, userId) {
  return String(link || '').replace(PLAYER_PLACEHOLDER, () => userId);
}

/**
 * True when clickUrl carries our user subid in raw, encoded, or hyphen-free form.
 * RapidoReach UIDs strip hyphens; other walls pass the UUID through.
 */
export function clickUrlCarriesUserId(clickUrl, userId) {
  const url = String(clickUrl || '');
  const id = String(userId || '').trim();
  if (!url || !id) return false;
  if (url.includes(id)) return true;
  try {
    if (url.includes(encodeURIComponent(id))) return true;
  } catch {
    // encodeURIComponent throws only on malformed UTF-16; treat as absent.
  }
  const compact = id.replace(/-/g, '');
  return compact.length >= 8 && url.includes(compact);
}

function readPayoutDiamonds(input, env) {
  const direct = Number(input.payoutDiamonds);
  if (Number.isFinite(direct) && direct > 0) return Math.floor(direct);
  const share = readShare(env, String(input.provider || ''));
  const fromUsd = diamondsFromUsd(input.payoutUsd, share);
  if (fromUsd > 0) return fromUsd;
  return 0;
}

/**
 * Coerce a raw adapter row onto NormalizedOffer. Returns null when the row
 * cannot credit: missing id/provider/title/clickUrl, or payout missing/zero.
 *
 * @param {object} input
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 * @returns {NormalizedOffer|null}
 */
export function normalizeOffer(input, env = process.env) {
  if (!input || typeof input !== 'object') return null;
  const provider = String(input.provider || '').trim();
  const rawId = String(input.id || '').trim();
  const title = String(input.title || '').trim();
  const clickUrl = String(input.clickUrl || '').trim();
  if (!provider || !rawId || !title || !clickUrl) return null;

  const payoutDiamonds = readPayoutDiamonds(input, env);
  if (!Number.isFinite(payoutDiamonds) || payoutDiamonds <= 0) return null;

  let category = mapOfferCategory(input.category || input.categoryText || `${title} ${input.description || ''}`);
  const milestones = normalizeMilestones(
    input.milestones || input.events || input.offer_events || input.goals,
    env,
    provider,
  );
  // Apply to cached rows as well as the next provider import. Deal levels
  // are advertiser milestones, not levels in an installed game.
  const instruction = [input.description, input.requirements, ...milestones.map(m => m.title)].join(' ');
  if (/\b(?:qualifying deal|deal completion)\b/i.test(instruction) ||
      (category === 'games' && /\bgift\s*card\b/i.test(title) && /\bregister\b/i.test(instruction))) {
    category = 'signups';
    milestones.sort((a, b) => Number(/^register\b/i.test(b.title)) - Number(/^register\b/i.test(a.title)));
  } else if (category === 'videos' && /\bopen the app\b/i.test(instruction) && !/\bwatch\b/i.test(instruction)) {
    category = 'app-installs';
  } else if (category === 'signups' && /\b(?:complete|finish|answer) (?:a |the |a short )?survey\b/i.test(instruction)) {
    category = 'surveys';
  }
  const estimatedMinutes = statedOfferMinutes(input);
  const id = rawId.startsWith(`${provider}:`) ? rawId : `${provider}:${rawId}`;

  const normalized = {
    id,
    provider,
    title,
    description: String(input.description || '').trim(),
    image: String(input.image || '').trim(),
    category,
    payoutDiamonds,
    estimatedMinutes,
    devices: normalizeDevices(input.devices),
    geo: input.geo === undefined || input.geo === null ? statedCountries(input) : normalizeGeo(input.geo),
    repeatable: Boolean(input.repeatable),
    clickUrl,
    kind: input.kind === 'wall' ? 'wall' : 'offer',
  };
  if (milestones.length > 0) normalized.milestones = milestones;
  if (input.partnerImage) normalized.partnerImage = String(input.partnerImage).trim();
  if (input.featured === true) normalized.featured = true;
  if (input.recommended === true) normalized.recommended = true;
  if (input.matchReason) normalized.matchReason = String(input.matchReason).trim();
  if (input.rating !== undefined && input.rating !== null) normalized.rating = input.rating;
  if (input.conversion !== undefined && input.conversion !== null) normalized.conversion = input.conversion;
  if (input.epc !== undefined && input.epc !== null) normalized.epc = input.epc;
  if (input.payoutUsd !== undefined && input.payoutUsd !== null) normalized.payoutUsd = input.payoutUsd;
  if (input.requirements) normalized.requirements = String(input.requirements).trim();
  if (Array.isArray(input.events) && input.events.length > 0) normalized.events = input.events;
  if (input.externalOfferId) normalized.externalOfferId = String(input.externalOfferId).trim();
  if (input.multiStep === true) normalized.multiStep = true;
  if (input.offer_type) normalized.offer_type = String(input.offer_type).trim();
  if (input.createdAt || input.created_at) normalized.createdAt = String(input.createdAt || input.created_at);
  const rawExpiresAt = input.expiresAt ?? input.expires_at ?? input.endsAt ?? input.ends_at
    ?? input.metadata?.expiresAt ?? input.metadata?.expires_at;
  if (rawExpiresAt) {
    const parsedExpiry = Date.parse(String(rawExpiresAt));
    if (Number.isFinite(parsedExpiry)) normalized.expiresAt = new Date(parsedExpiry).toISOString();
  }
  if (input.successRate !== undefined && input.successRate !== null) normalized.successRate = input.successRate;
  const appleAppId = String(input.appleAppId || input.apple_app_id || input.iosAppId || '').trim();
  if (/^\d{5,}$/.test(appleAppId)) normalized.appleAppId = appleAppId;
  const androidPackage = String(input.androidPackage || input.android_package || input.packageName || input.package_name || '').trim();
  if (/^[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+$/i.test(androidPackage)) normalized.androidPackage = androidPackage.toLowerCase();
  const storeUrl = String(input.storeUrl || input.store_url || '').trim();
  if (storeUrl) normalized.storeUrl = storeUrl;
  const campaignId = String(input.originalCampaignId || input.campaign_id || input.campaignId || input.external_offer_id || input.externalOfferId || '').trim();
  if (campaignId) normalized.originalCampaignId = campaignId;
  return normalized;
}

/** Drop rows whose payout is missing, unreadable, or zero. */
export function dropUnpaidOffers(offers, env = process.env) {
  const kept = [];
  for (const offer of Array.isArray(offers) ? offers : []) {
    const normalized = offer && offer.payoutDiamonds > 0 && offer.clickUrl
      ? offer
      : normalizeOffer(offer, env);
    if (normalized && normalized.payoutDiamonds > 0) kept.push(normalized);
  }
  return kept;
}

export function dedupeKey(title) {
  return String(title || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Keep the highest payoutDiamonds when two providers list the same offer.
 * Wall tiles stay unique by id so two survey routers both remain visible.
 *
 * @param {NormalizedOffer[]} offers
 * @returns {NormalizedOffer[]}
 */
export function dedupeOffersByHighestPayout(offers) {
  const best = new Map();
  for (const offer of Array.isArray(offers) ? offers : []) {
    if (!offer) continue;
    let key = '';
    if (offer.kind === 'wall') {
      key = offer.id;
    } else if (offer.category === 'surveys' && offer.provider !== 'smarterpoker' && offer.provider !== 'smarter') {
      key = offer.id || dedupeKey(offer.title);
    } else {
      const baseTitle = dedupeKey(offer.title) || offer.id;
      const devices = Array.isArray(offer.devices) ? offer.devices : [];
      const osKey = devices.length === 1 ? `:${String(devices[0]).toLowerCase()}` : '';
      key = baseTitle ? `${baseTitle}${osKey}` : '';
    }
    if (!key) continue;
    const current = best.get(key);
    if (!current || offer.payoutDiamonds > current.payoutDiamonds) best.set(key, offer);
  }
  return [...best.values()];
}

export function flagOn(value) {
  return /^(1|true|yes|on)$/i.test(String(value || '').trim());
}

export function envReady(env, names) {
  return (Array.isArray(names) ? names : []).every(
    (name) => typeof env?.[name] === 'string' && env[name].trim() !== '',
  );
}

export function providerEnabledFlagName(providerId) {
  return `${String(providerId || '').toUpperCase().replace(/-/g, '_')}_ENABLED`;
}

/**
 * A provider is registered for the feed when its adapter exists and every
 * required env key is present. Optional `<PROVIDER>_ENABLED` hides a
 * configured partner when set to an off value. RapidoReach stays off unless
 * RAPIDOREACH_ENABLED is on, matching the Earn Diamonds hide rule. GemiAd
 * stays off unless GEMIAD_ENABLED is on.
 *
 * @param {OfferwallAdapter} adapter
 * @param {NodeJS.ProcessEnv|Record<string, string|undefined>} [env]
 */
export function adapterEnabled(adapter, env = process.env) {
  if (!adapter || typeof adapter.id !== 'string' || !adapter.id) return false;
  if (!envReady(env, adapter.requiredEnv)) return false;
  const flagName = providerEnabledFlagName(adapter.id);
  const flag = env?.[flagName];
  if (
    adapter.id === 'rapidoreach'
    || adapter.id === 'gemiad'
    || adapter.id === 'mylead'
    || adapter.id === 'cpx'
    || adapter.id === 'torox'
    || adapter.id === 'primesurveys'
    || adapter.id === 'bradium'
    || adapter.id === 'perkox'
  ) return flagOn(flag);
  if (flag !== undefined && String(flag).trim() !== '' && !flagOn(flag)) return false;
  return true;
}

/**
 * Run one provider without letting its failure empty the rest of the feed.
 *
 * @template T
 * @param {string} providerId
 * @param {() => Promise<T>} work
 * @returns {Promise<{ provider: string, ok: boolean, value: T|null, error: string|null }>}
 */
export async function isolateProvider(providerId, work) {
  try {
    const value = await work();
    return { provider: providerId, ok: true, value, error: null };
  } catch (error) {
    return {
      provider: providerId,
      ok: false,
      value: null,
      error: error?.message ? String(error.message) : 'provider_failed',
    };
  }
}

/**
 * True when value looks like an OfferwallAdapter. Used by the stub registry.
 * @param {unknown} value
 * @returns {value is OfferwallAdapter}
 */
export function isOfferwallAdapter(value) {
  if (!value || typeof value !== 'object') return false;
  const adapter = /** @type {OfferwallAdapter} */ (value);
  return (
    typeof adapter.id === 'string'
    && adapter.id.trim() !== ''
    && typeof adapter.name === 'string'
    && Array.isArray(adapter.requiredEnv)
    && typeof adapter.fetchOffers === 'function'
    && typeof adapter.buildClickUrl === 'function'
    && typeof adapter.verifyPostback === 'function'
    && typeof adapter.getFallbackTile === 'function'
  );
}
