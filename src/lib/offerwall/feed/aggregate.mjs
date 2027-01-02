/**
 * Merge registered Earn Diamonds adapters + stocked `micro_task_offers`
 * catalog rows into one fast, deterministic feed.
 *
 * - Unions live adapter offers with `micro_task_offers` catalog rows (stamping
 *   the signed-in player's attributed `clickUrl` via `adapter.buildClickUrl`),
 *   so rate-limited or degraded live partners seamlessly serve from catalog in <50ms.
 * - Excludes hidden catalog rows and server-side non-repeatable
 *   `completedOfferIds`.
 * - Computes `completed`, `inProgress` (`canClaimMissing: ageHours >= 24`,
 *   `claimSubmitted`), and personalized `recommended` (`matchReason`).
 * - Defaults `dailyCap: null` (`unlimited: true`) unless an explicit positive
 *   `OFFERWALL_DAILY_DIAMOND_CAP` override is set in `env`.
 */

import { historyTitle } from '../sendToPhone.mjs';
import { hiddenMilestonesOf, publishedReviewedOffer } from '../reviewedTasks.mjs';
import { publishableTask } from '../campaignScreen.mjs';
import { dedupeOffersByPayAndReliability } from '../offerIntelligence.mjs';
import { filterOffersByKill, killCacheStamp } from '../partnerKillSwitch.mjs';
import { appImagePath } from '../appArt.mjs';
import { clientIp } from '../crypto.mjs';
import { microTaskArtSrc } from '../microTaskArt.mjs';
import { readDailyCap } from '../money.mjs';
import { filterOffersByQuality } from '../qualityGate.mjs';
import { computeStreak } from '../streakBonus.mjs';
import { withProgress } from '../progressTracker.mjs';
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
  fillPlayerPlaceholder,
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
import { CATALOG_COUNTRY, CATALOG_SYNC_USER_ID, getMicroTaskProvider } from '../engine/registry.mjs';
import { detectPartnerAnomalies, shouldAutoHidePoorPlayerRating } from '../engine/sync.mjs';
import { offerOpenIn, registerSharedFeedCacheClearer } from '../feedIntelligence.mjs';
import {
  WAITING_AFTER_HOURS,
  deviceMatchOf,
  effortOf,
  firstPayoutOf,
  isMoneyTask,
  stageOf,
  warningsOf,
} from '../guidance.mjs';
import { clearPlayerSurveys } from '../playerSurveys.mjs';
import { holdDaysFor } from '../holdPolicy.mjs';
import { holdRowsFromLedger } from '../holdLedger.mjs';
import { ticketForOffer, ticketAnswer } from '../missingCreditTicket.mjs';
import { whatToDo } from '../whatToDo.mjs';
import { allowedInStoreSafeMode, filterStoreSafeOffers, isNativeAppRequest } from '../nativeAppMode.mjs';
import {
  filterOffersForPlayer,
  offerReachableForPlayer,
  playerCountryFromRequest,
  playerDeviceFromRequest,
} from '../playerTargeting.mjs';
import { firstPartySurveyHints, matchCacheStamp, partnerMatchProfile } from '../surveyPartnerMatch.mjs';
import { summarizeOfferActivity } from '../engine/learn.mjs';
import {
  displayStats,
  summariesByOfferKey,
  summaryForOffer,
} from '../offerQuality.mjs';
import {
  compareByQuality,
  funnelForOffer,
  funnelsByOfferKey,
  intelligenceHideDecision,
  offerQualityScore,
  shouldAutoHideDislikedOffer,
  summarizeOfferFunnels,
  thumbsFromRatings,
} from '../offerIntelligence.mjs';
import { realValueScore } from '../offerQuality.mjs';

const HIDDEN_HOSTED_WALL_PROVIDERS = new Set(['admantum', 'rewardtym', 'offerwallgg', 'gemiad', 'mylead']);
const MISSING_CLAIM_MIN_HOURS = WAITING_AFTER_HOURS;
export const FAST_CREDIT_MAX_MINUTES = 15;

export function buildSurveyTargetingParams(surveyRow, country = '') {
  return firstPartySurveyHints(surveyRow, country);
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
  return playerCountryFromRequest(req);
}

/** Vercel sends the city percent-encoded. */
function cityOf(req) {
  const city = headerText(req?.headers?.['x-vercel-ip-city']);
  try {
    return decodeURIComponent(city);
  } catch {
    return city;
  }
}

function detectClientDevice(userAgent, surveyRow) {
  return playerDeviceFromRequest({ headers: { 'user-agent': userAgent } }, surveyRow);
}

export function offerFeedCacheKey({
  userId,
  ip,
  country,
  lang,
  userAgent,
  surveyCompleted = false,
  historyStamp = '',
  storeSafe = false,
  matchStamp = '',
}) {
  return [
    String(userId || ''),
    String(country || ''),
    String(ip || ''),
    String(lang || ''),
    String(userAgent || '').slice(0, 80),
    surveyCompleted ? '1' : '0',
    String(historyStamp || ''),
    storeSafe ? 'store' : 'web',
    String(matchStamp || 'nomatch'),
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

/** `madeAt`: when the oldest part of it was made, so nothing is kept longer than allowed. */
export function writeOfferFeedCache(key, value, now = Date.now(), madeAt = now) {
  cache.set(key, { expires: Math.min(now, madeAt) + OFFER_FEED_CACHE_MS, value });
}

export function clearOfferFeedCache() {
  cache.clear();
  clearPlayerSurveys();
}

registerSharedFeedCacheClearer(clearOfferFeedCache);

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

const NOT_PAID_STATUSES = new Set(['below_one_diamond', 'daily_cap']);
const SETTLED_STATUSES = new Set(['credited', 'screened_out']);

function statusOf(row) {
  const status = String(row?.status || 'credited').trim().toLowerCase();
  // Before December 24, 2026 a payment under one Diamond was stored as daily_cap.
  const usd = Number(row?.payout_usd);
  return status === 'daily_cap' && usd > 0 && usd < 0.01 ? 'below_one_diamond' : status;
}

/**
 * What the ledger says about each task, keyed `<provider>:<offer_id>`. A row
 * whose postback named no offer is matched by its transaction to the activity
 * row the same postback wrote.
 */
function ledgerVerdicts(ledgerRows, activityRows) {
  const offerByTransaction = new Map();
  for (const row of Array.isArray(activityRows) ? activityRows : []) {
    const prov = String(row?.provider || '').trim().toLowerCase();
    const event = String(row?.event || '').trim().toLowerCase();
    if (!prov || !row?.transaction_id || event === 'start' || event === 'click' || event === 'missing_claim') continue;
    offerByTransaction.set(`${prov}|${row.transaction_id}`, cleanRawOfferId(prov, row.offer_id));
  }
  const keyed = (Array.isArray(ledgerRows) ? ledgerRows : []).map((row) => {
    const prov = String(row?.provider || '').trim().toLowerCase();
    const oid = cleanRawOfferId(prov, extractOfferIdFromPayload(row?.raw_payload))
      || offerByTransaction.get(`${prov}|${row?.transaction_id}`) || '';
    return { row, prov, oid, key: prov && oid ? `${prov}:${oid}` : '', status: statusOf(row) };
  });
  const verdicts = new Map();
  for (const { row, key, status } of keyed) {
    // A reversal is written twice: on the credit it takes back and as its own row.
    if (!key || row?.kind === 'reversal') continue;
    const verdict = verdicts.get(key) || { rows: [] };
    verdict.rows.push({
      status,
      diamonds: Math.max(0, Math.floor(Number(row?.diamonds) || 0)),
      at: row?.created_at || '',
      releaseAt: row?.release_at || null,
      fraudHold: String(row?.raw_payload?.fraudHold || '') === 'true',
    });
    verdicts.set(key, verdict);
  }
  const newest = (rows) => rows.reduce((a, b) => ((Date.parse(b.at) || 0) > (Date.parse(a.at) || 0) ? b : a));
  for (const verdict of verdicts.values()) {
    const of = (test) => verdict.rows.filter((item) => test(item.status));
    const held = of((status) => status === 'held');
    const paid = of((status) => status === 'credited');
    const out = of((status) => status === 'screened_out');
    const back = of((status) => status === 'reversed' || status === 'already_reversed');
    const nothing = of((status) => NOT_PAID_STATUSES.has(status));
    const group = [held, paid, out, back, nothing].find((rows) => rows.length) || [];
    const last = group.length ? newest(group) : null;
    Object.assign(verdict, {
      status: last ? last.status : (of((status) => status === 'pending').length ? 'pending' : ''),
      total: group.reduce((sum, item) => sum + item.diamonds, 0),
      last: last ? last.diamonds : 0,
      at: last ? last.at : '',
      releaseAt: held.map((item) => item.releaseAt).filter(Boolean).sort((a, b) => Date.parse(a) - Date.parse(b))[0] || null,
      fraudHold: held.some((item) => item.fraudHold),
    });
  }
  return { keyed, verdicts };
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
      const isUnpaidClaimClosure = event === 'payout'
        && String(row?.transaction_id || '').startsWith('claim_resolved:')
        && Math.floor(Number(row?.diamonds || 0)) <= 0;
      if (isUnpaidClaimClosure) {
        startedMap.delete(key);
        continue;
      }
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

  // The ledger decides what a task paid. Credits and screen-outs first.
  const { keyed, verdicts } = ledgerVerdicts(ledgerRows, activityRows);
  const isRepeatable = (key) => Boolean(startedMap.get(key)?.repeatable);
  const hasSteps = (key) => payingMilestones(catalogByKey.get(key)?.milestones).length > 1;
  for (let i = 0; i < keyed.length; i += 1) {
    const { row, prov, oid, status } = keyed[i];
    if (!prov || !SETTLED_STATUSES.has(status)) continue;
    const key = keyed[i].key || (row?.transaction_id ? `${prov}:tx-${row.transaction_id}` : `${prov}:ledger-${i}`);
    const catRow = oid ? catalogByKey.get(key) : null;
    const startedRow = oid ? startedMap.get(key) : null;
    if (oid && !reversedSet.has(key) && !startedRow?.repeatable) {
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
        status,
      });
    }
  }

  const heldKeys = new Set();
  for (const [key, verdict] of verdicts) {
    if (!verdict.status || verdict.status === 'pending') continue;
    const prov = key.slice(0, key.indexOf(':'));
    const catRow = catalogByKey.get(key);
    const startedRow = startedMap.get(key);
    const title = String(startedRow?.title || completedMap.get(key)?.title || catRow?.title || `${prov} Offer`).trim();
    if (verdict.status === 'held') {
      // Finished, and the Diamonds are on their way: it is shown with the open tasks.
      heldKeys.add(key);
      completedMap.delete(key);
      if (hasSteps(key) || isRepeatable(key)) completedOfferIds.delete(key);
      else completedOfferIds.add(key);
      if (!startedRow) {
        startedMap.set(key, {
          id: key,
          offerId: key.slice(prov.length + 1),
          provider: prov,
          title,
          category: String(catRow?.category || 'other').trim(),
          payoutDiamonds: verdict.total,
          estimatedMinutes: catalogMinutes(catRow),
          startedAt: verdict.at,
          repeatable: false,
        });
      }
      continue;
    }
    if (verdict.status === 'reversed' || verdict.status === 'already_reversed') completedOfferIds.delete(key);
    else if (NOT_PAID_STATUSES.has(verdict.status) && !isRepeatable(key)) completedOfferIds.add(key);
    completedMap.set(key, {
      ...(completedMap.get(key) || { id: key, provider: prov, title }),
      diamonds: isRepeatable(key) ? verdict.last : verdict.total,
      completedAt: verdict.at,
      status: verdict.status === 'already_reversed' ? 'reversed' : verdict.status,
    });
  }

  // A multi-step offer pays per milestone. It is finished when the last paying
  // milestone is, not at the first payment.
  const paidMilestones = extractPaidMilestonesByOffer(ledgerRows);
  for (const [key, catRow] of catalogByKey) {
    if (!completedOfferIds.has(key)) continue;
    const paying = payingMilestones(catRow.milestones);
    const paidTokens = paidMilestones.get(key.toLowerCase());
    const paidCount = countPaidMilestones(paying, paidTokens)
      + countPaidMilestones(hiddenMilestonesOf({ ...catRow, milestones: catRow.storedMilestones || catRow.milestones }), paidTokens);
    // A step that paid under one Diamond leaves the other steps open.
    const onlyUnpaid = paying.length > 1 && NOT_PAID_STATUSES.has(verdicts.get(key)?.status);
    if ((paidCount === 0 && !onlyUnpaid) || paidCount >= paying.length) continue;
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
      ...stageOf({ status: item.status, diamonds: item.diamonds, at: item.completedAt }),
      title: historyTitle(item.title),
      category,
      image: withFirstPartyHeroImage({ ...item, category, image: String(catRow?.hero_image || '') }).image,
    });
  }

  const completed = [...completedMap.values()].sort(
    (a, b) => (Date.parse(b.completedAt || '') || 0) - (Date.parse(a.completedAt || '') || 0),
  );

  const inProgress = [];
  for (const [key, item] of startedMap.entries()) {
    const held = heldKeys.has(key);
    if (!held && (completedOfferIds.has(key) || completedMap.has(key))) continue;
    const verdict = verdicts.get(key);
    const ownSurvey = isFeaturedPlayerSurvey(item);
    const startedMs = Date.parse(item.startedAt || '');
    const ageHours = Number.isFinite(startedMs) ? Math.max(0, (now - startedMs) / 3_600_000) : 0;
    const remainingClaimHours = Math.max(0, Math.round((MISSING_CLAIM_MIN_HOURS - ageHours) * 10) / 10);
    const claimSubmitted = missingClaimSet.has(key);
    inProgress.push({
      id: item.id,
      offerId: item.offerId,
      provider: item.provider,
      title: historyTitle(item.title),
      category: item.category,
      image: withFirstPartyHeroImage({ ...item, image: String(catalogByKey.get(key)?.hero_image || '') }).image,
      payoutDiamonds: item.payoutDiamonds,
      diamonds: item.payoutDiamonds,
      estimatedMinutes: item.estimatedMinutes,
      startedAt: item.startedAt,
      ageHours: Math.round(ageHours * 10) / 10,
      remainingClaimHours,
      // Our own survey pays on the spot: no partner is late with it.
      canClaimMissing: ageHours >= MISSING_CLAIM_MIN_HOURS && !claimSubmitted && !ownSurvey && !held,
      claimSubmitted,
      ...stageOf({
        status: held || verdict?.status === 'pending' ? verdict.status : '',
        diamonds: held ? verdict.total : item.payoutDiamonds,
        releaseAt: verdict?.releaseAt || null,
        fraudHold: verdict?.fraudHold === true,
        ageHours,
        claimSubmitted,
        ownSurvey,
        surveyFailed: ownSurvey && surveyRow?.status === 'failed',
      }),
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

export function stampCatalogRowClickUrl(row, { userId, env, issuedUrl }) {
  const provider = String(row?.provider || '').trim().toLowerCase();
  const offerId = cleanRawOfferId(provider, row?.offer_id || row?.id);
  if (!provider || !offerId) return '';
  // The daily sync reads partners as its own player, so a stored link names the sync player. It is
  // replaced before the adapter looks: an adapter that adds the player beside it built a link naming both.
  const rawTracking = String(row?.tracking_url || row?.clickUrl || '').trim()
    .replaceAll(CATALOG_SYNC_USER_ID, userId)
    .replaceAll(CATALOG_SYNC_USER_ID.replace(/-/g, ''), String(userId || '').replace(/-/g, ''));

  // Torox signs the issue second. Rebuild the exact URL for this player
  // and campaign at that second, then the route compares the entire URL.
  let issuedAt;
  if (provider === 'torox' && issuedUrl !== undefined) {
    try {
      const ts = new URL(issuedUrl).searchParams.get('ts');
      if (!/^\d{10}$/.test(ts || '')) return '';
      issuedAt = Number(ts) * 1000;
      const age = Date.now() - issuedAt;
      if (age < 0 || age > 15 * 60 * 1000) return '';
    } catch {
      return '';
    }
  }
  const adapter = getOfferwallAdapter(provider);
  if (adapter && typeof adapter.buildClickUrl === 'function') {
    try {
      const built = adapter.buildClickUrl({
        ...(issuedAt ? { now: issuedAt } : {}),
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
  if (provider === 'torox') return '';
  const replaced = fillPlayerPlaceholder(rawTracking, userId);
  return clickUrlCarriesUserId(replaced, userId) ? replaced : '';
}

export function normalizeCatalogOfferRows(catalogRows, { userId, env = process.env } = {}) {
  const out = [];
  for (const row of Array.isArray(catalogRows) ? catalogRows : []) {
    if (!row || typeof row !== 'object') continue;
    const provider = String(row.provider || '').trim().toLowerCase();
    if (!provider || provider === 'smarter' || provider === 'smarterpoker') continue;
    // These links belong to one player each, so a stored one is somebody else's.
    if (getMicroTaskProvider(provider)?.perPlayer) continue;
    const status = String(row.status || '').trim().toLowerCase();
    if (status && status !== 'live' && status !== 'featured' && status !== 'probation') continue;
    const hiddenReason = String(row.hidden_reason || '').trim();
    if (hiddenReason) continue;

    const offerId = cleanRawOfferId(provider, row.offer_id || row.id);
    const clickUrl = stampCatalogRowClickUrl(row, { userId, env });
    if (!offerId || !clickUrl) continue;

    const published = publishedReviewedOffer(row);
    const normalized = normalizeOffer({
      id: offerId,
      provider,
      title: published.title,
      description: published.description || published.requirements || '',
      image: published.hero_image || '',
      category: published.category || 'other',
      payoutDiamonds: published.payout_diamonds,
      payoutUsd: published.payout_usd,
      estimatedMinutes: published.estimated_minutes ?? published.claimed_minutes,
      claimedMinutes: published.claimed_minutes,
      measuredMedianMinutes: published.measured_median_minutes,
      measuredSuccessRate: published.measured_success_rate,
      devices: Array.isArray(published.devices) ? published.devices : [],
      geo: Array.isArray(published.geo) ? published.geo : [],
      repeatable: false,
      milestones: Array.isArray(published.milestones) ? published.milestones : [],
      clickUrl,
      rating: published.rating,
      conversion: published.conversion,
      requirements: published.requirements || '',
      createdAt: published.first_seen_at || published.updated_at || '',
      expiresAt: published.expires_at ?? published.expiresAt ?? published.ends_at ?? published.endsAt
        ?? published.metadata?.expiresAt ?? published.metadata?.expires_at ?? null,
      successRate: published.measured_success_rate,
    }, env);
    if (!normalized) continue;
    const previousPayout = Math.floor(Number(published.previous_payout_diamonds) || 0);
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
  reviewedOnly = false,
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
  surveyMatchOptIn = false,
  ticketRows = [],
  killState = { readable: true, killed: new Set() },
} = {}) {
  await ensureOfferwallAdaptersLoaded();

  const completedFlag = Boolean(surveyCompleted);
  const ip = clientIp(req);
  const userAgent = String(req?.headers?.['user-agent'] || '');
  const lang = String(req?.headers?.['accept-language'] || '').split(',')[0].trim();
  const country = countryOf(req);
  const forceLive = String(req?.query?.live || '') === '1';
  const storeSafe = isNativeAppRequest(req);
  const matchProfile = partnerMatchProfile(surveyRow, { optedIn: surveyMatchOptIn === true, country });

  const approved = reviewedOnly ? new Set(catalogRows.filter((row) => publishableTask(row)).map(row => row.id)) : null;
  // Approval still hashes the stored partner terms. Players only see the
  // published milestones, so a later sync that restores the full ladder cannot
  // put a withheld step back on the feed.
  const playerCatalogRows = reviewedOnly
    ? (Array.isArray(catalogRows) ? catalogRows : []).map((row) => (approved.has(row?.id) ? publishedReviewedOffer(row) : row))
    : catalogRows;

  const history = buildUserOfferHistory({
    surveyRow,
    surveyCompleted: completedFlag,
    ledgerRows,
    activityRows,
    catalogRows: playerCatalogRows,
    now,
  });

  // A held payment that is released changes a status, not a count.
  const stages = [...history.inProgress, ...history.completed].map((item) => item.stage).sort().join(',');
  const ticketStamp = (Array.isArray(ticketRows) ? ticketRows : []).map((row) => `${row?.id || ''}:${row?.status || ''}`).sort().join(',');
  const historyStamp = `${approved ? 'reviewed:' + [...approved].sort().join(',') : 'raw'}:screen1:${stages}:${history.completedOfferIds.size}:${history.inProgress.length}:${Array.isArray(ledgerRows) ? ledgerRows.length : 0}:${Array.isArray(catalogRows) ? catalogRows.length : 0}:${forceLive ? 'live' : 'cat'}:${ticketStamp}:${killCacheStamp(killState)}`;
  const key = offerFeedCacheKey({
    userId,
    ip,
    country,
    lang,
    userAgent,
    surveyCompleted: completedFlag,
    historyStamp,
    storeSafe,
    matchStamp: matchCacheStamp(matchProfile),
  });
  const cached = readOfferFeedCache(key, now);
  if (cached) {
    return { ...cached, cached: true };
  }

  // The catalog is synced from a United States address, so it holds offers that
  // track for United States players. Everyone else gets offers the partners
  // return for their own address and country. An unknown country still reads
  // the catalog, then targeting hides any offer whose stated country or device
  // this player cannot be shown to match.
  const catalogServesPlayer = !country || country === CATALOG_COUNTRY;
  const catalogNormalized = catalogServesPlayer ? normalizeCatalogOfferRows(playerCatalogRows, { userId, env }) : [];
  const catalogIds = new Set((Array.isArray(playerCatalogRows) ? playerCatalogRows : []).map((row) => String(row?.id || '')));
  const catalogProviders = new Set(catalogNormalized.map((o) => o.provider));
  const skipProviders = (!forceLive && catalogNormalized.length > 0) ? catalogProviders : new Set();
  // Unreviewed live offers must neither replace the reviewed terms nor
  // receive player targeting data. The internal survey is first party.
  if (approved) {
    for (const adapter of enabledOfferwallAdapters(env)) {
      if (!['smarter', 'smarterpoker'].includes(adapter.id)) skipProviders.add(adapter.id);
    }
  }
  const surveyTargeting = buildSurveyTargetingParams(surveyRow, country);
  const partnerMatch = matchProfile;

  const completedList = [...history.completedOfferIds];
  const loaded = await loadRegisteredOffers({
    userId,
    env,
    ip,
    userAgent,
    lang,
    req,
    country,
    city: cityOf(req),
    surveyCompleted: completedFlag,
    completedOfferIds: completedList,
    skipProviders,
    surveyTargeting,
    partnerMatch,
  });

  // Union live adapter offers with stocked catalog offers (preferring live on exact provider:offer_id collision,
  // then deduping cross-provider titles by effective yield).
  const byExactId = new Map();
  for (const catOffer of catalogNormalized) {
    if (!approved || approved.has(catOffer.id)) byExactId.set(catOffer.id, catOffer);
  }
  for (const liveOffer of loaded.offers) {
    if (!liveOffer) continue;
    if (approved && !['smarter', 'smarterpoker'].includes(liveOffer.provider)) continue;
    if (reviewedOnly && !['smarter', 'smarterpoker'].includes(liveOffer.provider) && !publishableTask(liveOffer)) continue;
    const prev = byExactId.get(liveOffer.id);
    if (!prev || (liveOffer.payoutDiamonds || 0) >= (prev.payoutDiamonds || 0)) {
      byExactId.set(liveOffer.id, liveOffer);
    }
  }

  const clientDevice = detectClientDevice(userAgent, surveyRow);
  const targeting = { country, device: clientDevice, storeSafe };

  // Desktop can inspect reviewed phone requirements without acquiring a
  // launch URL. Never use this exception for start, launch or native clients.
  const previewIds = new Set();
  const canPreview = (offer) => reviewedOnly && !storeSafe && clientDevice === 'desktop'
    && country === CATALOG_COUNTRY && catalogIds.has(offer.id) && approved.has(offer.id)
    && ['ios', 'android'].some((device) => offer.devices?.includes(device)
      && offerReachableForPlayer(offer, { ...targeting, device }));

  const unioned = filterOffersByKill([...byExactId.values()], killState).filter((offer) => {
    if (!offer) return false;
    if (offer.hidden_reason === 'low_player_rating') return false;
    // Before the duplicates are settled, so a copy closed here never replaces an open one.
    if (!offerReachableForPlayer(offer, targeting)) {
      if (!canPreview(offer)) return false;
      previewIds.add(offer.id);
    }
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

  // Keep a preview from displacing a playable campaign at deduplication.
  const playable = unioned.filter((offer) => !previewIds.has(offer.id));
  const previews = unioned.filter((offer) => previewIds.has(offer.id));
  const unpaidDropped = dropHiddenHostedWalls(
    [
      ...dedupeOffersByPayAndReliability(dropUnpaidOffers(playable, env)),
      ...dedupeOffersByPayAndReliability(dropUnpaidOffers(previews, env)),
    ],
  );
  const featuredKept = unpaidDropped.filter((offer) => isFeaturedPlayerSurvey(offer));
  const gated = applyCuratedQualityGate(
    unpaidDropped.filter((offer) => !isFeaturedPlayerSurvey(offer)),
  );

  const paidOfferIds = new Set(
    (Array.isArray(globalOutcomeRows) ? globalOutcomeRows : [])
      .filter((row) => row?.event === 'credit' && Number(row.diamonds) > 0)
      .map((row) => `${row.provider}:${cleanRawOfferId(row.provider, row.offer_id)}`.toLowerCase()),
  );

  const withPicture = new Set((Array.isArray(playerCatalogRows) ? playerCatalogRows : []).filter((row) => row?.app_image).map((row) => row.id));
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
    [...featuredKept, ...gated]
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
        const warnings = warningsOf(withArt);
        const firstPayout = firstPayoutOf({ milestones });
        // A hold is decided on each payment, so the largest step is what counts.
        const largestPayment = Math.max(0, ...payingMilestones(milestones).map((m) => m.payoutDiamonds)) || withArt.payoutDiamonds;
        // The partner's own address for the picture stays on the server.
        const { partnerImage: _partnerImage, ...shown } = withArt;
        return {
          ...shown,
          appImage: withPicture.has(withArt.id) ? appImagePath(withArt.id) : null,
          effort: effortOf(withArt, warnings),
          firstPayout,
          toDo: whatToDo({ ...withArt, milestones }, { device: clientDevice, ownSurvey: isFeaturedPlayerSurvey(withArt) }),
          warnings,
          moneyTask: isMoneyTask(warnings),
          holdDays: isFeaturedPlayerSurvey(withArt) ? null : holdDaysFor(largestPayment) || null,
          deviceMatch: deviceMatchOf(withArt, clientDevice),
          paidBefore: paidOfferIds.has(offerKeyLower),
          title: cleanMicroTaskTitle(withArt.title),
          description: describeMicroTask(withArt),
          details: isFeaturedPlayerSurvey(withArt) ? '' : taskDetails(withArt),
          ...(catalogIds.has(withArt.id) || isFeaturedPlayerSurvey(withArt)
            ? {}
            : { listingProof: listingProof({ userId, provider: withArt.provider, offerId: withArt.id, diamonds: withArt.payoutDiamonds, repeatable: withArt.repeatable === true }, env) }),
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
  const outcomeRows = Array.isArray(globalOutcomeRows) && globalOutcomeRows.length
    ? globalOutcomeRows
    : (Array.isArray(activityRows) ? activityRows : []);
  const summaries = summariesByOfferKey(summarizeOfferActivity(outcomeRows));
  const funnels = funnelsByOfferKey(summarizeOfferFunnels(outcomeRows));
  const thumbsByKey = thumbsFromRatings(playerRatingRows);
  const ranked = decorated.map((offer) => {
    const summary = summaryForOffer(summaries, offer);
    const funnel = funnelForOffer(funnels, offer);
    const thumbs = thumbsByKey.get(ratingKeyOf(offer));
    const catalogSummary = summary || {
      starts: 0,
      credits: 0,
      creditedPlayers: 0,
      diamonds: 0,
      durations: offer.measuredMedianMinutes ? Array(5).fill(offer.measuredMedianMinutes) : [],
      medianMinutes: offer.measuredMedianMinutes ?? null,
    };
    const stats = displayStats({
      ...offer,
      claimedMinutes: offer.claimedMinutes ?? offer.estimatedMinutes,
      conversion: offer.conversion,
    }, catalogSummary);
    if (isFeaturedPlayerSurvey(offer) && stats.timeSource === 'partner') {
      stats.timeSource = 'measured';
      stats.timeLabel = stats.estimatedMinutes ? `${Math.max(1, Math.round(stats.estimatedMinutes))} Min` : '';
    }
    return {
      ...offer,
      ...stats,
      valueScore: realValueScore(offer, summary),
      qualityScore: offerQualityScore(offer, funnel, catalogSummary),
      funnel: funnel ? {
        viewed: funnel.viewed,
        clicked: funnel.clicked,
        started: funnel.started,
        credited: funnel.credited,
      } : null,
      thumbsUp: thumbs?.up || 0,
      thumbsDown: thumbs?.down || 0,
    };
  }).filter((offer) => {
    if (isFeaturedPlayerSurvey(offer)) return true;
    if (shouldAutoHideDislikedOffer({ count: (offer.thumbsUp || 0) + (offer.thumbsDown || 0), down: offer.thumbsDown })) {
      return false;
    }
    return !intelligenceHideDecision(offer, funnelForOffer(funnels, offer)).hide;
  });
  const phonePreviews = ranked.filter((offer) => previewIds.has(offer.id) && canPreview(offer))
    .sort(compareByQuality)
    .map(({ clickUrl, startUrl, listingProof, ...offer }) => ({ ...offer, deviceMatch: false }));
  const pinned = pinFeaturedOffers(ranked.filter((offer) => !previewIds.has(offer.id)).sort(compareByQuality));
  const offers = filterOffersForPlayer(filterStoreSafeOffers(pinned.offers, storeSafe), targeting)
    .map((offer, index) => ({ ...offer, serverRank: index }));
  if (storeSafe && pinned.featured && !allowedInStoreSafeMode(pinned.featured)) {
    pinned.featured = offers.find((offer) => allowedInStoreSafeMode(offer)) || null;
  }

  const offerById = new Map(offers.map((offer) => [offer.id, offer]));
  const catalogOfferById = new Map(
    catalogNormalized.map((offer) => [offer.id, withFirstPartyHeroImage(offer)]),
  );

  // A click records the category at launch. Use current guidance when available
  // without changing the original activity, payout or credit status.
  const historyCategory = (item) => {
    const current = offerById.get(item.id) || catalogOfferById.get(item.id);
    return current?.category && current.category !== 'other' ? current.category : item.category;
  };
  const storedById = new Map((Array.isArray(catalogRows) ? catalogRows : []).map((row) => [row.id, row]));
  const inProgress = history.inProgress.map((item) => {
    const typicalCreditMinutes = latencyStats.typicalMinutesFor(item.provider, item.id);
    const source = offerById.get(item.id) || catalogOfferById.get(item.id) || null;
    const paidTokens = paidMilestonesByOffer.get(String(item.id || '').toLowerCase()) || null;
    let milestones = Array.isArray(source?.milestones) ? source.milestones : [];
    // A step hidden from new players still belongs on a card that already paid it.
    const paidHidden = hiddenMilestonesOf(storedById.get(item.id)).filter((step) => isMilestonePaid(step, paidTokens));
    if (paidHidden.length) milestones = [...milestones, ...paidHidden];
    let paidMilestones = 0;
    if (milestones.length > 0) {
      milestones = milestones.map((m) => {
        const isPaid = typeof m?.paid === 'boolean' ? m.paid : isMilestonePaid(m, paidTokens);
        if (isPaid) paidMilestones += 1;
        return { ...m, paid: isPaid };
      });
    }
    const ticket = ticketAnswer(ticketForOffer(ticketRows, item.provider, item.offerId));
    return withProgress({
      ...item,
      category: historyCategory(item),
      typicalCreditMinutes,
      ...(ticket || {}),
      ...(source?.payoutDiamonds > 0 ? { payoutDiamonds: source.payoutDiamonds, diamonds: source.payoutDiamonds } : {}),
      ...(milestones.length > 0 ? { milestones, paidMilestones, paidMilestonesCount: paidMilestones } : {}),
      ...(source?.image ? { image: source.image } : {}),
      ...(source?.requirements ? { requirements: source.requirements } : {}),
      ...(source?.description ? { description: source.description } : {}),
      ...(source?.clickUrl && (!approved || offerById.has(item.id)) ? { startUrl: source.clickUrl } : {}),
    }, source, now);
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
    ledgerRows: (Array.isArray(ledgerRows) ? ledgerRows : []).filter((row) => SETTLED_STATUSES.has(statusOf(row))),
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
    phonePreviews,
    completed: history.completed.map((item) => ({ ...item, category: historyCategory(item) })),
    inProgress,
    holds: holdRowsFromLedger(ledgerRows, playerCatalogRows),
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
    surveysPending: loaded.pending,
    cached: false,
    generatedAt: new Date(now).toISOString(),
    storeSafe,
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

  // A list that still waits for surveys is not kept, or the next read would miss them.
  if (OFFERWALL_ADAPTERS.length > 0 && !loaded.pending) {
    writeOfferFeedCache(key, value, now, loaded.madeAt ?? now);
  }
  return value;
}
