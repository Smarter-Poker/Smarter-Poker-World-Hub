/**
 * Client helpers for the unified Earn Diamonds feed.
 * GET /api/offerwall/feed returns:
 *   { userId, dailyCap, categories: [{id,label,count}], offers: [NormalizedOffer],
 *     failures, providers, cached, generatedAt }
 * NormalizedOffer: id, provider, title, description, image, category,
 * payoutDiamonds, estimatedMinutes, devices, repeatable, clickUrl, kind.
 */

import { OFFER_CATEGORIES, categoryLabel } from './adapters/contract.mjs';

export const FEED_PATH = '/api/offerwall/feed';
export const DAILY_CAP_DEFAULT = 5000;
export const QUICK_WIN_MINUTES = 5;
export const PAGE_SIZE = 12;
export const SURVEY_DISCLOSURE =
  'You may not qualify; if screened out you still get 50% of the listed Diamonds.';

export const RELIABLE_CATEGORY_IDS = Object.freeze([
  'videos',
  'app-installs',
  'games',
  'signups',
]);

export const SORT_OPTIONS = Object.freeze([
  { id: 'reward', label: 'Most Diamonds' },
  { id: 'fastest', label: 'Quickest' },
  { id: 'rate', label: 'Best Diamonds Per Minute' },
  { id: 'success', label: 'Highest Success Rate' },
  { id: 'newest', label: 'Newest' },
]);

export const DURATION_BUCKETS = Object.freeze([
  { id: 'quick', label: 'Under 5 Min', max: 5 },
  { id: 'short', label: '5 To 15 Min', min: 5, max: 15 },
  { id: 'medium', label: '15 To 30 Min', min: 15, max: 30 },
  { id: 'long', label: '30 Min Or More', min: 30 },
]);

export const DEVICE_FILTERS = Object.freeze([
  { id: 'ios', label: 'iOS' },
  { id: 'android', label: 'Android' },
  { id: 'desktop', label: 'Desktop' },
]);

export const FEED_PREFS_KEY = 'smarter-earn-feed-prefs';
export const FEED_FAVORITES_KEY = 'smarter-earn-feed-favorites';
export const FEED_STARTED_KEY = 'smarter-earn-feed-started';

export const FEED_CATEGORIES = OFFER_CATEGORIES;

function finiteNumber(value) {
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export function diamondsOf(offer) {
  const amount = finiteNumber(offer?.payoutDiamonds);
  return amount === null ? 0 : Math.max(0, Math.floor(amount));
}

export function minutesOf(offer) {
  const amount = finiteNumber(offer?.estimatedMinutes);
  if (amount === null || amount <= 0) return 0;
  return amount;
}

export function diamondsPerMinute(offer) {
  const minutes = minutesOf(offer);
  if (minutes <= 0) return 0;
  return diamondsOf(offer) / minutes;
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
  return minutes > 0 && minutes < QUICK_WIN_MINUTES;
}

function defaultCategoryRank(category) {
  if (RELIABLE_CATEGORY_IDS.includes(category)) return 0;
  if (category === 'surveys') return 2;
  return 1;
}

function createdAtValue(offer) {
  const raw = offer?.createdAt || offer?.created_at || '';
  const time = Date.parse(raw);
  return Number.isFinite(time) ? time : 0;
}

export function successRateOf(offer) {
  const raw = offer?.successRate ?? offer?.conversionRate ?? offer?.completionRate ?? offer?.payoutLikelihood;
  const amount = finiteNumber(raw);
  if (amount === null) return 0;
  return amount > 1 ? Math.min(100, amount) : Math.max(0, amount * 100);
}

export function durationBucketOf(offer) {
  const minutes = minutesOf(offer);
  if (minutes <= 0) return '';
  if (minutes < 5) return 'quick';
  if (minutes < 15) return 'short';
  if (minutes < 30) return 'medium';
  return 'long';
}

export function offerMatchesDevice(offer, device) {
  if (!device) return true;
  const devices = Array.isArray(offer?.devices) ? offer.devices.map((item) => String(item).toLowerCase()) : [];
  if (!devices.length) return true;
  if (device === 'desktop') return devices.includes('desktop') || devices.includes('web');
  return devices.includes(device);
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

export function sortOffers(offers, sort = 'rate') {
  const rows = Array.isArray(offers) ? [...offers] : [];
  rows.sort((left, right) => {
    if (sort === 'reward') {
      return diamondsOf(right) - diamondsOf(left)
        || String(left.title || '').localeCompare(String(right.title || ''));
    }
    if (sort === 'fastest') {
      const leftMinutes = minutesOf(left) || Number.POSITIVE_INFINITY;
      const rightMinutes = minutesOf(right) || Number.POSITIVE_INFINITY;
      return leftMinutes - rightMinutes || diamondsOf(right) - diamondsOf(left);
    }
    if (sort === 'newest') {
      return createdAtValue(right) - createdAtValue(left) || diamondsOf(right) - diamondsOf(left);
    }
    if (sort === 'success') {
      return successRateOf(right) - successRateOf(left) || diamondsPerMinute(right) - diamondsPerMinute(left);
    }
    if (sort === 'rate') {
      return diamondsPerMinute(right) - diamondsPerMinute(left) || diamondsOf(right) - diamondsOf(left);
    }
    const rank = defaultCategoryRank(left.category) - defaultCategoryRank(right.category);
    if (rank) return rank;
    return diamondsPerMinute(right) - diamondsPerMinute(left) || diamondsOf(right) - diamondsOf(left);
  });
  return rows;
}

export function stepsOf(offer) {
  const raw = offer?.steps ?? offer?.requirements ?? offer?.instructions;
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  const text = String(raw || '').trim();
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

export function normalizeOfferRow(input, providers = []) {
  if (!input || typeof input !== 'object') return null;
  const id = String(input.id || '').trim();
  const title = String(input.title || '').trim();
  if (!id || !title) return null;
  const diamonds = diamondsOf(input);
  if (diamonds <= 0) return null;
  const category = String(input.category || 'other');
  const provider = String(input.provider || '').trim();
  return {
    id,
    provider,
    title,
    description: String(input.description || '').trim(),
    image: String(input.image || '').trim(),
    category,
    payoutDiamonds: diamonds,
    estimatedMinutes: minutesOf(input) || null,
    devices: Array.isArray(input.devices) ? input.devices.map(String) : [],
    repeatable: Boolean(input.repeatable),
    clickUrl: String(input.clickUrl || '').trim(),
    kind: input.kind === 'wall' ? 'wall' : 'offer',
    providerName: providerVia({ ...input, provider }, providers),
    pending: Boolean(input.pending),
    completed: Boolean(input.completed),
    inProgress: Boolean(input.inProgress || input.in_progress),
    featured: Boolean(input.featured),
    successRate: successRateOf(input),
    createdAt: input.createdAt || input.created_at || '',
    steps: stepsOf(input),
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
    title: String(row?.title || 'Offer'),
    diamonds: Math.max(0, Math.floor(finiteNumber(row?.payoutDiamonds ?? row?.diamonds) || 0)),
    status: String(row?.status || 'completed'),
    createdAt: row?.createdAt || row?.created_at || '',
    providerName: providerVia(row, providers),
  }));
  const visible = hideCompletedOffers(offers, completed);
  const marked = visible.map((offer) => (
    pendingIds.has(offer.id) || offer.pending ? { ...offer, pending: true } : offer
  ));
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
  const earnedRaw = finiteNumber(source.earnedToday);
  const dailyCapRaw = finiteNumber(source.dailyCap);
  const dailyCap = dailyCapRaw === null ? DAILY_CAP_DEFAULT : Math.max(0, Math.floor(dailyCapRaw));
  const failures = asList(source.failures).map((row) => ({
    provider: String(row?.provider || '').trim(),
    error: String(row?.error || '').trim(),
  })).filter((row) => row.provider);
  return {
    userId: String(source.userId || ''),
    featured: featuredRow && keepFeedOffer(featuredRow) ? featuredRow : marked.find(isFeaturedPlayerSurvey) || null,
    offers: pinFeaturedSurvey(marked),
    pending,
    quickWins: marked.filter(isQuickWin),
    completed,
    categories,
    availableCount: marked.length,
    earnedToday: earnedRaw === null ? null : Math.max(0, Math.floor(earnedRaw)),
    dailyCap,
    failures,
    providers,
    cached: Boolean(source.cached),
    generatedAt: String(source.generatedAt || ''),
  };
}

export function filterOffers(offers, {
  category = '',
  device = '',
  duration = '',
  provider = '',
  query = '',
} = {}) {
  return (Array.isArray(offers) ? offers : []).filter((offer) => {
    if (category && offer.category !== category) return false;
    if (provider && offer.provider !== provider) return false;
    if (duration && durationBucketOf(offer) !== duration) return false;
    if (!offerMatchesDevice(offer, device)) return false;
    if (!offerMatchesSearch(offer, query)) return false;
    return true;
  });
}

export function visibleOffers(feed, {
  category = '',
  sort = 'rate',
  device = '',
  duration = '',
  provider = '',
  query = '',
} = {}) {
  const offers = hideCompletedOffers(feed?.offers, feed?.completed);
  const filtered = filterOffers(offers, { category, device, duration, provider, query });
  return pinFeaturedSurvey(sortOffers(filtered, sort));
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

export { categoryLabel };
