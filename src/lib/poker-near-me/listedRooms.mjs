/**
 * What counts as a LISTED POKER ROOM. One definition, every user:
 *
 *   - the venue directory (/api/poker/venues, /hub/poker-near-me, its
 *     checked-in snapshot fallback) via src/lib/poker-near-me/venueDirectoryServer.js;
 *   - the rich venue list (/api/poker/venues without view=directory);
 *   - the live room counts every page states (src/lib/server/venueStats.mjs)
 *     and the platform-count contract (pages/api/poker/platform-counts.js);
 *   - the client-side directory cache on /hub/poker-near-me/[pnmTab];
 *   - the magazine's room picks (src/lib/magazine/vaultHarvester.mjs,
 *     pages/api/news/magazine-rooms.js);
 *   - the CI comparison of the hand-kept snapshot in src/lib/venueCount.mjs
 *     with the database (scripts/check-venue-count-snapshot.mjs).
 *
 * A row is a listed room when it is active, not suppressed, not a canonical
 * alias of another row (the alias would be the same room twice), not one of
 * the explicitly excluded ids, not a self-registration nobody has verified,
 * and not a tournament series, tour or home game (those are events and
 * private games, not rooms a player can walk into).
 *
 * Read 2026-11-28: of the 564 active, unsuppressed poker_venues rows, 77 are
 * venue_type 'series', 13 are 'tour' and 1 is the excluded id 3109, leaving
 * 473 rooms. The directory has always served the 473; the room count had been
 * read from the 564, so the old public room label counted 90 tournament series
 * as rooms. Both now read this module, so they cannot disagree again.
 *
 * GRAND VICTORIA IS LISTED AGAIN (2026-11-30). 3109 was excluded as "a
 * duplicate record kept for history". The only other Grand Victoria row, 3377,
 * was retired on 2026-11-28 as a duplicate OF 3109 (canonical_venue_id = 3109,
 * migration 20261128170300), so 3109 is the real Elgin casino and the
 * exclusion hid the room itself: it vanished from the directory, the Illinois
 * pages and /hub/poker-near-me/in/il/elgin (a 404 its own breadcrumb linked
 * to), while the rich list and the venue page still served it. The exclusion
 * mechanism stays, empty, and every caller reads it from here instead of
 * typing the id.
 *
 * AN UNVERIFIED SELF-REGISTRATION IS NOT LISTED (2026-11-30). Venue 3485 was
 * created by the Club Commander self-registration flow, named after a person,
 * never verified, and published on the Illinois and Oak Lawn pages and in the
 * sitemap. A self-registered row stays usable inside Club Commander (which
 * reads poker_venues by owner, not through this module) and is listed once
 * its data_quality is verified (the same rule publicVenuePrivacy.mjs uses to
 * decide whether its street address may be shown).
 *
 * Pure: no runtime dependencies beyond the pure privacy rule, safe for the
 * client bundle and for node scripts.
 */
import { VERIFIED_VENUE_QUALITIES, isUnverifiedSelfRegistration } from './publicVenuePrivacy.mjs';

/**
 * Ids the directory never serves. Empty since 2026-11-30 (see the top); the
 * list is kept so a future exclusion has one place to live.
 */
export const EXCLUDED_VENUE_IDS = Object.freeze([]);

/** Whether an id is on the exclusion list (numeric or string ids). */
export function isExcludedVenueId(id) {
  if (id === null || id === undefined || id === '') return false;
  const numeric = Number(id);
  return EXCLUDED_VENUE_IDS.some((excluded) => excluded === numeric || String(excluded) === String(id));
}

// fn_home_group_sync_venue gives a Home Game group a poker_venues row for Club Commander
// and writes it visible, and nothing hides it when the host makes the group private. The
// group has its own page, which checks that on every request, so its venue row is never public.
export function isHomeGroupVenue(venue) {
  return venue?.home_group_id != null || String(venue?.venue_type || '').trim().toLowerCase() === 'home_group';
}

/** venue_type values that are events or private games, not poker rooms. */
export const NON_ROOM_VENUE_TYPES = Object.freeze(['series', 'tour', 'home_game']);
export const NON_ROOM_VENUE_TYPES_SQL = '(series,tour,home_game)';

/**
 * PostgREST form of "not an unverified self-registration": the source is not
 * self_registration (a NULL source counts as not), or the row is verified.
 */
export const VERIFIED_OR_NOT_SELF_REGISTERED_OR = [
  'source.is.null',
  'source.neq.self_registration',
  `data_quality.in.(${VERIFIED_VENUE_QUALITIES.join(',')})`,
].join(',');

/**
 * Every public-venue condition except the venue_type rule: active, not
 * suppressed, not excluded, not a canonical alias, not an unverified
 * self-registration. Used where series or tours may legitimately be asked
 * for (?type=series, a free-text search); rooms use applyListedRoomFilter.
 */
export function applyPublicVenueFilter(query) {
  let q = query
    .eq('is_active', true)
    .eq('is_suppressed', false);
  for (const id of EXCLUDED_VENUE_IDS) q = q.neq('id', id);
  return q
    .is('canonical_venue_id', null)
    .is('home_group_id', null)
    .or(VERIFIED_OR_NOT_SELF_REGISTERED_OR);
}

/**
 * Apply the listed-room condition to a Supabase/PostgREST query builder
 * (`supabase.from('poker_venues').select(...)`). Returns the builder.
 */
export function applyListedRoomFilter(query) {
  // Literal list: it must equal NON_ROOM_VENUE_TYPES (pinned by
  // __tests__/the-room-counts-maintain-themselves.law.test.mjs).
  return applyPublicVenueFilter(query)
    .not('venue_type', 'in', NON_ROOM_VENUE_TYPES_SQL);
}

/** The public-venue condition for one row already in memory. */
export function isPublicVenueRecord(venue) {
  if (!venue || venue.is_active !== true) return false;
  if (venue.is_suppressed === true) return false;
  if (isExcludedVenueId(venue.id)) return false;
  if (venue.canonical_venue_id != null || isHomeGroupVenue(venue)) return false;
  return !isUnverifiedSelfRegistration(venue);
}

/** The listed-room condition for one row already in memory (snapshot fallback). */
export function isListedRoom(venue) {
  if (!isPublicVenueRecord(venue)) return false;
  return !NON_ROOM_VENUE_TYPES.includes(String(venue.venue_type || '').toLowerCase());
}

/** The SQL text of the condition, for audit notes and module comments. */
export const LISTED_ROOM_SQL = [
  'is_active AND is_suppressed = false',
  ...EXCLUDED_VENUE_IDS.map((id) => `id <> ${id}`),
  'canonical_venue_id IS NULL',
  `NOT (coalesce(source, '') = 'self_registration' AND coalesce(data_quality, '') NOT IN (${VERIFIED_VENUE_QUALITIES.map((q) => `'${q}'`).join(', ')}))`,
  "venue_type NOT IN ('series','tour','home_game')",
].join(' AND ');
