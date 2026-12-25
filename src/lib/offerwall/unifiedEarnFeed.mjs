/**
 * Client helpers for the unified Earn Diamonds sortable menu.
 * GET /api/offerwall/feed returns:
 *   { userId, dailyCap, unlimited, categories: [{id,label,count}],
 *     offers: [NormalizedOffer], completed, inProgress,
 *     failures, providers, cached, generatedAt }
 */

import {
  OFFER_CATEGORIES,
  categoryLabel as baseCategoryLabel,
  statedOfferMinutes,
  normalizeMilestones,
} from './adapters/contract.mjs';
import { EFFORT_LABELS, compareByEffort } from './guidance.mjs';
import { cleanMicroTaskTitle, describeMicroTask, plainPartnerText } from './ratings.mjs';
import { SCREENOUT_DISCLOSURE } from './screenout.mjs';
import { dedupeAdjacentOfferArt } from './microTaskArt.mjs';

export { EFFORT_LABELS, dedupeAdjacentOfferArt };

export const QUICK_FILTER_PRESETS = Object.freeze([
  Object.freeze({ id: 'quick_wins', label: 'Quick Wins (< 5 Min)' }),
  Object.freeze({ id: 'high_reward', label: '1,000+ Diamonds' }),
  Object.freeze({ id: 'top_rated', label: 'Top Rated (4.5+)' }),
  Object.freeze({ id: 'saved', label: 'Saved' }),
]);

export function buildEarnDiamondsDeepLink(
  { category = '', sort = '', quick = '', offer = '' } = {},
  basePath = '/hub/smarter-rewards',
) {
  const params = new URLSearchParams();
  if (category) params.set('category', String(category).trim());
  if (sort && normalizeSortId(sort) !== DEFAULT_SORT_ID) {
    params.set('sort', normalizeSortId(sort));
  }
  if (quick) params.set('quick', String(quick).trim());
  if (offer) params.set('offer', String(offer).trim());
  const qs = params.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

export function formatRemainingClaimCountdown(remainingHours) {
  const hoursFloat = Number(remainingHours);
  if (!Number.isFinite(hoursFloat) || hoursFloat <= 0) return '0h 0m';
  const totalMinutes = Math.max(0, Math.round(hoursFloat * 60));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${mins}m`;
}

export const FEED_PATH = '/api/offerwall/feed';
export const LAUNCH_PATH = '/api/offerwall/launch';
export const ACTIVITY_PATH = '/api/offerwall/activity';
export const MISSING_CLAIM_PATH = '/api/offerwall/missing-claim';
export const RATE_PATH = '/api/offerwall/rate';
export const SAVED_PATH = '/api/offerwall/saved';
export const DAILY_CAP_DEFAULT = null;
export const QUICK_WIN_MINUTES = 5;
export const PAGE_SIZE = 48;
export const SURVEY_DISCLOSURE = SCREENOUT_DISCLOSURE;

export const RELIABLE_CATEGORY_IDS = Object.freeze([
  'videos',
  'app-installs',
  'games',
  'signups',
]);

export const SORT_OPTIONS = Object.freeze([
  { id: 'easy', label: 'Easiest First' },
  { id: 'reward_desc', label: 'Earn: High To Low' },
  { id: 'reward_asc', label: 'Earn: Low To High' },
  { id: 'time_asc', label: 'Time Needed: Low To High' },
  { id: 'time_desc', label: 'Time Needed: High To Low' },
  { id: 'rating_desc', label: 'Highest Rated' },
  { id: 'rate', label: 'Best Diamonds Per Minute' },
  { id: 'success', label: 'Highest Likelihood' },
  { id: 'for_you', label: 'For You' },
  { id: 'recommended', label: 'Matched For You' },
  { id: 'newest', label: 'Newest' },
]);

export const DEFAULT_SORT_ID = 'easy';

const SORT_ALIASES = Object.freeze({
  easy: 'easy',
  reward: 'reward_desc',
  reward_desc: 'reward_desc',
  reward_asc: 'reward_asc',
  fastest: 'time_asc',
  time_asc: 'time_asc',
  time_desc: 'time_desc',
  rating: 'rating_desc',
  rating_desc: 'rating_desc',
  rate: 'rate',
  success: 'success',
  recommended: 'recommended',
  for_you: 'for_you',
  foryou: 'for_you',
  newest: 'newest',
});

export function normalizeSortId(raw) {
  const key = String(raw || '').trim().toLowerCase();
  return SORT_ALIASES[key] || DEFAULT_SORT_ID;
}

export const EARN_MENU_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'surveys', label: 'Surveys' }),
  Object.freeze({ id: 'games', label: 'Games' }),
  Object.freeze({ id: 'app-installs', label: 'App Installs' }),
  Object.freeze({ id: 'videos', label: 'Videos' }),
  Object.freeze({ id: 'signups', label: 'Sign-Ups' }),
  Object.freeze({ id: 'quizzes', label: 'Quizzes' }),
  Object.freeze({ id: 'other', label: 'Other' }),
]);

export const DURATION_BUCKETS = Object.freeze([
  { id: 'quick', label: 'Under 5 Min', max: 5 },
  { id: 'short', label: '5-15 Min', min: 5, max: 15 },
  { id: 'medium', label: '15-30 Min', min: 15, max: 30 },
  { id: 'long', label: '30+ Min', min: 30 },
]);

export const DEVICE_FILTERS = Object.freeze([
  { id: 'my_device', label: 'My Device' },
  { id: 'ios', label: 'iOS' },
  { id: 'android', label: 'Android' },
  { id: 'desktop', label: 'Desktop' },
]);

export const FEED_PREFS_KEY = 'smarter-earn-feed-prefs';
export const FEED_FAVORITES_KEY = 'smarter-earn-feed-favorites';
export const FEED_STARTED_KEY = 'smarter-earn-feed-started';

export const FEED_CATEGORIES = OFFER_CATEGORIES;

export function categoryLabel(id) {
  if (id === 'signups') return 'Sign-Ups';
  return EARN_MENU_CATEGORIES.find((item) => item.id === id)?.label || baseCategoryLabel(id);
}

export function detectBrowserDevice(userAgent = '') {
  const ua = String(
    userAgent || (typeof navigator !== 'undefined' ? navigator.userAgent : ''),
  ).toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/android/.test(ua)) return 'android';
  return 'desktop';
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export function diamondsOf(offer) {
  const amount = finiteNumber(offer?.payoutDiamonds ?? offer?.diamonds);
  return amount === null ? 0 : Math.max(0, Math.floor(amount));
}

/** Minutes the task takes, or null when nobody has said. */
export function minutesOf(offer) {
  const amount = finiteNumber(offer?.estimatedMinutes);
  if (amount !== null && amount > 0) return amount;
  return statedOfferMinutes(offer);
}

/** "8 Min", or an empty string when the time is unknown. */
export function minutesLabel(offer) {
  const minutes = minutesOf(offer);
  return minutes === null ? '' : `${Math.max(1, Math.round(minutes))} Min`;
}

/** Shorter first (or longer first). A task with no known time always comes last. */
function compareMinutes(left, right, direction = 1) {
  const a = minutesOf(left);
  const b = minutesOf(right);
  if (a === null || b === null) return Number(a === null) - Number(b === null);
  return (a - b) * direction;
}

/** Average player stars, or null when no player has rated the task. */
export function playerStarsOf(offer) {
  const rating = finiteNumber(offer?.rating);
  const count = finiteNumber(offer?.ratingCount ?? offer?.rating_count);
  if (rating === null || rating < 1 || rating > 5 || count === null || count < 1) return null;
  return Math.round(rating * 10) / 10;
}

export function ratingCountLabel(offer) {
  const count = Math.floor(Number(offer?.ratingCount) || 0);
  return `${count.toLocaleString('en-US')} Player Rating${count === 1 ? '' : 's'}`;
}

export function diamondsPerMinute(offer) {
  const minutes = minutesOf(offer);
  return minutes === null ? 0 : diamondsOf(offer) / minutes;
}

export function isSurveyOffer(offer) {
  return String(offer?.category || '') === 'surveys' || offer?.kind === 'wall';
}

const FEATURED_SURVEY_TITLE = /smarter\.?poker\s+player\s+survey/i;
const HOSTED_WALL_HOST = /(^|\.)(admantum\.com|offerwall\.gg|rewardtym\.online)$/i;
const PAYMENT_REQUIRED = /\b(credit\s*card|deposit|purchase|buy\s+now|subscribe|subscription|paid\s+trial|payment\s+required|requires?\s+payment|wager|loans?|mortgages?|refi(?:nance|nancing|menow)?|cash\s+advances?|credit\s+genie|klover|link\s+your\s+bank\s+account|(?:insurance|auto|car|home|life|health)\s+quote|get\s+an?\s+(?:(?:auto|car|home|life|health|insurance)\s+)?quote|(?:check|try|trial|sign\s*up)\b[^.]{0,40}\bfor\s+\$\d+)/i;
const GAMBLING_TEXT = /\b(gambling|casino|sportsbook|slot\s*machine|slots?\b|poker\s*room|real[\s-]?money|win\s+real\s+(?:cash|money)|sweepstakes?|betting|wager|place\s+your\s+bets?|roulette|blackjack|lottery|zerdice)\b/i;
const THIRD_PARTY_AD_TEXT = /\b(banner\s*ad|display\s*ad|third[\s-]?party\s*ad|interstitial\s*ad|pop[\s-]?under|advertisement|zerads)\b/i;

export function isFeaturedPlayerSurvey(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.featured === true && isSurveyOffer(offer)) return true;
  const provider = String(offer.provider || '').trim().toLowerCase();
  if (
    provider === 'smarterpoker'
    || provider === 'smarter'
    || provider === 'player-survey'
    || provider === 'smarter-survey'
  ) {
    return true;
  }
  return FEATURED_SURVEY_TITLE.test(String(offer.title || ''));
}

export function isOfferwallGgHostedWallUrl(raw) {
  try {
    const url = new URL(String(raw || ''));
    if (!/(^|\.)offerwall\.gg$/i.test(url.hostname)) return false;
    return /^\/wall\/[^/]+\/?$/i.test(url.pathname);
  } catch {
    return false;
  }
}

export function isHostedWallOffer(offer) {
  if (!offer || typeof offer !== 'object') return false;
  const provider = String(offer.provider || '').trim().toLowerCase();
  if (
    offer.kind === 'wall'
    && (
      provider === 'admantum'
      || provider === 'offerwallgg'
      || provider === 'rewardtym'
      || provider === 'gemiad'
      || provider === 'mylead'
    )
  ) {
    return true;
  }
  if (isOfferwallGgHostedWallUrl(offer.clickUrl)) return true;
  try {
    const url = new URL(String(offer.clickUrl || ''));
    const host = url.hostname.toLowerCase();
    if (HOSTED_WALL_HOST.test(host) && offer.kind === 'wall') return true;
    if (provider === 'admantum' && /(^|\.)admantum\.com$/i.test(host) && /\/offers\/?$/i.test(url.pathname)) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function offerText(offer) {
  return `${offer?.title || ''} ${offer?.description || ''} ${offer?.category || ''}`;
}

export function isGamblingOffer(offer) {
  return GAMBLING_TEXT.test(offerText(offer));
}

export function isThirdPartyAdOffer(offer) {
  return THIRD_PARTY_AD_TEXT.test(offerText(offer));
}

export function offerRequiresPayment(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.requiresPayment === true || offer.paymentRequired === true) return true;
  return PAYMENT_REQUIRED.test(`${offer.title || ''} ${offer.description || ''}`);
}

export function keepFeedOffer(offer) {
  if (!offer) return false;
  if (isFeaturedPlayerSurvey(offer)) return true;
  if (isHostedWallOffer(offer)) return false;
  if (offerRequiresPayment(offer)) return false;
  if (isGamblingOffer(offer)) return false;
  if (isThirdPartyAdOffer(offer)) return false;
  return true;
}

export function pinFeaturedSurvey(offers) {
  const rows = Array.isArray(offers) ? [...offers] : [];
  const featured = [];
  const rest = [];
  for (const offer of rows) {
    if (isFeaturedPlayerSurvey(offer)) featured.push(offer);
    else rest.push(offer);
  }
  return [...featured, ...rest];
}

export function isQuickWin(offer) {
  const minutes = minutesOf(offer);
  return minutes !== null && minutes < QUICK_WIN_MINUTES;
}

function createdAtValue(offer) {
  const raw = offer?.createdAt || offer?.created_at || '';
  const time = Date.parse(raw);
  return Number.isFinite(time) ? time : 0;
}

export function successRateOf(offer) {
  const raw = offer?.successRate ?? offer?.conversion ?? offer?.conversionRate ?? offer?.completionRate ?? offer?.payoutLikelihood;
  const amount = finiteNumber(raw);
  if (amount !== null && amount > 0) {
    return amount > 1 ? Math.min(100, amount) : Math.max(0, amount * 100);
  }
  return 0;
}

export function durationBucketOf(offer) {
  const minutes = minutesOf(offer);
  if (minutes === null) return '';
  if (minutes < 5) return 'quick';
  if (minutes < 15) return 'short';
  if (minutes < 30) return 'medium';
  return 'long';
}

export function offerMatchesDevice(offer, device, userAgent = '') {
  if (!device) return true;
  const effectiveDevice = device === 'my_device' ? detectBrowserDevice(userAgent) : device;
  const devices = Array.isArray(offer?.devices) ? offer.devices.map((item) => String(item).toLowerCase()) : [];
  if (!devices.length) return true;
  if (effectiveDevice === 'desktop') return devices.includes('desktop') || devices.includes('web');
  return devices.includes(effectiveDevice);
}

export function offerMatchesSearch(offer, query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return true;
  const hay = `${offer?.title || ''} ${offer?.description || ''} ${offer?.category || ''} ${offer?.providerName || ''} ${offer?.provider || ''}`.toLowerCase();
  return hay.includes(needle);
}

export function hideCompletedOffers(offers, completed = []) {
  const done = new Set(
    (Array.isArray(completed) ? completed : [])
      .filter((row) => String(row?.status || '') !== 'reversed')
      .map((row) => String(row?.id || row?.offerId || row?.offer_id || '').trim())
      .filter(Boolean),
  );
  return (Array.isArray(offers) ? offers : []).filter((offer) => {
    if (!offer) return false;
    if (offer.repeatable) return true;
    return !done.has(String(offer.id || ''));
  });
}

export function offerStatus(offer, { startedIds = [], completedIds = [] } = {}) {
  const id = String(offer?.id || '');
  if (offer?.completed || completedIds.includes(id)) return 'Completed';
  if (offer?.pending) return 'Pending Credit';
  if (offer?.inProgress || startedIds.includes(id)) return 'In Progress';
  return 'Start';
}

function compareIds(left, right) {
  return String(left?.id || left?.title || '').localeCompare(String(right?.id || right?.title || ''));
}

export function sortOffers(offers, sort = DEFAULT_SORT_ID) {
  const mode = normalizeSortId(sort);
  const rows = Array.isArray(offers) ? [...offers] : [];
  // The feed's own order. The survey is pinned by the caller.
  if (mode === 'easy') return rows.sort(compareByEffort);
  rows.sort((left, right) => {
    if (mode === 'reward_desc') {
      return diamondsOf(right) - diamondsOf(left)
        || compareMinutes(left, right)
        || compareIds(left, right);
    }
    if (mode === 'reward_asc') {
      return diamondsOf(left) - diamondsOf(right)
        || compareMinutes(left, right)
        || compareIds(left, right);
    }
    if (mode === 'time_asc') {
      return compareMinutes(left, right)
        || diamondsOf(right) - diamondsOf(left)
        || compareIds(left, right);
    }
    if (mode === 'time_desc') {
      return compareMinutes(left, right, -1)
        || diamondsOf(right) - diamondsOf(left)
        || compareIds(left, right);
    }
    if (mode === 'rating_desc') {
      return (playerStarsOf(right) || 0) - (playerStarsOf(left) || 0)
        || (Number(right?.ratingCount) || 0) - (Number(left?.ratingCount) || 0)
        || diamondsOf(right) - diamondsOf(left)
        || compareIds(left, right);
    }
    if (mode === 'newest') {
      return createdAtValue(right) - createdAtValue(left)
        || diamondsOf(right) - diamondsOf(left)
        || compareIds(left, right);
    }
    if (mode === 'success') {
      return successRateOf(right) - successRateOf(left)
        || diamondsPerMinute(right) - diamondsPerMinute(left)
        || diamondsOf(right) - diamondsOf(left)
        || compareIds(left, right);
    }
    if (mode === 'for_you') {
      return (Number(right?.forYouScore) || 0) - (Number(left?.forYouScore) || 0)
        || diamondsOf(right) - diamondsOf(left)
        || compareIds(left, right);
    }
    if (mode === 'recommended') {
      const recDelta = Number(Boolean(right?.recommended)) - Number(Boolean(left?.recommended));
      if (recDelta !== 0) return recDelta;
      return diamondsOf(right) - diamondsOf(left)
        || compareMinutes(left, right)
        || compareIds(left, right);
    }
    // 'rate': Best Diamonds Per Minute
    return diamondsPerMinute(right) - diamondsPerMinute(left)
      || diamondsOf(right) - diamondsOf(left)
      || compareIds(left, right);
  });
  return rows;
}

export function stepsOf(offer) {
  if (Array.isArray(offer?.milestones) && offer.milestones.length > 0) {
    return offer.milestones
      .map((m) => {
        const title = String(m?.title || '').trim();
        const pts = Math.max(0, Math.floor(Number(m?.payoutDiamonds) || 0));
        if (!title) return '';
        return pts > 0 ? `${title} (+${pts} Diamonds)` : title;
      })
      .filter(Boolean);
  }
  const raw = offer?.steps ?? offer?.requirements ?? offer?.instructions;
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  const text = plainPartnerText(raw);
  if (text) return [text];
  const description = String(offer?.description || '').trim();
  return description ? [description] : [];
}

export function providerVia(offer, providers = []) {
  const named = String(offer?.providerName || '').trim();
  if (named) return named;
  const id = String(offer?.provider || '').trim();
  const match = (Array.isArray(providers) ? providers : []).find((row) => row && row.id === id);
  return String(match?.name || id).trim();
}

/** What the server says a task takes. Nothing is worked out here. */
function guidanceOf(input) {
  const first = input.firstPayout && typeof input.firstPayout === 'object' ? input.firstPayout : null;
  const firstDiamonds = Math.floor(finiteNumber(first?.diamonds) || 0);
  const holdDays = Math.floor(finiteNumber(input.holdDays) || 0);
  return {
    effort: Object.hasOwn(EFFORT_LABELS, String(input.effort)) ? String(input.effort) : '',
    firstPayout: firstDiamonds > 0 && first.title ? { title: String(first.title), diamonds: firstDiamonds } : null,
    warnings: Array.isArray(input.warnings) ? input.warnings.map(String) : [],
    toDo: Array.isArray(input.toDo) ? input.toDo.map(String).filter(Boolean) : [],
    moneyTask: Boolean(input.moneyTask),
    holdDays: holdDays > 0 ? holdDays : null,
    deviceMatch: input.deviceMatch !== false,
    paidBefore: Boolean(input.paidBefore),
  };
}

export function normalizeOfferRow(input, providers = []) {
  if (!input || typeof input !== 'object') return null;
  const id = String(input.id || '').trim();
  const title = String(input.title || '').trim();
  if (!id || !title) return null;
  const diamonds = diamondsOf(input);
  if (diamonds <= 0) return null;
  const category = String(input.category || 'other');
  const provider = String(input.provider || '').trim();
  const milestones = Array.isArray(input.milestones)
    ? input.milestones
        .map((m, idx) => ({
          ...(m?.id ? { id: String(m.id) } : { id: String(idx + 1) }),
          title: String(m?.title || m?.name || '').trim(),
          payoutDiamonds: Math.max(0, Math.floor(Number(m?.payoutDiamonds ?? m?.diamonds) || 0)),
          paid: Boolean(m?.paid),
        }))
        .filter((m) => m.title)
    : normalizeMilestones(input.events, {}, provider).map((m) => ({ ...m, paid: false }));
  const paidMilestonesCount = finiteNumber(input.paidMilestonesCount) !== null
    ? Math.max(0, Math.floor(Number(input.paidMilestonesCount)))
    : milestones.filter((m) => m.paid).length;
  const typicalCreditMinutes = finiteNumber(input.typicalCreditMinutes);
  const fastCredit = Boolean(input.fastCredit || (typicalCreditMinutes !== null && typicalCreditMinutes > 0 && typicalCreditMinutes <= 15));
  const estimatedMinutes = minutesOf(input);
  const previousPayoutRaw = finiteNumber(input.previousPayoutDiamonds ?? input.previous_payout_diamonds);
  const previousPayoutDiamonds = previousPayoutRaw !== null && previousPayoutRaw > 0
    ? Math.floor(previousPayoutRaw)
    : null;
  const cleanTitle = cleanMicroTaskTitle(title);
  const rating = playerStarsOf(input);
  const ratingCount = rating === null ? 0 : Math.floor(Number(input.ratingCount ?? input.rating_count));
  const description = describeMicroTask({
    ...input,
    id,
    provider,
    title: cleanTitle,
    category,
    payoutDiamonds: diamonds,
    estimatedMinutes,
    milestones,
  });
  return {
    id,
    provider,
    title: cleanTitle,
    description,
    details: String(input.details || '').trim(),
    listingProof: String(input.listingProof || ''),
    image: String(input.image || '').trim(),
    partnerImage: String(input.partnerImage || '').trim(),
    category,
    payoutDiamonds: diamonds,
    estimatedMinutes,
    devices: Array.isArray(input.devices) ? input.devices.map(String) : [],
    repeatable: Boolean(input.repeatable),
    clickUrl: String(input.clickUrl || '').trim(),
    kind: input.kind === 'wall' ? 'wall' : 'offer',
    providerName: providerVia({ ...input, provider }, providers),
    pending: Boolean(input.pending),
    completed: Boolean(input.completed),
    inProgress: Boolean(input.inProgress || input.in_progress),
    featured: Boolean(input.featured),
    recommended: Boolean(input.recommended),
    ...guidanceOf(input),
    payoutBoosted: Boolean(input.payoutBoosted),
    previousPayoutDiamonds,
    endingSoon: Boolean(input.endingSoon),
    previouslyInstalled: Boolean(input.previouslyInstalled),
    forYouScore: finiteNumber(input.forYouScore) ?? 0,
    matchReason: String(input.matchReason || '').trim(),
    rating,
    ratingCount,
    playerRatingsCount: Math.max(0, Math.floor(finiteNumber(input.playerRatingsCount) || 0)),
    userRating: finiteNumber(input.userRating),
    conversion: finiteNumber(input.conversion),
    successRate: successRateOf(input),
    createdAt: input.createdAt || input.created_at || '',
    typicalCreditMinutes: typicalCreditMinutes !== null && typicalCreditMinutes > 0 ? Math.round(typicalCreditMinutes) : null,
    fastCredit,
    paidMilestonesCount,
    milestones,
    steps: stepsOf({ ...input, description, milestones }),
  };
}

function asList(value) {
  return Array.isArray(value) ? value : [];
}

export function readFeedPayload(payload) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const providers = asList(source.providers).map((row) => ({
    id: String(row?.id || '').trim(),
    name: String(row?.name || row?.id || '').trim(),
    ok: row?.ok !== false,
    count: Number.isFinite(Number(row?.count)) ? Number(row.count) : 0,
  })).filter((row) => row.id);
  const featuredRow = source.featured ? normalizeOfferRow(source.featured, providers) : null;
  const offers = asList(source.offers)
    .map((row) => normalizeOfferRow(row, providers))
    .filter(Boolean)
    .filter(keepFeedOffer);
  if (featuredRow && keepFeedOffer(featuredRow) && !offers.some((offer) => offer.id === featuredRow.id)) {
    offers.unshift(featuredRow);
  }
  const pending = asList(source.pending).map((row) => normalizeOfferRow(row, providers)).filter(Boolean);
  const pendingIds = new Set(pending.map((offer) => offer.id));
  const completed = asList(source.completed).map((row, index) => ({
    id: String(row?.id || row?.offerId || row?.offer_id || `completed-${index}`),
    provider: String(row?.provider || '').trim(),
    title: String(row?.title || 'Offer'),
    diamonds: Math.max(0, Math.floor(finiteNumber(row?.payoutDiamonds ?? row?.diamonds) || 0)),
    status: String(row?.status || 'credited'),
    stage: String(row?.stage || ''),
    stageNote: String(row?.stageNote || ''),
    completedAt: row?.completedAt || row?.createdAt || row?.created_at || '',
    createdAt: row?.createdAt || row?.completedAt || row?.created_at || '',
    providerName: providerVia(row, providers),
  }));
  const inProgress = asList(source.inProgress).map((row, index) => {
    const provider = String(row?.provider || '').trim();
    const rawId = String(row?.id || row?.offerId || row?.offer_id || `in-progress-${index}`);
    const fullId = provider && !rawId.startsWith(`${provider}:`) ? `${provider}:${rawId}` : rawId;
    const matchedOffer = offers.find((o) => o.id === fullId) || null;
    const payoutDiamonds = Math.max(
      0,
      Math.floor(finiteNumber(row?.payoutDiamonds ?? row?.diamonds ?? matchedOffer?.payoutDiamonds) || 0),
    );
    return {
      id: fullId,
      offerId: String(row?.offerId || row?.offer_id || rawId).replace(new RegExp(`^${provider}:`), ''),
      provider,
      providerName: providerVia({ ...row, provider }, providers),
      title: String(row?.title || matchedOffer?.title || 'Micro Task'),
      category: String(row?.category || matchedOffer?.category || 'other'),
      payoutDiamonds,
      diamonds: payoutDiamonds,
      estimatedMinutes: minutesOf(row) ?? matchedOffer?.estimatedMinutes ?? null,
      startedAt: String(row?.startedAt || row?.created_at || ''),
      ageHours: finiteNumber(row?.ageHours) || 0,
      remainingClaimHours: finiteNumber(row?.remainingClaimHours) !== null
        ? Math.max(0, Number(row.remainingClaimHours))
        : Math.max(0, Math.round((24 - (finiteNumber(row?.ageHours) || 0)) * 10) / 10),
      typicalCreditMinutes: finiteNumber(row?.typicalCreditMinutes) ?? matchedOffer?.typicalCreditMinutes ?? null,
      canClaimMissing: Boolean(row?.canClaimMissing),
      claimSubmitted: Boolean(row?.claimSubmitted),
      stage: String(row?.stage || ''),
      stageNote: String(row?.stageNote || ''),
      releaseAt: row?.releaseAt || null,
      milestones: Array.isArray(row?.milestones) && row.milestones.length > 0
        ? row.milestones
        : (matchedOffer?.milestones || []),
      paidMilestones: finiteNumber(row?.paidMilestones ?? row?.paidMilestonesCount)
        ?? matchedOffer?.paidMilestonesCount
        ?? 0,
      paidMilestonesCount: finiteNumber(row?.paidMilestonesCount ?? row?.paidMilestones)
        ?? matchedOffer?.paidMilestonesCount
        ?? 0,
      image: String(row?.image || matchedOffer?.image || '').trim(),
      startUrl: String(row?.startUrl || row?.clickUrl || matchedOffer?.clickUrl || '').trim(),
      clickUrl: String(row?.startUrl || row?.clickUrl || matchedOffer?.clickUrl || '').trim(),
    };
  });
  const inProgressIds = new Set(inProgress.map((item) => item.id));
  const visible = hideCompletedOffers(offers, completed);
  const marked = visible.map((offer) => ({
    ...offer,
    ...(pendingIds.has(offer.id) || offer.pending ? { pending: true } : {}),
    ...(inProgressIds.has(offer.id) || offer.inProgress ? { inProgress: true } : {}),
  }));
  const counts = Object.fromEntries(FEED_CATEGORIES.map((item) => [item.id, 0]));
  for (const offer of marked) {
    counts[offer.category] = (counts[offer.category] || 0) + 1;
  }
  const categories = FEED_CATEGORIES.map((item) => {
    const fromApi = asList(source.categories).find((row) => row && row.id === item.id);
    const count = Number.isFinite(Number(fromApi?.count)) ? Number(fromApi.count) : counts[item.id] || 0;
    return {
      id: item.id,
      label: String(fromApi?.label || item.label),
      count,
    };
  });
  const menuCategories = EARN_MENU_CATEGORIES.map((item) => ({
    id: item.id,
    label: item.label,
    count: counts[item.id] || 0,
  }));
  const earnedRaw = finiteNumber(source.earnedToday);
  const dailyCapRaw = finiteNumber(source.dailyCap);
  const dailyCap = dailyCapRaw !== null && dailyCapRaw > 0 ? Math.floor(dailyCapRaw) : null;
  const unlimited = source.unlimited === true || dailyCap === null;
  const failures = asList(source.failures).map((row) => ({
    provider: String(row?.provider || '').trim(),
    error: String(row?.error || '').trim(),
  })).filter((row) => row.provider);
  const streakSource = source.streak && typeof source.streak === 'object' ? source.streak : null;
  const streak = {
    currentDays: Math.max(0, Math.floor(finiteNumber(streakSource?.currentDays) || 0)),
    nextMilestoneDays: Math.max(0, Math.floor(finiteNumber(streakSource?.nextMilestoneDays) || 0)),
    nextBonusDiamonds: Math.max(0, Math.floor(finiteNumber(streakSource?.nextBonusDiamonds) || 0)),
    earnedTodayCount: Math.max(0, Math.floor(finiteNumber(streakSource?.earnedTodayCount) || 0)),
  };
  const refSource = source.referralProgress && typeof source.referralProgress === 'object' ? source.referralProgress : null;
  const referralProgress = {
    totalInvited: Math.max(0, Math.floor(finiteNumber(refSource?.totalInvited) || 0)),
    verifiedCount: Math.max(0, Math.floor(finiteNumber(refSource?.verifiedCount) || 0)),
    paidCount: Math.max(0, Math.floor(finiteNumber(refSource?.paidCount) || 0)),
    chipsPaid: Math.max(0, Math.floor(finiteNumber(refSource?.chipsPaid) || 0)),
  };
  const anomalies = asList(source.anomalies);
  return {
    userId: String(source.userId || ''),
    saved: source.savedKnown === true && Array.isArray(source.saved) ? source.saved.map(String) : null,
    featured: featuredRow && keepFeedOffer(featuredRow) ? featuredRow : marked.find(isFeaturedPlayerSurvey) || null,
    offers: pinFeaturedSurvey(sortOffers(marked, DEFAULT_SORT_ID)),
    pending,
    inProgress,
    quickWins: marked.filter(isQuickWin),
    completed,
    streak,
    referralProgress,
    anomalies,
    categories,
    menuCategories,
    availableCount: marked.length,
    earnedToday: earnedRaw === null ? null : Math.max(0, Math.floor(earnedRaw)),
    dailyCap,
    unlimited,
    failures,
    providers,
    cached: Boolean(source.cached),
    generatedAt: String(source.generatedAt || ''),
  };
}

/** Live counts shown inside the quick filter pills, under the active filters. */
export function quickFilterCounts(offers, { favoriteIds = [] } = {}) {
  const favSet = new Set(Array.isArray(favoriteIds) ? favoriteIds : []);
  const rows = Array.isArray(offers) ? offers : [];
  return {
    quick_wins: rows.filter((offer) => isQuickWin(offer)).length,
    high_reward: rows.filter((offer) => diamondsOf(offer) >= 1000).length,
    top_rated: rows.filter((offer) => (playerStarsOf(offer) || 0) >= 4.5).length,
    saved: rows.filter((offer) => favSet.has(offer.id)).length,
  };
}

export function filterOffers(offers, {
  category = '',
  device = '',
  duration = '',
  provider = '',
  query = '',
  quick = '',
  favoriteIds = [],
  userAgent = '',
} = {}) {
  const favSet = new Set(Array.isArray(favoriteIds) ? favoriteIds : []);
  return (Array.isArray(offers) ? offers : []).filter((offer) => {
    if (category && offer.category !== category) return false;
    if (provider && offer.provider !== provider) return false;
    if (duration && durationBucketOf(offer) !== duration) return false;
    if (quick === 'quick_wins' && !isQuickWin(offer)) return false;
    if (quick === 'high_reward' && diamondsOf(offer) < 1000) return false;
    if (quick === 'top_rated' && (playerStarsOf(offer) || 0) < 4.5) return false;
    if (quick === 'saved' && !favSet.has(offer.id)) return false;
    if (!offerMatchesDevice(offer, device, userAgent)) return false;
    if (!offerMatchesSearch(offer, query)) return false;
    return true;
  });
}

export function visibleOffers(feed, {
  category = '',
  sort = DEFAULT_SORT_ID,
  device = '',
  duration = '',
  provider = '',
  query = '',
  quick = '',
  favoriteIds = [],
  userAgent = '',
} = {}) {
  const mode = normalizeSortId(sort);
  const offers = hideCompletedOffers(feed?.offers, feed?.completed);
  const filtered = filterOffers(offers, { category, device, duration, provider, query, quick, favoriteIds, userAgent });
  const sorted = sortOffers(filtered, mode);
  // Strictly respect time_asc and time_desc ordering without pinning a 5-min survey out of time sequence.
  const ordered = (mode === 'time_asc' || mode === 'time_desc')
    ? sorted
    : pinFeaturedSurvey(sorted);
  return dedupeAdjacentOfferArt(ordered);
}

export function quickWinOffers(feed, {
  category = '',
  sort = 'rate',
  device = '',
  duration = '',
  provider = '',
  query = '',
} = {}) {
  const fromApi = Array.isArray(feed?.quickWins) ? feed.quickWins.filter(isQuickWin) : [];
  const source = hideCompletedOffers(
    fromApi.length ? fromApi : (feed?.offers || []).filter(isQuickWin),
    feed?.completed,
  );
  const filtered = filterOffers(source, { category, device, duration, provider, query });
  return sortOffers(filtered, sort);
}
