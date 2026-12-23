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
  { id: 'rate', label: 'Best Diamonds Per Minute' },
  { id: 'reward', label: 'Highest Reward' },
  { id: 'fastest', label: 'Fastest' },
  { id: 'newest', label: 'Newest' },
]);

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
const PAYMENT_REQUIRED = /\b(credit\s*card|deposit|purchase|buy\s+now|subscribe|subscription|paid\s+trial|payment\s+required|requires?\s+payment|wager|loan|insurance\s+quote)\b/i;
const GAMBLING_TEXT = /\b(gambling|casino|sportsbook|slot\s*machine|slots?\b|poker\s*room|real[\s-]?money|betting|wager|place\s+your\s+bets?|roulette|blackjack|lottery|zerdice)\b/i;
const THIRD_PARTY_AD_TEXT = /\b(banner\s*ad|display\s*ad|third[\s-]?party\s*ad|interstitial\s*ad|pop[\s-]?under|advertisement|zerads)\b/i;

export function isFeaturedPlayerSurvey(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.featured === true && isSurveyOffer(offer)) return true;
  const provider = String(offer.provider || '').trim().toLowerCase();
  if (provider === 'smarter' || provider === 'player-survey' || provider === 'smarter-survey') return true;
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
  if (offer.kind === 'wall' && (provider === 'admantum' || provider === 'offerwallgg' || provider === 'rewardtym' || provider === 'mylead')) {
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
  const marked = offers.map((offer) => (
    pendingIds.has(offer.id) || offer.pending ? { ...offer, pending: true } : offer
  ));
  const completed = asList(source.completed).map((row, index) => ({
    id: String(row?.id || row?.offerId || row?.offer_id || `completed-${index}`),
    title: String(row?.title || 'Offer'),
    diamonds: Math.max(0, Math.floor(finiteNumber(row?.payoutDiamonds ?? row?.diamonds) || 0)),
    status: String(row?.status || 'completed'),
    createdAt: row?.createdAt || row?.created_at || '',
    providerName: providerVia(row, providers),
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

export function visibleOffers(feed, { category = '', sort = 'rate' } = {}) {
  const offers = Array.isArray(feed?.offers) ? feed.offers : [];
  const filtered = category ? offers.filter((offer) => offer.category === category) : offers;
  return pinFeaturedSurvey(sortOffers(filtered, sort));
}

export function quickWinOffers(feed, { category = '', sort = 'rate' } = {}) {
  const fromApi = Array.isArray(feed?.quickWins) ? feed.quickWins.filter(isQuickWin) : [];
  const source = fromApi.length ? fromApi : (feed?.offers || []).filter(isQuickWin);
  const filtered = category ? source.filter((offer) => offer.category === category) : source;
  return sortOffers(filtered, sort);
}

export { categoryLabel };
