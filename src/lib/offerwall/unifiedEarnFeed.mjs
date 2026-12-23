/**
 * Client helpers for the unified Earn Diamonds feed.
 * The UI reads /api/offerwall/feed only. These helpers accept the adapter
 * contract fields (payoutDiamonds) and the older diamonds alias so a later
 * aggregator can land without a second client API.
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
  const amount = finiteNumber(offer?.payoutDiamonds ?? offer?.diamonds);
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

export function providerVia(offer) {
  const name = String(offer?.providerName || offer?.provider || '').trim();
  return name;
}

export function normalizeOfferRow(input) {
  if (!input || typeof input !== 'object') return null;
  const id = String(input.id || '').trim();
  const title = String(input.title || input.name || '').trim();
  if (!id || !title) return null;
  const diamonds = diamondsOf(input);
  if (diamonds <= 0) return null;
  const category = String(input.category || 'other');
  return {
    ...input,
    id,
    title,
    description: String(input.description || '').trim(),
    image: String(input.image || input.picture || '').trim(),
    category,
    payoutDiamonds: diamonds,
    diamonds,
    estimatedMinutes: minutesOf(input) || null,
    clickUrl: String(input.clickUrl || input.link || '').trim(),
    provider: String(input.provider || '').trim(),
    providerName: providerVia(input),
    pending: Boolean(input.pending),
    kind: input.kind === 'wall' ? 'wall' : 'offer',
    steps: stepsOf(input),
  };
}

function asList(value) {
  return Array.isArray(value) ? value : [];
}

export function readFeedPayload(payload) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const offers = asList(source.offers).map(normalizeOfferRow).filter(Boolean);
  const pending = asList(source.pending).map(normalizeOfferRow).filter(Boolean);
  const pendingIds = new Set(pending.map((offer) => offer.id));
  const marked = offers.map((offer) => (
    pendingIds.has(offer.id) || offer.pending ? { ...offer, pending: true } : offer
  ));
  const quickWins = asList(source.quickWins).map(normalizeOfferRow).filter(Boolean);
  const completed = asList(source.completed).map((row, index) => ({
    id: String(row?.id || row?.offerId || row?.offer_id || `completed-${index}`),
    title: String(row?.title || 'Offer'),
    diamonds: diamondsOf(row),
    status: String(row?.status || 'completed'),
    createdAt: row?.createdAt || row?.created_at || '',
    providerName: providerVia(row),
  }));
  const counts = Object.fromEntries(FEED_CATEGORIES.map((item) => [item.id, 0]));
  for (const offer of marked) {
    counts[offer.category] = (counts[offer.category] || 0) + 1;
  }
  const categories = FEED_CATEGORIES.map((item) => {
    const fromApi = asList(source.categories).find((row) => row && row.id === item.id);
    const count = Number.isFinite(Number(fromApi?.count)) ? Number(fromApi.count) : counts[item.id] || 0;
    return { id: item.id, label: item.label, count };
  });
  const earnedToday = Math.max(0, Math.floor(finiteNumber(source.earnedToday) || 0));
  const dailyCapRaw = finiteNumber(source.dailyCap);
  const dailyCap = dailyCapRaw === null ? DAILY_CAP_DEFAULT : Math.max(0, Math.floor(dailyCapRaw));
  return {
    offers: marked,
    pending,
    quickWins: quickWins.length ? quickWins : marked.filter(isQuickWin),
    completed,
    categories,
    availableCount: Number.isFinite(Number(source.availableCount))
      ? Number(source.availableCount)
      : marked.length,
    earnedToday,
    dailyCap,
    nextCursor: source.nextCursor || source.cursor || '',
    health: source.health || '',
    providers: asList(source.providers),
  };
}

export function visibleOffers(feed, { category = '', sort = 'rate' } = {}) {
  const offers = Array.isArray(feed?.offers) ? feed.offers : [];
  const filtered = category ? offers.filter((offer) => offer.category === category) : offers;
  return sortOffers(filtered, sort);
}

export function quickWinOffers(feed, { category = '', sort = 'rate' } = {}) {
  const fromApi = Array.isArray(feed?.quickWins) ? feed.quickWins.filter(isQuickWin) : [];
  const source = fromApi.length ? fromApi : (feed?.offers || []).filter(isQuickWin);
  const filtered = category ? source.filter((offer) => offer.category === category) : source;
  return sortOffers(filtered, sort);
}

export { categoryLabel };
