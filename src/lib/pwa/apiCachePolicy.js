/**
 * Which API answers the service worker may keep, and for whom.
 *
 * WHY (security review F6.5, 2026-12-08). Workbox stores a response under its
 * URL. It does not look at the Authorization header that produced it and it
 * ignores `Cache-Control: private, no-store`. The old rules matched whole
 * path families by unanchored pattern, so answers computed for a signed-in
 * player (their venue claim and manager permissions, their private
 * leaderboard rank) were stored by URL and replayed to the next account that
 * asked for the same URL on the same phone.
 *
 * The rule now: an API answer is cached only when the request is a same-origin
 * GET that carries NO Authorization header AND its path is on the explicit
 * list of endpoints that answer everyone the same. Every other /api/ request
 * is NetworkOnly. The response is checked again before it is stored.
 *
 * EVERY FUNCTION HERE IS SERIALIZED INTO THE WORKER BY WORKBOX. Each must be
 * self-contained: no closure variable, no import, no helper call. That is why
 * the lists are written inside the functions. The lists are also exported as
 * data for the tests, which assert the two copies agree.
 */

/** StaleWhileRevalidate, five minutes (cache `public-api-v2`). */
const PUBLIC_API_PATTERNS = [
  '^/api/poker/daily-tournaments$',
  '^/api/training/leaderboard$',
  '^/api/public/home-games/discover$',
  '^/api/public/home-games/[^/]+$',
  '^/api/public/home-game/[^/]+(?:/posts)?$',
  '^/api/public/live-games/nearby$',
  '^/api/public/venue/(?!claim$|verify$)[^/]+(?:/(?:photos|posts|reviews))?$',
];

/** NetworkFirst, two minutes of fallback (cache `venues-api-v2`). */
const VENUES_API_PATTERNS = ['^/api/poker/venues$'];

/** NetworkFirst, twelve hours of offline fallback (cache `pnm-offline-catalog-v2`). */
const PNM_CATALOG_PATTERNS = [
  '^/api/poker/(?:series|series-calendar|tours|live-tables)$',
  '^/data/poker-venue-directory-snapshot\\.json$',
];

function isPublicApiRequest({ url, sameOrigin, request }) {
  if (!sameOrigin || !request || request.method !== 'GET') return false;
  if (request.headers.get('authorization') || request.headers.get('x-staff-session')) return false;
  return [
    '^/api/poker/daily-tournaments$',
    '^/api/training/leaderboard$',
    '^/api/public/home-games/discover$',
    '^/api/public/home-games/[^/]+$',
    '^/api/public/home-game/[^/]+(?:/posts)?$',
    '^/api/public/live-games/nearby$',
    '^/api/public/venue/(?!claim$|verify$)[^/]+(?:/(?:photos|posts|reviews))?$',
  ].some((pattern) => new RegExp(pattern).test(url.pathname));
}

function isVenuesApiRequest({ url, sameOrigin, request }) {
  if (!sameOrigin || !request || request.method !== 'GET') return false;
  if (request.headers.get('authorization') || request.headers.get('x-staff-session')) return false;
  return ['^/api/poker/venues$'].some((pattern) => new RegExp(pattern).test(url.pathname));
}

function isPnmCatalogRequest({ url, sameOrigin, request }) {
  if (!sameOrigin || !request || request.method !== 'GET') return false;
  if (request.headers.get('authorization') || request.headers.get('x-staff-session')) return false;
  return [
    '^/api/poker/(?:series|series-calendar|tours|live-tables)$',
    '^/data/poker-venue-directory-snapshot\\.json$',
  ].some((pattern) => new RegExp(pattern).test(url.pathname));
}

/**
 * A Poker Academy Course 2 unit's lessons. Fetched from the network only and
 * never stored by Workbox; when the network is gone the worker may answer
 * from the copy the signed-in learner saved for offline study, matched to the
 * same account (src/lib/academy/offlineWorker.js).
 */
function isAcademyCourse2UnitRequest({ url, sameOrigin, request }) {
  return Boolean(sameOrigin) && (!request || request.method === 'GET') && url.pathname === '/api/training/academy/course2' &&
    /^unit-[a-d]$/.test(url.searchParams.get('unit') || '');
}

/** Every same-origin API request that reached this rule: never cached, never served from a cache. */
function isAnyApiRequest({ url, sameOrigin }) {
  return Boolean(sameOrigin) && url.pathname.startsWith('/api/');
}

/**
 * Workbox `cacheWillUpdate`: the last word before a response is stored.
 * Returns the response to store it, or null to refuse.
 */
async function storeOnlyPublicAnswers({ request, response }) {
  if (!request || !response || response.status !== 200) return null;
  if (request.method !== 'GET') return null;
  if (request.headers.get('authorization') || request.headers.get('x-staff-session')) return null;
  const cacheControl = String(response.headers.get('cache-control') || '').toLowerCase();
  if (cacheControl.includes('private') || cacheControl.includes('no-store')) return null;
  if (response.headers.get('set-cookie')) return null;
  return response;
}

module.exports = {
  PUBLIC_API_PATTERNS,
  VENUES_API_PATTERNS,
  PNM_CATALOG_PATTERNS,
  PUBLIC_API_CACHE: 'public-api-v2',
  VENUES_API_CACHE: 'venues-api-v2',
  PNM_CATALOG_CACHE: 'pnm-offline-catalog-v2',
  LEGACY_API_CACHES: ['public-api', 'venues-api', 'pnm-offline-catalog', 'apis'],
  isPublicApiRequest,
  isVenuesApiRequest,
  isPnmCatalogRequest,
  isAnyApiRequest,
  isAcademyCourse2UnitRequest,
  storeOnlyPublicAnswers,
};
