/**
 * HOW LONG THE CDN MAY KEEP A /api/poker/venues ANSWER (2026-11-30).
 *
 * Measured 2026-11-29: the default call (the lobby, the map, the venues tab)
 * returned `Cache-Control: private, no-store, max-age=0` and `x-vercel-cache:
 * MISS` on every repeat, so every visitor paid the full 2.3-2.6 s read of a
 * 1.28 MB answer. The reason was sound but over-applied: the unfiltered list
 * also carries the public Home Games projection, and a host who makes a game
 * private must disappear quickly. "Never cached" was the only window anybody
 * had written down.
 *
 * The public Home Games directory (/hub/home-games/in/[state]) already
 * publishes the same games with `s-maxage=30, stale-while-revalidate=300`.
 * The venue list now uses a tighter window than that page, so a revoked game
 * leaves the list no later than it leaves the Home Games directory, and the
 * room-only answers keep the longer window they always had:
 *
 *   - room-only lists, single rooms:   s-maxage=120, stale-while-revalidate=600
 *   - lists that may carry Home Games: s-maxage=30,  stale-while-revalidate=60
 *   - a request carrying credentials:  private, no-store
 *
 * The endpoint reads no identity today, so the last rule is defensive: an
 * answer computed for a signed-in caller is never shared through the CDN.
 *
 * Pure: no imports.
 */

export const ROOM_LIST_CACHE_CONTROL = 'public, s-maxage=120, stale-while-revalidate=600';
export const HOME_GAME_LIST_CACHE_CONTROL = 'public, s-maxage=30, stale-while-revalidate=60';
export const PRIVATE_CACHE_CONTROL = 'private, no-store, max-age=0';

function hasCredentials(req) {
  const headers = req?.headers || {};
  return Boolean(headers.authorization || headers.Authorization);
}

export function venueCacheControl({ req, homeGames = false } = {}) {
  if (hasCredentials(req)) return PRIVATE_CACHE_CONTROL;
  return homeGames ? HOME_GAME_LIST_CACHE_CONTROL : ROOM_LIST_CACHE_CONTROL;
}
