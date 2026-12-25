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
import { computeStreak } from '../streakBonus.mjs';
import {
  buildPlayerRatings,
  cleanMicroTaskTitle,
  describeMicroTask,
  taskDetails,
  playerRatingOf,
  ratingKeyOf,
} from '../ratings.mjs';
import {
  OFFER_CATEGORIES,
  clickUrlCarriesUserId,
  dedupeKey,
  dropUnpaidOffers,
  normalizeOffer,
} from '../adapters/contract.mjs';
import {
  OFFERWALL_ADAPTERS,
  enabledOfferwallAdapters,
  ensureOfferwallAdaptersLoaded,
  getOfferwallAdapter,
  loadRegisteredOffers,
} from '../adapters/index.mjs';
import { listingProof } from '../listedTerms.mjs';
import { CATALOG_SYNC_USER_ID } from '../engine/registry.mjs';
import { detectPartnerAnomalies, shouldAutoHidePoorPlayerRating } from '../engine/sync.mjs';
import { registerSharedFeedCacheClearer } from '../feedIntelligence.mjs';

const HIDDEN_HOSTED_WALL_PROVIDERS = new Set(['admantum', 'rewardtym', 'offerwallgg', 'gemiad', 'mylead']);
const MISSING_CLAIM_MIN_HOURS = 24;
export const FAST_CREDIT_MAX_MINUTES = 15;

export function buildSurveyTargetingParams(surveyRow, country = '') {
  const params = {};
  const ageRange = String(surveyRow?.age_range || surveyRow?.answers?.age_range || '').trim();
  const phoneOs = String(surveyRow?.phone_os || surveyRow?.answers?.phone_os || '').trim();
  const normCountry = String(country || '').trim().toUpperCase();
  if (ageRange) params.age_range = ageRange;
  if (phoneOs) params.phone_os = phoneOs;
  if (/^[A-Z]{2}$/.test(normCountry)) params.country = normCountry;
  return params;
}

function medianMinutes(values) {
  const valid = (Array.isArray(values) ? values : [])
    .filter((n) => Number.isFinite(n) && n > 0)
    .sort((a, b) => a - b);
  if (!valid.length) return null;
  const mid = Math.floor(valid.length / 2);
  const raw = valid.length % 2 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
  return Math.max(1, Math.round(raw));
}

export function computeCreditLatencyStats({
  activityRows = [],
  ledgerRows = [],
  globalOutcomeRows = [],
} = {}) {
  const byOffer = new Map();
  const byProvider = new Map();
  const pushSample = (provider, offerKey, minutes) => {
    if (!Number.isFinite(minutes) || minutes <= 0 || minutes > 10080) return;
    if (offerKey) {
      const list = byOffer.get(offerKey) || [];
      list.push(minutes);
      byOffer.set(offerKey, list);
    }
    if (provider) {
      const list = byProvider.get(provider) || [];
      list.push(minutes);
      byProvider.set(provider, list);
    }
  };

  // 1. Pair user starts with credits in activityRows & ledgerRows.
  const earliestStartByKey = new Map();
  const orderedActivity = [...(Array.isArray(activityRows) ? activityRows : [])].sort(
    (a, b) => (Date.parse(a?.created_at || '') || 0) - (Date.parse(b?.created_at || '') || 0),
  );
  for (const row of orderedActivity) {
    const prov = String(row?.provider || '').trim().toLowerCase();
    const oid = cleanRawOfferId(prov, row?.offer_id);
    if (!prov || !oid) continue;
    const key = `${prov}:${oid}`;
    const event = String(row?.event || '').trim().toLowerCase();
    const ts = Date.parse(row?.created_at || '');
    if (event === 'start' || event === 'click') {
      if (Number.isFinite(ts) && !earliestStartByKey.has(key)) {
        earliestStartByKey.set(key, ts);
      }
    } else if (event === 'credit' || event === 'completion' || event === 'payout') {
      const durSec = Number(row?.duration_seconds);
      if (Number.isFinite(durSec) && durSec > 0) {
        pushSample(prov, key, durSec / 60);
      } else if (Number.isFinite(ts) && earliestStartByKey.has(key)) {
        const deltaMin = (ts - earliestStartByKey.get(key)) / 60_000;
        if (deltaMin > 0) pushSample(prov, key, deltaMin);
      }
    }
  }

  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    if (String(row?.status || '').trim().toLowerCase() !== 'credited') continue;
    const prov = String(row?.provider || '').trim().toLowerCase();
    const oid = cleanRawOfferId(prov, extractOfferIdFromPayload(row?.raw_payload));
    if (!prov || !oid) continue;
    const key = `${prov}:${oid}`;
    const ts = Date.parse(row?.created_at || '');
    if (Number.isFinite(ts) && earliestStartByKey.has(key)) {
      const deltaMin = (ts - earliestStartByKey.get(key)) / 60_000;
      if (deltaMin > 0) pushSample(prov, key, deltaMin);
    }
  }

  // 2. Read global outcome durations (and paired user start->credit if present).
  const globalStarts = new Map();
  const orderedGlobal = [...(Array.isArray(globalOutcomeRows) ? globalOutcomeRows : [])].sort(
    (a, b) => (Date.parse(a?.created_at || '') || 0) - (Date.parse(b?.created_at || '') || 0),
  );
  for (const row of orderedGlobal) {
    const prov = String(row?.provider || '').trim().toLowerCase();
    const oid = cleanRawOfferId(prov, row?.offer_id);
    if (!prov || !oid) continue;
    const key = `${prov}:${oid}`;
    const event = String(row?.event || '').trim().toLowerCase();
    const uid = String(row?.user_id || '').trim().toLowerCase();
    const ts = Date.parse(row?.created_at || '');
    if ((event === 'start' || event === 'click') && uid && Number.isFinite(ts)) {
      const pairKey = `${uid}:${key}`;
      if (!globalStarts.has(pairKey)) globalStarts.set(pairKey, ts);
    } else if (event === 'credit' || event === 'completion' || event === 'payout') {
      const durSec = Number(row?.duration_seconds);
      if (Number.isFinite(durSec) && durSec > 0) {
        pushSample(prov, key, durSec / 60);
      } else if (uid && Number.isFinite(ts) && globalStarts.has(`${uid}:${key}`)) {
        const deltaMin = (ts - globalStarts.get(`${uid}:${key}`)) / 60_000;
        if (deltaMin > 0) pushSample(prov, key, deltaMin);
      }
    }
  }

  const offerMedian = new Map();
  for (const [k, vals] of byOffer.entries()) {
    const med = medianMinutes(vals);
    if (med !== null) offerMedian.set(k, med);
  }
  const providerMedian = new Map();
  for (const [p, vals] of byProvider.entries()) {
    const med = medianMinutes(vals);
    if (med !== null) providerMedian.set(p, med);
  }

  return {
    offerMedian,
    providerMedian,
    typicalMinutesFor(provider, offerKey) {
      const key = String(offerKey || '').trim().toLowerCase();
      const prov = String(provider || '').trim().toLowerCase();
      if (key && offerMedian.has(key)) return offerMedian.get(key);
      if (prov && providerMedian.has(prov)) return providerMedian.get(prov);
      return null;
    },
  };
}

// Used only to pick between two partners' copies of one task. Never shown.
const UNRATED_QUALITY = 4;

export function effectiveYieldScore(offer, playerRatings = null) {
  const payout = Math.max(0, Number(offer?.payoutDiamonds) || 0);
  if (payout <= 0) return 0;
  const rawSuccess = Number(offer?.successRate ?? offer?.measured_success_rate);
  const successFactor = Number.isFinite(rawSuccess) && rawSuccess > 0
    ? Math.min(1, Math.max(0.1, rawSuccess > 1 ? rawSuccess / 100 : rawSuccess))
    : 0.8;
  const partnerScore = Number(offer?.rating);
  const ratingVal = playerRatingOf(playerRatings?.get?.(ratingKeyOf(offer))).rating
    ?? (partnerScore >= 1 && partnerScore <= 5 ? partnerScore : UNRATED_QUALITY);
  const ratingFactor = Math.min(1, Math.max(0.2, ratingVal / 5));
  return payout * successFactor * ratingFactor;
}

export function dedupeOffersByEffectiveYield(offers, playerRatings = null) {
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
    if (!current) {
      best.set(key, offer);
      continue;
    }
    const nextScore = effectiveYieldScore(offer, playerRatings);
    const currScore = effectiveYieldScore(current, playerRatings);
    if (nextScore > currScore || (nextScore === currScore && (offer.payoutDiamonds || 0) > (current.payoutDiamonds || 0))) {
      best.set(key, offer);
    }
  }
  return [...best.values()];
}

function extractMilestoneTokensFromPayload(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'object') return [];
  const tokens = [];
  const buckets = [rawPayload, rawPayload.query, rawPayload.body, rawPayload.data];
  const keys = ['event_id', 'eventId', 'goal_id', 'goalId', 'event_name', 'eventName', 'goal', 'milestone_id', 'milestoneId', 'milestone', 'sub_event'];
  for (const bucket of buckets) {
    if (!bucket || typeof bucket !== 'object') continue;
    for (const key of keys) {
      const val = bucket[key];
      if (val !== undefined && val !== null && String(val).trim()) {
        tokens.push(String(val).trim().toLowerCase());
      }
    }
  }
  return tokens;
}

export function extractPaidMilestonesByOffer(ledgerRows = []) {
  const map = new Map();
  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    const status = String(row?.status || '').trim().toLowerCase();
    if (status && status !== 'credited') continue;
    const prov = String(row?.provider || '').trim().toLowerCase();
    const oid = cleanRawOfferId(prov, extractOfferIdFromPayload(row?.raw_payload));
    if (!prov || !oid) continue;
    const tokens = extractMilestoneTokensFromPayload(row?.raw_payload);
    if (!tokens.length) continue;
    const key = `${prov}:${oid}`.toLowerCase();
    const set = map.get(key) || new Set();
    for (const token of tokens) set.add(token);
    map.set(key, set);
  }
  return map;
}

function isMilestonePaid(milestone, paidTokens) {
  const id = String(milestone?.id || '').trim().toLowerCase();
  const title = String(milestone?.title || '').trim().toLowerCase();
  return Boolean(paidTokens && ((id && paidTokens.has(id)) || (title && paidTokens.has(title))));
}

function countPaidMilestones(milestones, paidTokens) {
  return milestones.filter((milestone) => isMilestonePaid(milestone, paidTokens)).length;
}

/** The steps an offer needs. A bonus step, or one worth nothing, never keeps it open. */
function payingMilestones(milestones) {
  return (Array.isArray(milestones) ? milestones : []).filter(
    (milestone) => Number(milestone?.payoutDiamonds) > 0 && milestone.optional !== true,
  );
}

// CPX allows a survey list to be kept 120 seconds at most.
export const OFFER_FEED_CACHE_MS = 2 * 60 * 1000;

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

registerSharedFeedCacheClearer(clearOfferFeedCache);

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

/** Measured or partner-stated minutes stored for a catalog row, or null. */
function catalogMinutes(row) {
  return Number(row?.estimated_minutes || row?.claimed_minutes) || null;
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
  }
  // A survey that failed its quality check is over but paid nothing.
  if (surveyCompleted && (!surveyRow || surveyRow.rewarded_at)) {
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
        estimatedMinutes: catalogMinutes(catRow),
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
        diamonds: Math.max(0, Math.floor(Number(row?.diamonds ?? catRow?.payout_diamonds) || 0)),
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

  // A multi-step offer pays per milestone. It is finished when the last paying
  // milestone is, not at the first payment.
  const paidMilestones = extractPaidMilestonesByOffer(ledgerRows);
  for (const [key, catRow] of catalogByKey) {
    if (!completedOfferIds.has(key)) continue;
    const paying = payingMilestones(catRow.milestones);
    const paidCount = countPaidMilestones(paying, paidMilestones.get(key.toLowerCase()));
    if (paidCount === 0 || paidCount >= paying.length) continue;
    const paidRow = completedMap.get(key);
    completedOfferIds.delete(key);
    completedMap.delete(key);
    if (!startedMap.has(key)) {
      startedMap.set(key, {
        id: key,
        offerId: key.slice(key.indexOf(':') + 1),
        provider: key.slice(0, key.indexOf(':')),
        title: String(catRow.title || paidRow?.title || 'Micro Task').trim(),
        category: String(catRow.category || 'other').trim(),
        payoutDiamonds: Math.max(0, Math.floor(Number(catRow.payout_diamonds) || 0)),
        estimatedMinutes: catalogMinutes(catRow),
        startedAt: paidRow?.completedAt || '',
        repeatable: false,
      });
    }
  }

  // What it was, for the card in the player's history.
  for (const [key, item] of completedMap) {
    const catRow = catalogByKey.get(key);
    const own = isFeaturedPlayerSurvey(item);
    const category = own ? 'surveys' : String(startedMap.get(key)?.category || catRow?.category || 'other').trim();
    completedMap.set(key, {
      ...item,
      title: cleanMicroTaskTitle(item.title),
      category,
      image: withFirstPartyHeroImage({ ...item, category, image: String(catRow?.hero_image || '') }).image,
    });
  }

  const completed = [...completedMap.values()].sort(
    (a, b) => (Date.parse(b.completedAt || '') || 0) - (Date.parse(a.completedAt || '') || 0),
  );

  const inProgress = [];
  for (const [key, item] of startedMap.entries()) {
    if (completedOfferIds.has(key) || completedMap.has(key)) continue;
    const startedMs = Date.parse(item.startedAt || '');
    const ageHours = Number.isFinite(startedMs) ? Math.max(0, (now - startedMs) / 3_600_000) : 0;
    const remainingClaimHours = Math.max(0, Math.round((MISSING_CLAIM_MIN_HOURS - ageHours) * 10) / 10);
    const claimSubmitted = missingClaimSet.has(key);
    inProgress.push({
      id: item.id,
      offerId: item.offerId,
      provider: item.provider,
      title: cleanMicroTaskTitle(item.title),
      category: item.category,
      image: withFirstPartyHeroImage({ ...item, image: String(catalogByKey.get(key)?.hero_image || '') }).image,
      payoutDiamonds: item.payoutDiamonds,
      diamonds: item.payoutDiamonds,
      estimatedMinutes: item.estimatedMinutes,
      startedAt: item.startedAt,
      ageHours: Math.round(ageHours * 10) / 10,
      remainingClaimHours,
      // Our own survey pays on the spot: no partner is late with it.
      canClaimMissing: ageHours >= MISSING_CLAIM_MIN_HOURS && !claimSubmitted && !isFeaturedPlayerSurvey(item),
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
      geo: Array.isArray(row.geo) ? row.geo : [],
      repeatable: false,
      milestones: Array.isArray(row.milestones) ? row.milestones : [],
      clickUrl,
      rating: row.rating,
      conversion: row.conversion,
      requirements: row.requirements || '',
      createdAt: row.first_seen_at || row.updated_at || '',
      expiresAt: row.expires_at ?? row.expiresAt ?? row.ends_at ?? row.endsAt
        ?? row.metadata?.expiresAt ?? row.metadata?.expires_at ?? null,
      successRate: row.measured_success_rate,
    }, env);
    if (!normalized) continue;
    const previousPayout = Math.floor(Number(row.previous_payout_diamonds) || 0);
    out.push(previousPayout > 0 ? { ...normalized, previousPayoutDiamonds: previousPayout } : normalized);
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
  recentSyncs = [],
  referralProgress = null,
} = {}) {
  await ensureOfferwallAdaptersLoaded();

  const completedFlag = Boolean(surveyCompleted);
  const ip = clientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '');
  const lang = String(req?.headers?.['accept-language'] || '').split(',')[0].trim();
  const country = countryOf(req);
  const forceLive = String(req?.query?.live || '') === '1';

  const history = buildUserOfferHistory({
    surveyRow,
    surveyCompleted: completedFlag,
    ledgerRows,
    activityRows,
    catalogRows,
    now,
  });

  const historyStamp = `${history.completedOfferIds.size}:${history.inProgress.length}:${Array.isArray(ledgerRows) ? ledgerRows.length : 0}:${Array.isArray(catalogRows) ? catalogRows.length : 0}:${forceLive ? 'live' : 'cat'}`;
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

  // The catalog is synced from a United States address, so it holds offers that
  // track for United States players. Everyone else gets offers the partners
  // return for their own address and country.
  const catalogServesPlayer = !country || country === 'US';
  const catalogNormalized = catalogServesPlayer ? normalizeCatalogOfferRows(catalogRows, { userId, env }) : [];
  const catalogIds = new Set((Array.isArray(catalogRows) ? catalogRows : []).map((row) => String(row?.id || '')));
  const catalogProviders = new Set(catalogNormalized.map((o) => o.provider));
  const skipProviders = (!forceLive && catalogNormalized.length > 0) ? catalogProviders : new Set();
  const surveyTargeting = buildSurveyTargetingParams(surveyRow, country);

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
    skipProviders,
    surveyTargeting,
  });

  // Union live adapter offers with stocked catalog offers (preferring live on exact provider:offer_id collision,
  // then deduping cross-provider titles by effective yield).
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
    if (offer.hidden_reason === 'x_frame_blocked' || offer.hidden_reason === 'low_player_rating') return false;
    if (!offer.repeatable && offer.kind !== 'wall' && history.completedOfferIds.has(offer.id)) {
      return false;
    }
    return true;
  });

  const playerRatings = buildPlayerRatings(playerRatingRows);
  const latencyStats = computeCreditLatencyStats({
    activityRows,
    ledgerRows,
    globalOutcomeRows,
  });
  const paidMilestonesByOffer = extractPaidMilestonesByOffer(ledgerRows);

  const unpaidDropped = dropHiddenHostedWalls(
    dedupeOffersByEffectiveYield(dropUnpaidOffers(unioned, env), playerRatings),
  );
  const featuredKept = unpaidDropped.filter((offer) => isFeaturedPlayerSurvey(offer));
  const gated = applyCuratedQualityGate(
    unpaidDropped.filter((offer) => !isFeaturedPlayerSurvey(offer)),
  );

  const clientDevice = detectClientDevice(userAgent, surveyRow);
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
    sortByHighestPayout([...featuredKept, ...gated])
      .map((offer) => {
        const withArt = withFirstPartyHeroImage(offer);
        const offerKeyLower = ratingKeyOf(withArt);
        const ratingInfo = playerRatingOf(playerRatings.get(offerKeyLower));
        if (!isFeaturedPlayerSurvey(withArt) && shouldAutoHidePoorPlayerRating(ratingInfo)) {
          return null;
        }
        const userRating = userRatingsByKey.get(offerKeyLower) ?? null;
        const typicalCreditMinutes = latencyStats.typicalMinutesFor(withArt.provider, offerKeyLower);
        const fastCredit = typicalCreditMinutes !== null && typicalCreditMinutes <= FAST_CREDIT_MAX_MINUTES;
        const paidTokens = paidMilestonesByOffer.get(offerKeyLower) || null;
        let milestones = withArt.milestones;
        let paidMilestonesCount = 0;
        if (Array.isArray(milestones) && milestones.length > 0) {
          milestones = milestones.map((m) => {
            const isPaid = isMilestonePaid(m, paidTokens);
            if (isPaid) paidMilestonesCount += 1;
            return { ...m, paid: isPaid };
          });
        }
        return {
          ...withArt,
          title: cleanMicroTaskTitle(withArt.title),
          description: describeMicroTask(withArt),
          details: isFeaturedPlayerSurvey(withArt) ? '' : taskDetails(withArt),
          ...(catalogIds.has(withArt.id) || isFeaturedPlayerSurvey(withArt)
            ? {}
            : { listingProof: listingProof({ userId, provider: withArt.provider, offerId: withArt.id, diamonds: withArt.payoutDiamonds }, env) }),
          // Replaces the partner's own score, which is not a player rating.
          rating: ratingInfo.rating,
          ratingCount: ratingInfo.ratingCount,
          playerRatingsCount: ratingInfo.playerRatingsCount,
          typicalCreditMinutes,
          fastCredit,
          ...(Array.isArray(milestones) && milestones.length > 0 ? { milestones, paidMilestonesCount } : {}),
          ...(userRating !== null ? { userRating } : {}),
        };
      })
      .filter(Boolean),
    {
      clientDevice,
      creditedCategories: history.creditedCategories,
      surveyRow,
    },
  );
  const pinned = pinFeaturedOffers(decorated);
  const offers = pinned.offers;

  const offerById = new Map(offers.map((offer) => [offer.id, offer]));
  const catalogOfferById = new Map(
    catalogNormalized.map((offer) => [offer.id, withFirstPartyHeroImage(offer)]),
  );

  const inProgress = history.inProgress.map((item) => {
    const typicalCreditMinutes = latencyStats.typicalMinutesFor(item.provider, item.id);
    const source = offerById.get(item.id) || catalogOfferById.get(item.id) || null;
    const paidTokens = paidMilestonesByOffer.get(String(item.id || '').toLowerCase()) || null;
    let milestones = Array.isArray(source?.milestones) ? source.milestones : [];
    let paidMilestones = 0;
    if (milestones.length > 0) {
      milestones = milestones.map((m) => {
        const isPaid = typeof m?.paid === 'boolean' ? m.paid : isMilestonePaid(m, paidTokens);
        if (isPaid) paidMilestones += 1;
        return { ...m, paid: isPaid };
      });
    }
    return {
      ...item,
      typicalCreditMinutes,
      ...(milestones.length > 0 ? { milestones, paidMilestones, paidMilestonesCount: paidMilestones } : {}),
      ...(source?.image ? { image: source.image } : {}),
      ...(source?.clickUrl ? { startUrl: source.clickUrl } : {}),
    };
  });

  const enabled = enabledOfferwallAdapters(env);
  const rawFailedSet = new Set(loaded.failures.map((item) => item.provider));
  const before = providerCounts(unpaidDropped, enabled);
  const providers = enabled.map((adapter) => {
    const count = offers.filter((offer) => offer.provider === adapter.id).length;
    const servedFromCatalog = (skipProviders.has(adapter.id) || rawFailedSet.has(adapter.id)) && count > 0;
    return {
      id: adapter.id,
      name: adapter.name,
      enabled: true,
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

  const anomalies = detectPartnerAnomalies({
    providers,
    recentSyncs,
    ledgerRows,
    now,
  });
  const streak = computeStreak(ledgerRows, now);
  const normalizedReferralProgress = referralProgress && typeof referralProgress === 'object'
    ? {
      totalInvited: Math.max(0, Math.floor(Number(referralProgress.totalInvited) || 0)),
      verifiedCount: Math.max(0, Math.floor(Number(referralProgress.verifiedCount) || 0)),
      paidCount: Math.max(0, Math.floor(Number(referralProgress.paidCount) || 0)),
      chipsPaid: Math.max(0, Math.floor(Number(referralProgress.chipsPaid) || 0)),
    }
    : { totalInvited: 0, verifiedCount: 0, paidCount: 0, chipsPaid: 0 };

  const dailyCap = resolveFeedDailyCap(env);

  const value = {
    featured: pinned.featured,
    offers,
    completed: history.completed,
    inProgress,
    failures: effectiveFailures,
    providers,
    anomalies,
    streak,
    referralProgress: normalizedReferralProgress,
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
