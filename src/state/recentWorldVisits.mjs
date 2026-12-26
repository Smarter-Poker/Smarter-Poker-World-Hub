// Four distinct World Hub pages, newest first. Keep this module independent
// of the artwork registry so the app-wide route observer stays small.
export const RECENT_WORLD_VISIT_LIMIT = 4;
export const DEFAULT_RECENT_WORLD_IDS = Object.freeze([
  'personal-assistant',
  'news',
  'poker-near-me',
  'video-library',
]);

export const RECENT_WORLD_CARD_IDS = Object.freeze([
  'social-media',
  'bankroll-manager',
  'preflop-charts',
  'poker-near-me',
  'marketplace',
  'personal-assistant',
  'training',
  'news',
  'trivia',
  'video-library',
  'poker-tools',
  'club-commander',
  'toke-tracker',
]);

// One social page or poker room is a place of its own, such as a club's page. The
// page itself records it, with its name, once it has loaded.
const PLACE_VISIT = /^(?:page:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|room:[1-9]\d{0,9})$/;
const ONE_PLACE = /^\/hub\/(?:social-pages\/(?!create$)[^/]+|venues\/[1-9]\d{0,9})$/;
const cardIds = new Set(RECENT_WORLD_CARD_IDS);
const validCardIds = { has: (id) => cardIds.has(id) || (typeof id === 'string' && PLACE_VISIT.test(id)) };
const STORAGE_PREFIX = 'hub-vanguard-recent-worlds:v1:';
export const EMPTY_RECENT_WORLD_VISITS = Object.freeze([]);

// These are the route families in world-footer-navigation.json, without its
// artwork payload. The regression test checks their agreement. Unlike the
// footer resolver, visits include immersive Training Games and storefronts.
const routeAliases = {
  training: ['/hub/gto-trainer', '/pokerbrain'],
  news: ['/hub/article'],
  'social-media': [
    '/hub/reels', '/hub/friends', '/hub/messenger', '/hub/social-pages',
    '/hub/saved-posts', '/hub/post', '/hub/user', '/u',
  ],
  'bankroll-manager': ['/hub/bankroll'],
  'preflop-charts': ['/hub/memory-games'],
  'poker-near-me': [
    '/hub/venues', '/hub/home-games', '/hub/events-calendar',
    '/hub/daily-tournaments', '/hub/poker-tours', '/hub/poker-series',
    '/hub/series', '/hub/tours', '/home-game',
  ],
  marketplace: [
    '/hub/diamond-store', '/hub/merch-store', '/hub/club-shop',
    '/hub/vip-membership', '/hub/smarter-rewards',
  ],
  'poker-tools': ['/tools/poker-odds-calculator'],
  'club-commander': ['/hub/commander', '/commander'],
};

const worldRoutes = RECENT_WORLD_CARD_IDS.flatMap((id) =>
  [`/hub/${id}`, ...(routeAliases[id] || [])].map((prefix) => ({ id, prefix }))
).sort((a, b) => b.prefix.length - a.prefix.length);

const errorRoutes = new Set(['/404', '/500', '/_error']);
const snapshots = new Map();
const volatileVisits = new Map();
const listeners = new Map();

export function normalizeRecentWorldVisits(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value.filter((id) => {
    if (!validCardIds.has(id) || seen.has(id)) return false;
    seen.add(id);
    return true;
  }).slice(0, RECENT_WORLD_VISIT_LIMIT);
}

export function selectRecentWorldCards(recentIds, availableIds = RECENT_WORLD_CARD_IDS) {
  const available = new Set(availableIds);
  const candidates = [
    ...normalizeRecentWorldVisits(recentIds),
    ...DEFAULT_RECENT_WORLD_IDS,
    ...RECENT_WORLD_CARD_IDS,
  ];
  return normalizeRecentWorldVisits(candidates.filter((id) => available.has(id)));
}

// The row is always four cards. Name what is really in it: a visitor who has
// opened nothing must never be told that suggested cards are their history.
// The answer is the name of a phrase in words.mjs.
export function recentWorldHeading(cardIds, recentIds) {
  const visited = new Set(normalizeRecentWorldVisits(recentIds));
  const count = cardIds.filter((id) => visited.has(id)).length;
  if (!count) return 'rowStart';
  return count === cardIds.length ? 'rowRecent' : 'rowSuggested';
}

export function resolveRecentWorldCardId(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return null;
  const path = value.split(/[?#]/, 1)[0].replace(/\/+$/, '') || '/';
  if (ONE_PLACE.test(path)) return null;
  return worldRoutes.find(({ prefix }) => path === prefix || path.startsWith(`${prefix}/`))?.id || null;
}

// undefined means authentication is still initializing; null is a resolved
// guest. Never import another account's old, browser-wide preference history.
export function getRecentWorldStorageKey(userId) {
  if (userId === null) return `${STORAGE_PREFIX}guest`;
  if (typeof userId !== 'string' || !userId.trim()) return null;
  return `${STORAGE_PREFIX}user:${encodeURIComponent(userId)}`;
}

export function readRecentWorldVisits(userId) {
  const key = getRecentWorldStorageKey(userId);
  if (!key || typeof window === 'undefined') return EMPTY_RECENT_WORLD_VISITS;
  if (volatileVisits.has(key)) return volatileVisits.get(key);

  try {
    const raw = window.localStorage.getItem(key);
    const cached = snapshots.get(key);
    if (cached?.raw === raw) return cached.ids;
    let parsed;
    try { parsed = raw ? JSON.parse(raw) : []; } catch { parsed = []; }
    const ids = Object.freeze(normalizeRecentWorldVisits(parsed));
    snapshots.set(key, { raw, ids });
    return ids;
  } catch {
    return snapshots.get(key)?.ids || EMPTY_RECENT_WORLD_VISITS;
  }
}

export function recordRecentWorldVisit(cardId, userId) {
  const key = getRecentWorldStorageKey(userId);
  const previous = readRecentWorldVisits(userId);
  if (!key || typeof window === 'undefined' || !validCardIds.has(cardId)) return previous;
  if (previous[0] === cardId) return previous;

  const ids = Object.freeze(normalizeRecentWorldVisits([cardId, ...previous]));
  const raw = JSON.stringify(ids);
  try {
    window.localStorage.setItem(key, raw);
    snapshots.set(key, { raw, ids });
    volatileVisits.delete(key);
  } catch {
    // Private browsing/storage restrictions still allow recency in this tab.
    volatileVisits.set(key, ids);
  }
  listeners.get(key)?.forEach((listener) => listener());
  return ids;
}

export function subscribeRecentWorldVisits(userId, listener) {
  const key = getRecentWorldStorageKey(userId);
  if (!key || typeof window === 'undefined') return () => {};
  const scopedListeners = listeners.get(key) || new Set();
  scopedListeners.add(listener);
  listeners.set(key, scopedListeners);

  const onStorage = (event) => {
    if (event.key !== key && event.key !== null) return;
    snapshots.delete(key);
    volatileVisits.delete(key);
    listener();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    scopedListeners.delete(listener);
    if (!scopedListeners.size) listeners.delete(key);
    window.removeEventListener('storage', onStorage);
  };
}

// Initial/direct entry plus successful Next page transitions. Starting,
// cancelled, failed and hash-only navigations never become page visits.
// getCurrent reads live identity so an account switch cannot write under the
// previous account while React is cleaning up the old subscription.
export function subscribeWorldHubRouteVisits(events, getCurrent) {
  const recordRoute = (url) => {
    const { router, userId } = getCurrent();
    if (!router.isReady || router.isFallback || errorRoutes.has(router.pathname)) return;
    const cardId = resolveRecentWorldCardId(url ?? router.asPath);
    if (cardId) recordRecentWorldVisit(cardId, userId);
  };
  events.on('routeChangeComplete', recordRoute);
  recordRoute();
  return () => events.off('routeChangeComplete', recordRoute);
}
