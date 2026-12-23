/**
 * Merge registered Earn Diamonds adapters + stocked `micro_task_offers`
 * catalog rows into one fast, deterministic feed.
 *
 * - Unions live adapter offers with `micro_task_offers` catalog rows (stamping
 *   the signed-in player's attributed `clickUrl` via `adapter.buildClickUrl`),
 *   so rate-limited or degraded live partners seamlessly serve from catalog in <50ms.
 * - Excludes `hidden_reason = 'x_frame_blocked'` and server-side non-repeatable
 *   `completedOfferIds`.
 * - Computes `completed`, `inProgress` (`canClaimMissing: ageHours >= 24`,
 *   `claimSubmitted`), and personalized `recommended` (`matchReason`).
 * - Defaults `dailyCap: null` (`unlimited: true`) unless an explicit positive
 *   `OFFERWALL_DAILY_DIAMOND_CAP` override is set in `env`.
 */

import { clientIp } from '../crypto.mjs';
import { microTaskArtSrc } from '../microTaskArt.mjs';
import { readDailyCap } from '../money.mjs';
import { filterOffersByQuality } from '../qualityGate.mjs';
import {
  buildPlayerRatingSignalsMap,
  cleanMicroTaskTitle,
  computeMicroTaskRating,
  describeMicroTask,
} from '../ratings.mjs';
import {
  OFFER_CATEGORIES,
  clickUrlCarriesUserId,
  dedupeOffersByHighestPayout,
  dropUnpaidOffers,
  estimateOfferMinutes,
  normalizeOffer,
} from '../adapters/contract.mjs';
import {
  OFFERWALL_ADAPTERS,
  enabledOfferwallAdapters,
  ensureOfferwallAdaptersLoaded,
  getOfferwallAdapter,
  loadRegisteredOffers,
} from '../adapters/index.mjs';
import { CATALOG_SYNC_USER_ID } from '../engine/registry.mjs';

const HIDDEN_HOSTED_WALL_PROVIDERS = new Set(['admantum', 'rewardtym', 'offerwallgg', 'gemiad', 'mylead']);
const MISSING_CLAIM_MIN_HOURS = 24;

export const OFFER_FEED_CACHE_MS = 3 * 60 * 1000;

const cache = new Map();

function headerText(value) {
  if (Array.isArray(value)) return String(value[0] || '').trim();
  return String(value || '').trim();
}

function countryOf(req) {
  const country = headerText(req?.headers?.['x-vercel-ip-country']).toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : '';
}

function detectClientDevice(userAgent, surveyRow) {
  const ua = String(userAgent || '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  if (/windows|macintosh|x11/.test(ua)) return 'desktop';
  const phoneOs = String(surveyRow?.phone_os || surveyRow?.answers?.phone_os || '').toLowerCase();
  if (phoneOs.includes('ios') || phoneOs.includes('iphone')) return 'ios';
  if (phoneOs.includes('android')) return 'android';
  return '';
}

export function offerFeedCacheKey({
  userId,
  ip,
  country,
  lang,
  userAgent,
  surveyCompleted = false,
  historyStamp = '',
}) {
  return [
    String(userId || ''),
    String(country || ''),
    String(ip || ''),
    String(lang || ''),
    String(userAgent || '').slice(0, 80),
    surveyCompleted ? '1' : '0',
    String(historyStamp || ''),
  ].join('|');
}

export function readOfferFeedCache(key, now = Date.now()) {
  const hit = cache.get(key);
  if (!hit || hit.expires <= now) {
    if (hit) cache.delete(key);
    return null;
  }
  return hit.value;
}

export function writeOfferFeedCache(key, value, now = Date.now()) {
  cache.set(key, { expires: now + OFFER_FEED_CACHE_MS, value });
}

export function clearOfferFeedCache() {
  cache.clear();
}

function sortByHighestPayout(offers) {
  return [...offers].sort((left, right) => {
    const delta = (right.payoutDiamonds || 0) - (left.payoutDiamonds || 0);
    if (delta !== 0) return delta;
    const minDelta = (left.estimatedMinutes || 999) - (right.estimatedMinutes || 999);
    if (minDelta !== 0) return minDelta;
    return String(left.id || '').localeCompare(String(right.id || ''));
  });
}

/** Hosted walls stay hidden for AdMantum, RewardTym, Offerwall.GG, GemiAd, and MyLead. */
export function dropHiddenHostedWalls(offers) {
  return (Array.isArray(offers) ? offers : []).filter((offer) => {
    if (offer?.kind !== 'wall') return true;
    return !HIDDEN_HOSTED_WALL_PROVIDERS.has(String(offer.provider || ''));
  });
}

export function isFeaturedPlayerSurvey(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.featured === true && (offer.provider === 'smarterpoker' || offer.provider === 'smarter')) return true;
  if (offer.featured === true && /smarter\.?poker\s+player\s+survey/i.test(String(offer.title || ''))) return true;
  const provider = String(offer.provider || '').trim().toLowerCase();
  if (provider === 'smarterpoker' || provider === 'smarter') return true;
  return /smarter\.?poker\s+player\s+survey/i.test(String(offer.title || ''));
}

export function pinFeaturedOffers(offers) {
  const featured = [];
  const rest = [];
  for (const offer of Array.isArray(offers) ? offers : []) {
    if (isFeaturedPlayerSurvey(offer)) featured.push(offer);
    else rest.push(offer);
  }
  return { featured: featured[0] || null, offers: [...featured, ...rest] };
}

function applyCuratedQualityGate(offers) {
  try {
    return filterOffersByQuality(offers);
  } catch (error) {
    console.warn('[offerwall] quality gate failed', error?.message || error);
    return [];
  }
}

function providerCounts(offers, adapters) {
  return adapters.map((adapter) => ({
    id: adapter.id,
    count: offers.filter((offer) => offer.provider === adapter.id).length,
  }));
}

export function isFirstPartyOfferImage(raw) {
  const src = String(raw || '').trim();
  if (!src) return false;
  if (src.startsWith('/')) return true;
  try {
    const url = new URL(src);
    if (url.protocol !== 'https:') return false;
    const host = url.hostname.toLowerCase();
    return host === 'smarter.poker' || host.endsWith('.smarter.poker');
  } catch {
    return false;
  }
}

export function withFirstPartyHeroImage(offer) {
  if (!offer || typeof offer !== 'object') return offer;
  const rawImage = String(offer.image || '').trim();
  if (isFirstPartyOfferImage(rawImage)) return offer;
  return {
    ...offer,
    partnerImage: offer.partnerImage || rawImage,
    image: `https://smarter.poker${microTaskArtSrc(offer, 1200)}`,
  };
}

function cleanRawOfferId(provider, rawOfferId) {
  const text = String(rawOfferId || '').trim();
  if (!text) return '';
  return provider && text.startsWith(`${provider}:`)
    ? text.slice(provider.length + 1).trim()
    : text;
}

function extractOfferIdFromPayload(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'object') return '';
  const buckets = [rawPayload, rawPayload.query, rawPayload.body, rawPayload.data];
  for (const bucket of buckets) {
    if (!bucket || typeof bucket !== 'object') continue;
    for (const key of ['offerId', 'offer_id', 'offerid', 'of_id', 'oid', 'campaign_id', 'ml_sub2', 'survey_id']) {
      const val = bucket[key];
      if (val !== undefined && val !== null && String(val).trim()) {
        return String(val).trim();
      }
    }
  }
  return '';
}

export function buildUserOfferHistory({
  surveyRow = null,
  surveyCompleted = false,
  ledgerRows = [],
  activityRows = [],
  catalogRows = [],
  now = Date.now(),
} = {}) {
  const catalogByKey = new Map();
  for (const row of Array.isArray(catalogRows) ? catalogRows : []) {
    if (!row || !row.provider || !row.offer_id) continue;
    const prov = String(row.provider).trim().toLowerCase();
    const oid = cleanRawOfferId(prov, row.offer_id);
    if (prov && oid) catalogByKey.set(`${prov}:${oid}`, row);
  }

  const completedOfferIds = new Set();
  const completedMap = new Map();
  const reversedSet = new Set();
  const startedMap = new Map();
  const missingClaimSet = new Set();
  const creditedCategories = new Set();

  if (surveyCompleted) {
    completedOfferIds.add('smarterpoker:player-survey');
    completedOfferIds.add('smarter:player_profile_survey');
    completedMap.set('smarterpoker:player-survey', {
      id: 'smarterpoker:player-survey',
      provider: 'smarterpoker',
      title: 'Smarter.Poker Player Survey',
      diamonds: 1000,
      completedAt: surveyRow?.rewarded_at || surveyRow?.completed_at || '',
      status: 'credited',
    });
    creditedCategories.add('surveys');
  }

  // Process activity oldest-to-newest so reversals after credits win accurately.
  const orderedActivity = [...(Array.isArray(activityRows) ? activityRows : [])].sort(
    (a, b) => (Date.parse(a?.created_at || '') || 0) - (Date.parse(b?.created_at || '') || 0),
  );

  for (const row of orderedActivity) {
    const prov = String(row?.provider || '').trim().toLowerCase();
    const oid = cleanRawOfferId(prov, row?.offer_id);
    if (!prov || !oid) continue;
    const key = `${prov}:${oid}`;
    const catRow = catalogByKey.get(key);
    const event = String(row?.event || '').trim().toLowerCase();
    const repeatable = Boolean(row?.repeatable);

    if (event === 'missing_claim') {
      missingClaimSet.add(key);
      continue;
    }

    if (event === 'start' || event === 'click') {
      const prev = startedMap.get(key);
      startedMap.set(key, {
        id: key,
        offerId: oid,
        provider: prov,
        title: String(row?.title || prev?.title || catRow?.title || 'Micro Task').trim(),
        category: String(row?.category || prev?.category || catRow?.category || 'other').trim(),
        payoutDiamonds: Math.max(
          0,
          Math.floor(Number(row?.diamonds || prev?.payoutDiamonds || catRow?.payout_diamonds || 0) || 0),
        ),
        estimatedMinutes: Number(catRow?.estimated_minutes || catRow?.claimed_minutes || 0) || estimateOfferMinutes({
          category: row?.category || catRow?.category || 'other',
          title: row?.title || catRow?.title || '',
        }),
        startedAt: prev?.startedAt || row?.created_at || '',
        repeatable,
      });
      continue;
    }

    if (event === 'reversal') {
      reversedSet.add(key);
      completedOfferIds.delete(key);
      const existing = completedMap.get(key);
      if (existing) {
        completedMap.set(key, { ...existing, status: 'reversed' });
      }
      continue;
    }

    if (event === 'credit' || event === 'completion' || event === 'payout' || event === 'screened_out') {
      reversedSet.delete(key);
      if (!repeatable && oid !== 'wall') {
        completedOfferIds.add(key);
      }
      const cat = String(row?.category || catRow?.category || '').trim();
      if (cat) creditedCategories.add(cat);
      completedMap.set(key, {
        id: key,
        provider: prov,
        title: String(row?.title || catRow?.title || `${prov} Offer`).trim(),
        diamonds: Math.max(0, Math.floor(Number(row?.diamonds || catRow?.payout_diamonds || 0) || 0)),
        completedAt: row?.created_at || '',
        status: event === 'screened_out' ? 'screened_out' : 'credited',
      });
    }
  }

  // Merge authoritative ledger rows (credited / screened_out).
  for (let i = 0; i < (Array.isArray(ledgerRows) ? ledgerRows.length : 0); i += 1) {
    const row = ledgerRows[i];
    const prov = String(row?.provider || '').trim().toLowerCase();
    if (!prov) continue;
    const extractedOid = cleanRawOfferId(prov, extractOfferIdFromPayload(row?.raw_payload));
    const key = extractedOid ? `${prov}:${extractedOid}` : `${prov}:ledger-${i}`;
    const catRow = extractedOid ? catalogByKey.get(key) : null;
    const startedRow = extractedOid ? startedMap.get(key) : null;
    if (extractedOid && !reversedSet.has(key) && !startedRow?.repeatable) {
      completedOfferIds.add(key);
    }
    if (catRow?.category) creditedCategories.add(catRow.category);
    if (!completedMap.has(key)) {
      completedMap.set(key, {
        id: key,
        provider: prov,
        title: String(startedRow?.title || catRow?.title || row?.raw_payload?.offerName || `${prov} Offer`).trim(),
        diamonds: Math.max(0, Math.floor(Number(row?.diamonds || 0) || 0)),
        completedAt: row?.created_at || '',
        status: String(row?.status || 'credited'),
      });
    }
  }

  const completed = [...completedMap.values()].sort(
    (a, b) => (Date.parse(b.completedAt || '') || 0) - (Date.parse(a.completedAt || '') || 0),
  );

  const inProgress = [];
  for (const [key, item] of startedMap.entries()) {
    if (completedOfferIds.has(key) || completedMap.has(key)) continue;
    const startedMs = Date.parse(item.startedAt || '');
    const ageHours = Number.isFinite(startedMs) ? Math.max(0, (now - startedMs) / 3_600_000) : 0;
    const claimSubmitted = missingClaimSet.has(key);
    inProgress.push({
      id: item.id,
      offerId: item.offerId,
      provider: item.provider,
      title: item.title,
      category: item.category,
      payoutDiamonds: item.payoutDiamonds,
      diamonds: item.payoutDiamonds,
      estimatedMinutes: item.estimatedMinutes,
      startedAt: item.startedAt,
      ageHours: Math.round(ageHours * 10) / 10,
      canClaimMissing: ageHours >= MISSING_CLAIM_MIN_HOURS && !claimSubmitted,
      claimSubmitted,
    });
  }
  inProgress.sort((a, b) => (Date.parse(b.startedAt || '') || 0) - (Date.parse(a.startedAt || '') || 0));

  return {
    completedOfferIds,
    completed,
    inProgress,
    creditedCategories,
  };
}

function stampCatalogRowClickUrl(row, { userId, env }) {
  const provider = String(row?.provider || '').trim().toLowerCase();
  const offerId = cleanRawOfferId(provider, row?.offer_id || row?.id);
  const rawTracking = String(row?.tracking_url || row?.clickUrl || '').trim();
  if (!provider || !offerId) return '';

  const adapter = getOfferwallAdapter(provider);
  if (adapter && typeof adapter.buildClickUrl === 'function') {
    try {
      const built = adapter.buildClickUrl({
        env,
        userId,
        offer: {
          id: offerId,
          offer_id: offerId,
          clickUrl: rawTracking,
          tracking_link: rawTracking,
          url: rawTracking,
          link: rawTracking,
        },
      });
      if (typeof built === 'string' && built && clickUrlCarriesUserId(built, userId)) {
        return built;
      }
    } catch {
      // Fall through to safe template replacement below.
    }
  }

  if (!rawTracking) return '';
  const compactSync = CATALOG_SYNC_USER_ID.replace(/-/g, '');
  const compactUser = String(userId || '').replace(/-/g, '');
  const replaced = rawTracking
    .replaceAll(CATALOG_SYNC_USER_ID, userId)
    .replaceAll(compactSync, compactUser)
    .replace(/\[USER_ID\]/gi, userId)
    .replace(/\{USER_ID\}/gi, userId);
  return clickUrlCarriesUserId(replaced, userId) ? replaced : '';
}

export function normalizeCatalogOfferRows(catalogRows, { userId, env = process.env } = {}) {
  const out = [];
  for (const row of Array.isArray(catalogRows) ? catalogRows : []) {
    if (!row || typeof row !== 'object') continue;
    const provider = String(row.provider || '').trim().toLowerCase();
    if (!provider || provider === 'smarter' || provider === 'smarterpoker') continue;
    const status = String(row.status || '').trim().toLowerCase();
    if (status && status !== 'live' && status !== 'featured' && status !== 'probation') continue;
    const hiddenReason = String(row.hidden_reason || '').trim();
    if (hiddenReason) continue;

    const offerId = cleanRawOfferId(provider, row.offer_id || row.id);
    const clickUrl = stampCatalogRowClickUrl(row, { userId, env });
    if (!offerId || !clickUrl) continue;

    const normalized = normalizeOffer({
      id: offerId,
      provider,
      title: row.title,
      description: row.description || row.requirements || '',
      image: row.hero_image || '',
      category: row.category || 'other',
      payoutDiamonds: row.payout_diamonds,
      payoutUsd: row.payout_usd,
      estimatedMinutes: row.estimated_minutes ?? row.claimed_minutes,
      devices: Array.isArray(row.devices) ? row.devices : [],
      repeatable: false,
      clickUrl,
      rating: row.rating,
      conversion: row.conversion,
      requirements: row.requirements || '',
      createdAt: row.first_seen_at || row.updated_at || '',
      successRate: row.measured_success_rate,
    }, env);
    if (normalized) out.push(normalized);
  }
  return out;
}

function decorateRecommendations(offers, { clientDevice = '', creditedCategories = new Set(), surveyRow = null } = {}) {
  const hasSurveyAnswers = Boolean(surveyRow && typeof surveyRow.answers === 'object' && Object.keys(surveyRow.answers).length > 0);
  return offers.map((offer) => {
    if (!offer || isFeaturedPlayerSurvey(offer)) return offer;
    const devices = Array.isArray(offer.devices) ? offer.devices.map((d) => String(d).toLowerCase()) : [];
    let recommended = Boolean(offer.recommended);
    let matchReason = offer.matchReason || '';

    if (!recommended && creditedCategories.has(offer.category)) {
      recommended = true;
      matchReason = 'Matches Tasks You Complete';
    } else if (!recommended && clientDevice && devices.length === 1 && devices[0] === clientDevice) {
      recommended = true;
      matchReason = clientDevice === 'ios' ? 'Matched To Your iOS Device' : clientDevice === 'android' ? 'Matched To Your Android Device' : 'Matched To Your Desktop';
    } else if (!recommended && hasSurveyAnswers && offer.category === 'surveys') {
      recommended = true;
      matchReason = 'Matched To Your Survey Profile';
    } else if (!recommended && (offer.payoutDiamonds || 0) >= 500 && (offer.estimatedMinutes || 99) <= 15) {
      recommended = true;
      matchReason = 'High Diamonds Per Minute';
    }

    if (!recommended) return offer;
    return {
      ...offer,
      recommended: true,
      ...(matchReason ? { matchReason } : {}),
    };
  });
}

function resolveFeedDailyCap(env) {
  const raw = String(env?.OFFERWALL_DAILY_DIAMOND_CAP ?? '').trim();
  if (!raw) return null;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return readDailyCap(env);
}

/**
 * @param {{
 *   req?: object,
 *   userId: string,
 *   env?: NodeJS.ProcessEnv|Record<string, string|undefined>,
 *   now?: number,
 *   surveyCompleted?: boolean,
 *   surveyRow?: object|null,
 *   ledgerRows?: object[],
 *   activityRows?: object[],
 *   catalogRows?: object[],
 * }} input
 */
export async function buildOfferFeed({
  req,
  userId,
  env = process.env,
  now = Date.now(),
  surveyCompleted = false,
  surveyRow = null,
  ledgerRows = [],
  activityRows = [],
  catalogRows = [],
  playerRatingRows = [],
  globalOutcomeRows = [],
} = {}) {
  await ensureOfferwallAdaptersLoaded();

  const completedFlag = Boolean(surveyCompleted);
  const ip = clientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '');
  const lang = String(req?.headers?.['accept-language'] || '').split(',')[0].trim();
  const country = countryOf(req);

  const history = buildUserOfferHistory({
    surveyRow,
    surveyCompleted: completedFlag,
    ledgerRows,
    activityRows,
    catalogRows,
    now,
  });

  const historyStamp = `${history.completedOfferIds.size}:${history.inProgress.length}:${Array.isArray(catalogRows) ? catalogRows.length : 0}`;
  const key = offerFeedCacheKey({
    userId,
    ip,
    country,
    lang,
    userAgent,
    surveyCompleted: completedFlag,
    historyStamp,
  });
  const cached = readOfferFeedCache(key, now);
  if (cached) {
    return { ...cached, cached: true };
  }

  const completedList = [...history.completedOfferIds];
  const loaded = await loadRegisteredOffers({
    userId,
    env,
    ip,
    userAgent,
    lang,
    req,
    country,
    surveyCompleted: completedFlag,
    completedOfferIds: completedList,
  });

  const catalogNormalized = normalizeCatalogOfferRows(catalogRows, { userId, env });

  // Union live adapter offers with stocked catalog offers (preferring live on exact provider:offer_id collision,
  // then deduping cross-provider titles keeping highest payout).
  const byExactId = new Map();
  for (const catOffer of catalogNormalized) {
    byExactId.set(catOffer.id, catOffer);
  }
  for (const liveOffer of loaded.offers) {
    if (!liveOffer) continue;
    const prev = byExactId.get(liveOffer.id);
    if (!prev || (liveOffer.payoutDiamonds || 0) >= (prev.payoutDiamonds || 0)) {
      byExactId.set(liveOffer.id, liveOffer);
    }
  }

  const unioned = [...byExactId.values()].filter((offer) => {
    if (!offer) return false;
    if (offer.hidden_reason === 'x_frame_blocked') return false;
    if (!offer.repeatable && offer.kind !== 'wall' && history.completedOfferIds.has(offer.id)) {
      return false;
    }
    return true;
  });

  const unpaidDropped = dropHiddenHostedWalls(
    dedupeOffersByHighestPayout(dropUnpaidOffers(unioned, env)),
  );
  const featuredKept = unpaidDropped.filter((offer) => isFeaturedPlayerSurvey(offer));
  const gated = applyCuratedQualityGate(
    unpaidDropped.filter((offer) => !isFeaturedPlayerSurvey(offer)),
  );

  const clientDevice = detectClientDevice(userAgent, surveyRow);
  const ratingSignalsMap = buildPlayerRatingSignalsMap({
    ratingRows: playerRatingRows,
    outcomeRows: globalOutcomeRows,
  });
  const userRatingsByKey = new Map();
  for (const row of Array.isArray(playerRatingRows) ? playerRatingRows : []) {
    if (String(row?.user_id || '').trim().toLowerCase() === String(userId || '').trim().toLowerCase()) {
      const k = String(row?.offer_key || '').trim().toLowerCase();
      const score = Number(row?.rating);
      if (k && Number.isFinite(score) && score >= 1 && score <= 5) {
        userRatingsByKey.set(k, score);
      }
    }
  }

  const decorated = decorateRecommendations(
    sortByHighestPayout([...featuredKept, ...gated]).map((offer) => {
      const withArt = withFirstPartyHeroImage(offer);
      const key = String(withArt.id || '').trim().toLowerCase();
      const ratingInfo = computeMicroTaskRating(withArt, ratingSignalsMap.get(key) || null);
      const userRating = userRatingsByKey.get(key) ?? null;
      return {
        ...withArt,
        title: cleanMicroTaskTitle(withArt.title),
        description: describeMicroTask(withArt),
        rating: ratingInfo.rating,
        ratingCount: ratingInfo.ratingCount,
        playerRatingsCount: ratingInfo.playerRatingsCount,
        ...(userRating !== null ? { userRating } : {}),
      };
    }),
    {
      clientDevice,
      creditedCategories: history.creditedCategories,
      surveyRow,
    },
  );
  const pinned = pinFeaturedOffers(decorated);
  const offers = pinned.offers;

  const enabled = enabledOfferwallAdapters(env);
  const rawFailedSet = new Set(loaded.failures.map((item) => item.provider));
  const before = providerCounts(unpaidDropped, enabled);
  const providers = enabled.map((adapter) => {
    const count = offers.filter((offer) => offer.provider === adapter.id).length;
    const servedFromCatalog = rawFailedSet.has(adapter.id) && count > 0;
    return {
      id: adapter.id,
      name: adapter.name,
      ok: !rawFailedSet.has(adapter.id) || servedFromCatalog,
      ...(servedFromCatalog ? { servedFromCatalog: true } : {}),
      count,
      countBeforeGate: before.find((row) => row.id === adapter.id)?.count || 0,
    };
  });

  // Only surface a provider failure when neither live HTTP nor catalog fallback served offers for it.
  const effectiveFailures = loaded.failures.filter(
    (failure) => !offers.some((offer) => offer.provider === failure.provider),
  );

  const dailyCap = resolveFeedDailyCap(env);

  const value = {
    featured: pinned.featured,
    offers,
    completed: history.completed,
    inProgress: history.inProgress,
    failures: effectiveFailures,
    providers,
    beforeGate: unpaidDropped.length,
    afterGate: offers.length,
    categories: OFFER_CATEGORIES.map((item) => ({
      ...item,
      count: offers.filter((offer) => offer.category === item.id).length,
    })),
    dailyCap,
    unlimited: dailyCap === null,
    cached: false,
    generatedAt: new Date(now).toISOString(),
  };

  console.info('[offerwall] feed', {
    adapters: OFFERWALL_ADAPTERS.length,
    enabled: enabled.length,
    catalogRows: catalogNormalized.length,
    beforeGate: value.beforeGate,
    afterGate: value.afterGate,
    inProgress: value.inProgress.length,
    completed: value.completed.length,
    failures: effectiveFailures.map((item) => item.provider),
  });

  if (OFFERWALL_ADAPTERS.length > 0) {
    writeOfferFeedCache(key, value, now);
  }
  return value;
}
