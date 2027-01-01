/**
 * Earn Diamonds v5 feed intelligence. Pure, dependency free helpers used by
 * GET /api/offerwall/feed, /api/offerwall/launch and the admin console.
 *
 * Nothing here invents data: a flag is set only from a real diff or a real
 * timestamp, and every helper degrades to "no flag" when its input is absent.
 */

const DASH_SPLIT = /\s+[-\u2013\u2014|]\s+/;

const ENTITY_MAP = Object.freeze({
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  hellip: '...',
});

/** Decode the HTML entities partners leak into titles. */
export function decodeHtmlEntities(text) {
  return String(text ?? '')
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => safeCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_m, dec) => safeCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (match, name) => (
      Object.prototype.hasOwnProperty.call(ENTITY_MAP, name.toLowerCase())
        ? ENTITY_MAP[name.toLowerCase()]
        : match
    ));
}

function safeCodePoint(code) {
  if (!Number.isFinite(code) || code < 32 || code > 0x10ffff) return ' ';
  try {
    return String.fromCodePoint(code);
  } catch {
    return ' ';
  }
}

const TAG_WORDS = [
  'android', 'ios', 'iphone', 'ipad', 'cpi', 'cpa', 'cpe', 'cpl', 'cps', 'cpc', 'ppi',
  'free', 'only', 'incent', 'incentive', 'mobile', 'global', 'worldwide', 'ww', 'row',
  'us', 'usa', 'ca', 'gb', 'uk', 'eu', 'au', 'de', 'fr', 'es', 'it', 'mx', 'br',
  'tier', 'new', 'users', 'user',
];
const TAG_WORD_SET = new Set(TAG_WORDS);

function isTagOnlySegment(segment) {
  const words = String(segment || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length === 0) return true;
  return words.every((word) => TAG_WORD_SET.has(word) || /^t[1-3]$/.test(word));
}

/**
 * Deterministically strip raw affiliate suffixes and bracket tags:
 * "Raid - ANDROID - CPI - US" -> "Raid", "Game [iOS ONLY]" -> "Game".
 * Never returns an empty string when the input had text.
 */
export function cleanOfferCopy(raw) {
  const original = decodeHtmlEntities(raw).replace(/\s+/g, ' ').trim();
  if (!original) return '';
  let text = original.replace(/[\[(]([^\])]*)[\])]/g, (match, inner) => (
    isTagOnlySegment(inner) ? ' ' : match
  ));
  text = text.replace(/\s+/g, ' ').trim();
  const parts = text.split(DASH_SPLIT);
  while (parts.length > 1 && isTagOnlySegment(parts[parts.length - 1])) parts.pop();
  text = parts.join(' - ').replace(/\s+/g, ' ').replace(/[\s\-\u2013\u2014|:]+$/g, '').trim();
  return text || original;
}

/** Applies cleanOfferCopy to title and description of an offer. */
export function scrubOfferCopy(offer) {
  if (!offer || typeof offer !== 'object') return offer;
  const title = cleanOfferCopy(offer.title);
  const description = cleanOfferCopy(offer.description);
  if (title === offer.title && description === offer.description) return offer;
  return { ...offer, title: title || offer.title, description };
}

// ---------------------------------------------------------------------------
// Geo buckets
// ---------------------------------------------------------------------------

export const GEO_BUCKETS = Object.freeze(['US', 'CA', 'GB', 'EU', 'ROW']);
export const DEFAULT_GEO_BUCKET = 'US';

const EU_COUNTRIES = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT',
  'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
]);
const WORLDWIDE = new Set(['WW', 'ALL', 'GLOBAL', 'WORLDWIDE', '*']);

export function geoBucketOf(countryCode) {
  const code = String(countryCode || '').trim().toUpperCase();
  if (!code) return DEFAULT_GEO_BUCKET;
  if (code === 'US' || code === 'USA') return 'US';
  if (code === 'CA') return 'CA';
  if (code === 'GB' || code === 'UK') return 'GB';
  if (EU_COUNTRIES.has(code)) return 'EU';
  return 'ROW';
}

export function normalizeGeoBucket(raw) {
  const value = String(raw || '').trim().toUpperCase();
  return GEO_BUCKETS.includes(value) ? value : '';
}

export function normalizeGeoList(list) {
  const out = [];
  for (const item of Array.isArray(list) ? list : []) {
    const code = String(item || '').trim().toUpperCase();
    if (code && !out.includes(code)) out.push(code);
  }
  return out;
}

/** An offer with no geo list is treated as unrestricted. `!US` is an excluded country. */
export function offerMatchesGeoBucket(offer, bucket = DEFAULT_GEO_BUCKET) {
  const wanted = normalizeGeoBucket(bucket) || DEFAULT_GEO_BUCKET;
  const stated = normalizeGeoList(offer?.geo);
  if (stated.some((code) => code === `!${wanted}`)) return false;
  const geo = stated.filter((code) => !code.startsWith('!'));
  if (geo.length === 0) return true;
  if (geo.some((code) => WORLDWIDE.has(code))) return true;
  return geo.some((code) => geoBucketOf(code) === wanted);
}

/**
 * Is this offer open in this very country, by what the partner stated? `!DE` is
 * a country it excluded. An unknown country, or an offer that states none, is
 * never a reason to hide.
 */
export function offerOpenIn(offer, country) {
  const code = String(country || '').trim().toUpperCase();
  const here = code === 'UK' ? 'GB' : code;
  const stated = normalizeGeoList(offer?.geo).map((item) => (item === 'UK' ? 'GB' : item));
  if (!here || stated.length === 0) return true;
  if (stated.includes(`!${here}`)) return false;
  const open = stated.filter((item) => !item.startsWith('!'));
  return open.length === 0 || open.includes(here) || open.some((item) => WORLDWIDE.has(item));
}

export function filterOffersByGeo(offers, bucket = DEFAULT_GEO_BUCKET) {
  return (Array.isArray(offers) ? offers : []).filter((offer) => offerMatchesGeoBucket(offer, bucket));
}

// ---------------------------------------------------------------------------
// Real "Payout Boosted" and "Ending Soon" flags
// ---------------------------------------------------------------------------

export const ENDING_SOON_WINDOW_MS = 24 * 60 * 60 * 1000;

function offerRef(offer) {
  const provider = String(offer?.provider || '').trim();
  const raw = String(offer?.offerId || offer?.offer_id || offer?.id || '').trim();
  const id = provider && raw.startsWith(`${provider}:`) ? raw.slice(provider.length + 1) : raw;
  return { provider, id };
}

/**
 * Highest payout this player was previously shown for each offer, taken from
 * their own click and start history (listed_diamonds, falling back to diamonds).
 */
export function priorListedPayouts(activityRows = []) {
  const prior = new Map();
  for (const row of Array.isArray(activityRows) ? activityRows : []) {
    if (row?.event !== 'click' && row?.event !== 'start') continue;
    const provider = String(row?.provider || '').trim();
    const rawId = String(row?.offer_id || row?.offerId || '').trim();
    const id = provider && rawId.startsWith(`${provider}:`) ? rawId.slice(provider.length + 1) : rawId;
    const amount = Number(row?.listed_diamonds ?? row?.listedDiamonds ?? row?.diamonds);
    if (!provider || !id || !Number.isFinite(amount) || amount <= 0) continue;
    const key = `${provider}:${id}`;
    prior.set(key, Math.max(prior.get(key) || 0, Math.trunc(amount)));
  }
  return prior;
}

export function expiryMsOf(offer) {
  const raw = offer?.expiresAt ?? offer?.expires_at ?? offer?.endsAt ?? offer?.ends_at;
  const time = raw ? Date.parse(raw) : NaN;
  return Number.isFinite(time) ? time : null;
}

/**
 * payoutBoosted: current payout is strictly above the payout stored before.
 * endingSoon: a real expiry timestamp lies within the next 24 hours.
 */
export function computeOfferSignals(offer, { priorPayouts = new Map(), now = Date.now() } = {}) {
  const { provider, id } = offerRef(offer);
  const current = Number(offer?.payoutDiamonds ?? offer?.payout_diamonds);
  const previous = priorPayouts.get(`${provider}:${id}`)
    ?? Number(offer?.previousPayoutDiamonds ?? offer?.previous_payout_diamonds);
  const payoutBoosted = Number.isFinite(current) && Number.isFinite(previous) && previous > 0 && current > previous;
  const expiry = expiryMsOf(offer);
  const endingSoon = expiry !== null && expiry > now && expiry - now <= ENDING_SOON_WINDOW_MS;
  return { payoutBoosted, endingSoon, previousPayoutDiamonds: payoutBoosted ? previous : null };
}

export const BOOST_WINDOW_MS = 72 * 60 * 60 * 1000;

/**
 * What the catalog stores about a payout change. A rise is remembered with the
 * payout it rose from, and is dropped after 72 hours or once the rise is gone.
 */
export function payoutBoostColumns(existing, payoutDiamonds, now = Date.now()) {
  const none = { previous_payout_diamonds: null, payout_boosted_at: null };
  const before = Number(existing?.payout_diamonds);
  const next = Number(payoutDiamonds);
  if (!(before > 0) || !(next > 0)) return none;
  if (next > before) return { previous_payout_diamonds: before, payout_boosted_at: new Date(now).toISOString() };
  const from = Number(existing.previous_payout_diamonds);
  const at = Date.parse(existing.payout_boosted_at || '');
  if (from > 0 && next > from && now - at < BOOST_WINDOW_MS) {
    return { previous_payout_diamonds: from, payout_boosted_at: existing.payout_boosted_at };
  }
  return none;
}

// ---------------------------------------------------------------------------
// Cross-partner duplicate install guard
// ---------------------------------------------------------------------------

/** Lowercased alphanumeric app name with store and platform noise removed. */
export function normalizeAppKey(title) {
  const clean = cleanOfferCopy(title).toLowerCase();
  return clean
    .replace(/\b(android|ios|iphone|ipad|app|game|install|play|download|the)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, '')
    .trim();
}

const BUNDLE_RE = /(?:id(\d{6,})|[?&]id=([a-z0-9_.]+)|\/app\/[^/]*\/id(\d{6,}))/i;

export function bundleIdOf(offer) {
  const explicit = String(offer?.bundleId || offer?.bundle_id || '').trim().toLowerCase();
  if (explicit) return explicit;
  const url = String(offer?.storeUrl || offer?.clickUrl || offer?.tracking_url || '');
  const match = BUNDLE_RE.exec(url);
  const found = match && (match[1] || match[2] || match[3]);
  return found ? String(found).toLowerCase() : '';
}

/** Marks offers whose app the player already launched or finished at any partner. */
export function markPreviouslyInstalled(offers, activityRows = []) {
  const names = new Set();
  const bundles = new Set();
  const own = new Set();
  for (const row of Array.isArray(activityRows) ? activityRows : []) {
    if (!['click', 'start', 'credit', 'completion', 'payout'].includes(row?.event)) continue;
    const key = normalizeAppKey(row?.title);
    if (key.length >= 4) names.add(key);
    const bundle = bundleIdOf(row);
    if (bundle) bundles.add(bundle);
    const provider = String(row?.provider || '').trim();
    const rawId = String(row?.offer_id || '').trim();
    if (provider && rawId) own.add(`${provider}:${rawId.startsWith(`${provider}:`) ? rawId.slice(provider.length + 1) : rawId}`);
  }
  return (Array.isArray(offers) ? offers : []).map((offer) => {
    // Two surveys share a name without being the same thing.
    if (!offer || offer.kind === 'wall' || offer.repeatable || offer.category === 'surveys') return offer;
    const key = normalizeAppKey(offer.title);
    const bundle = bundleIdOf(offer);
    const { provider, id } = offerRef(offer);
    const matchesName = key.length >= 4 && names.has(key);
    const matchesBundle = Boolean(bundle) && bundles.has(bundle);
    const sameOfferOtherPartner = (matchesName || matchesBundle) && !own.has(`${provider}:${id}`);
    const sameOffer = own.has(`${provider}:${id}`) && (offer.inProgress || offer.completed);
    if (sameOfferOtherPartner || sameOffer) return { ...offer, previouslyInstalled: true };
    return offer;
  });
}

// ---------------------------------------------------------------------------
// Personalised "For You" ranking
// ---------------------------------------------------------------------------

function completedCategoryCounts(activityRows) {
  const counts = new Map();
  for (const row of Array.isArray(activityRows) ? activityRows : []) {
    if (row?.event !== 'credit' && row?.event !== 'completion') continue;
    const category = String(row?.category || '').trim();
    if (category) counts.set(category, (counts.get(category) || 0) + 1);
  }
  return counts;
}

function medianCompletedMinutes(activityRows) {
  const minutes = [];
  for (const row of Array.isArray(activityRows) ? activityRows : []) {
    if (row?.event !== 'credit' && row?.event !== 'completion') continue;
    const value = Number(row?.claimed_minutes ?? row?.claimedMinutes);
    if (Number.isFinite(value) && value > 0) minutes.push(value);
  }
  if (!minutes.length) return null;
  minutes.sort((a, b) => a - b);
  return minutes[Math.floor(minutes.length / 2)];
}

export function forYouScoreOf(offer, { surveyRow = null, activityRows = [], counts = null, medianMinutes = undefined, device = '' } = {}) {
  const categoryCounts = counts || completedCategoryCounts(activityRows);
  const median = medianMinutes === undefined ? medianCompletedMinutes(activityRows) : medianMinutes;
  let score = 0;
  const done = categoryCounts.get(offer?.category) || 0;
  score += Math.min(done, 5) * 20;
  const answers = surveyRow && typeof surveyRow.answers === 'object' && surveyRow.answers ? surveyRow.answers : {};
  const interests = JSON.stringify(answers).toLowerCase();
  const category = String(offer?.category || '').toLowerCase();
  if (category && category !== 'other' && interests.includes(category.replace(/-/g, ' ').slice(0, 5))) score += 25;
  if (category === 'surveys' && Object.keys(answers).length > 0) score += 15;
  const minutes = Number(offer?.estimatedMinutes);
  if (median && Number.isFinite(minutes) && minutes > 0) {
    const gap = Math.abs(minutes - median) / Math.max(median, 1);
    score += Math.max(0, 20 - gap * 20);
  }
  const phone = String(surveyRow?.phone_os || device || '').toLowerCase();
  const devices = Array.isArray(offer?.devices) ? offer.devices.map((d) => String(d).toLowerCase()) : [];
  if (phone && devices.length === 1 && devices[0] === phone) score += 10;
  score += Math.min(10, (Number(offer?.payoutDiamonds) || 0) / 200);
  return Math.round(score * 10) / 10;
}

export function applyForYouRanking(offers, context = {}) {
  const activityRows = context.activityRows || [];
  const counts = completedCategoryCounts(activityRows);
  const medianMinutes = medianCompletedMinutes(activityRows);
  return (Array.isArray(offers) ? offers : [])
    .map((offer) => (offer ? { ...offer, forYouScore: forYouScoreOf(offer, { ...context, counts, medianMinutes }) } : offer))
    .sort((a, b) => (b?.forYouScore || 0) - (a?.forYouScore || 0)
      || (Number(b?.payoutDiamonds) || 0) - (Number(a?.payoutDiamonds) || 0));
}

// ---------------------------------------------------------------------------
// Dead link auto-quarantine
// ---------------------------------------------------------------------------

export const LAUNCH_FAILED_REASON = 'launch_failed';
export const UNPAID_CLAIMS_REASON = 'unpaid_claims';
/** Set on an expired row when the partner itself stopped listing the task. */
export const PARTNER_ENDED_REASON = 'partner_ended';
export const MISSING_CLAIM_QUARANTINE_THRESHOLD = 5;

/**
 * Hide a catalog offer whose partner link is dead. Only a live, unhidden row
 * is touched, so an operator decision is never overwritten.
 */
export async function quarantineOffer(supabase, { provider, offerId, reason = LAUNCH_FAILED_REASON, now = new Date() } = {}) {
  const prov = String(provider || '').trim().toLowerCase();
  const raw = String(offerId || '').trim();
  const id = prov && raw.startsWith(`${prov}:`) ? raw : `${prov}:${raw}`;
  if (!supabase || typeof supabase.from !== 'function' || !prov || !raw) return { ok: false, skipped: true };
  try {
    const { error } = await supabase
      .from('micro_task_offers')
      .update({ status: 'hidden', featured: false, hidden_reason: reason, updated_at: now.toISOString() })
      .eq('id', id)
      .is('hidden_reason', null);
    return error ? { ok: false, error: error.message } : { ok: true, id };
  } catch (error) {
    return { ok: false, error: error?.message || 'quarantine_failed' };
  }
}

// ---------------------------------------------------------------------------
// Click id attribution receipts
// ---------------------------------------------------------------------------

const RECEIPT_PREFIX = 'clk_';

export function detectDeviceOs(userAgent = '') {
  const ua = String(userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (ua) return 'desktop';
  return 'unknown';
}

export function newClickId(random = Math.random, now = Date.now) {
  return `${now().toString(36)}${Math.floor(random() * 36 ** 6).toString(36).padStart(6, '0')}`;
}

/**
 * Receipt stored in the click row's transaction_id: clk_<id>.<os>[.<opens>] (launched_at is the row
 * time). `opens` is how the page was told to open the task: store, tab or frame.
 */
export function buildClickReceipt({ clickId, deviceOs = 'unknown', opens = '' } = {}) {
  const id = String(clickId || '').replace(/[^a-z0-9]/gi, '').toLowerCase();
  if (!id) return '';
  return `${RECEIPT_PREFIX}${id}.${String(deviceOs || 'unknown').replace(/[^a-z]/gi, '').toLowerCase() || 'unknown'}${opens ? `.${opens}` : ''}`;
}

export function parseClickReceipt(row) {
  const tx = String(row?.transaction_id || row?.transactionId || '');
  if (!tx.startsWith(RECEIPT_PREFIX)) return null;
  const [id, os, opens] = tx.slice(RECEIPT_PREFIX.length).split('.');
  if (!id) return null;
  return {
    click_id: id,
    device_os: os || 'unknown',
    launched_at: row?.created_at || row?.launched_at || null,
    provider: row?.provider || '',
    offer_id: row?.offer_id || '',
    ...(opens ? { opens } : {}),
  };
}

// ---------------------------------------------------------------------------
// Base catalog cache (stale while revalidate) merged with a per-user overlay
// ---------------------------------------------------------------------------

export const BASE_CATALOG_TTL_MS = 60 * 1000;

export function createBaseCatalogCache({ ttlMs = BASE_CATALOG_TTL_MS, now = Date.now } = {}) {
  let value = null;
  let loadedAt = 0;
  let inflight = null;

  async function refresh(loader) {
    if (!inflight) {
      inflight = Promise.resolve()
        .then(loader)
        .then((rows) => {
          value = Array.isArray(rows) ? rows : [];
          loadedAt = now();
          return value;
        })
        .finally(() => {
          inflight = null;
        });
    }
    return inflight;
  }

  return {
    /** Fresh value is returned at once, a stale one is returned while a refresh runs. */
    async get(loader) {
      if (value && now() - loadedAt < ttlMs) return value;
      if (value) {
        refresh(loader).catch(() => {});
        return value;
      }
      return refresh(loader);
    },
    clear() {
      value = null;
      loadedAt = 0;
    },
    peek() {
      return value;
    },
  };
}

export const baseCatalogCache = createBaseCatalogCache();
export const ratingRowsCache = createBaseCatalogCache();
export const outcomeRowsCache = createBaseCatalogCache();

const sharedFeedCacheClearers = new Set();

export function registerSharedFeedCacheClearer(fn) {
  if (typeof fn === 'function') sharedFeedCacheClearers.add(fn);
}

export function clearBaseCatalogCache() {
  baseCatalogCache.clear();
}

export function clearSharedFeedCaches() {
  baseCatalogCache.clear();
  ratingRowsCache.clear();
  outcomeRowsCache.clear();
  for (const clearFn of sharedFeedCacheClearers) {
    try {
      clearFn();
    } catch {
      // Never let one cache callback block clearing the rest.
    }
  }
}

// ---------------------------------------------------------------------------
// Quick filter pill counts and admin margin guardrail
// ---------------------------------------------------------------------------

export function consolationMarginFlag({ consolationDiamonds = 0, creditedDiamonds = 0, threshold = 0.2 } = {}) {
  const total = Number(consolationDiamonds) + Number(creditedDiamonds);
  const ratio = total > 0 ? Number(consolationDiamonds) / total : 0;
  return { ratio: Math.round(ratio * 1000) / 1000, flagged: ratio > threshold, threshold };
}

/** Partner leaderboard rows: EPM (diamonds per 1000 starts) and conversion. */
export function buildPartnerLeaderboard(activityRows = []) {
  const stats = new Map();
  for (const row of Array.isArray(activityRows) ? activityRows : []) {
    const provider = String(row?.provider || '').trim();
    if (!provider) continue;
    const entry = stats.get(provider) || { provider, starts: 0, credits: 0, screenouts: 0, creditedDiamonds: 0, consolationDiamonds: 0 };
    const diamonds = Math.max(0, Number(row?.diamonds) || 0);
    if (row.event === 'start' || row.event === 'click') entry.starts += 1;
    if (row.event === 'credit' || row.event === 'completion') {
      entry.credits += 1;
      entry.creditedDiamonds += diamonds;
    }
    if (row.event === 'screened_out') {
      entry.screenouts += 1;
      entry.consolationDiamonds += diamonds;
    }
    stats.set(provider, entry);
  }
  return [...stats.values()]
    .map((entry) => {
      const margin = consolationMarginFlag(entry);
      return {
        ...entry,
        epm: entry.starts > 0 ? Math.round((entry.creditedDiamonds / entry.starts) * 1000) : 0,
        conversion: entry.starts > 0 ? Math.round((entry.credits / entry.starts) * 1000) / 10 : 0,
        consolationRatio: margin.ratio,
        marginFlagged: margin.flagged,
      };
    })
    .sort((a, b) => b.epm - a.epm || a.provider.localeCompare(b.provider));
}

/** One transaction id per claim, so a second click on Resolve is a no-op. */
export function claimResolveTransactionId({ userId, provider, offerId } = {}) {
  return `claim_resolved:${String(userId || '').trim()}:${String(provider || '').trim()}:${String(offerId || '').trim()}`;
}
