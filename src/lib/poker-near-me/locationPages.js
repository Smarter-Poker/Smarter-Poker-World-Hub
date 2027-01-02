import {
  US_STATES_BY_CODE,
  cityTitleToSlug,
  stateCodeToName,
  stateCodeToSlug,
  stateSlugToCode,
} from '../home-games/locationUtils';
import { createClient } from '../supabaseServerClient';
import { fetchVenueDirectoryResilient } from './venueDirectoryServer';
import directorySnapshotData from '../../../data/poker-venue-directory-snapshot.json';
import { hostedImageUrl } from './hostedVenueImage.mjs';
import { findMajorMetro, majorMetroRooms } from '../seo/majorMetroPages.mjs';
import { NEARBY_ROOM_MAX_MILES, nearbyRoomsForCity } from './nearbyRooms.mjs';

const SITE_ORIGIN = 'https://smarter.poker';
const LOCATION_CACHE_TTL_MS = 5 * 60 * 1000;
const LOCATION_CACHE_MAX_ENTRIES = 256;

const locationRequestCache = new Map();
const locationInFlight = new Map();
let locationCacheGeneration = 0;

export function invalidatePokerVenueLocationCache() {
  locationCacheGeneration += 1;
  locationRequestCache.clear();
  locationInFlight.clear();
}

export function getPokerVenueLocationCacheGeneration() {
  return locationCacheGeneration;
}

let _locationSupabase = null;
function getLocationSupabase() {
  if (!_locationSupabase) {
    _locationSupabase = createClient();
  }
  return _locationSupabase;
}

function cloneLocationPayload(val) {
  if (!val || typeof val !== 'object') return val;
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(val);
    } catch {
      // fall through
    }
  }
  return JSON.parse(JSON.stringify(val));
}

function finiteOrNull(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeVenue(row) {
  if (!row || !row.id || !row.name || ['series', 'tour', 'home_game'].includes(row.venue_type)) return null;
  return {
    id: row.id,
    slug: row.slug || null,
    name: row.name,
    city: row.city || '',
    state: String(row.state || '').toUpperCase().slice(0, 2),
    venue_type: row.venue_type || 'poker_room',
    address: row.address || row.street_address || '',
    // Images we serve only (hostedVenueImage.mjs). The mirrored logo comes
    // first; a third-party profile photo is dropped, never republished.
    logo_url: hostedImageUrl(row.logo_url) || '',
    profile_photo_url: hostedImageUrl(row.logo_url) || hostedImageUrl(row.profile_photo_url) || '',
    cover_photo_url: hostedImageUrl(row.cover_photo_url || row.image_url) || '',
    latitude: finiteOrNull(row.latitude ?? row.lat),
    longitude: finiteOrNull(row.longitude ?? row.lng),
    trust_score: Number(row.trust_score) || 0,
    is_featured: !!row.is_featured,
    poker_tables: Number(row.poker_tables) > 0 ? Number(row.poker_tables) : null,
    has_tournaments: Boolean(row.has_tournaments),
    hours: row.hours || null,
    hours_weekday: row.hours_weekday || null,
    hours_weekend: row.hours_weekend || null,
    timezone: row.timezone || null,
    commander_enabled: row.commander_enabled === true,
    commander_venue_id: row.commander_venue_id || null,
    stakes_cash: Array.isArray(row.stakes_cash) ? row.stakes_cash.filter((s) => typeof s === 'string').slice(0, 8) : [],
    // The game pages (intentPages.mjs) list rooms by the games they spread.
    games_offered: Array.isArray(row.games_offered) ? row.games_offered.filter((g) => typeof g === 'string') : [],
    location_quality: row.location_quality || null,
    updated_at: row.updated_at || row.last_verified_at || row.last_scraped_at || null,
  };
}

export async function fetchPokerVenueLocation({ state, city }) {
  const cacheKey = `${state || 'all'}:${city || 'all'}`.toLowerCase();
  const now = Date.now();
  const cached = locationRequestCache.get(cacheKey);
  if (cached) {
    if (cached.generation === locationCacheGeneration && cached.expiresAt > now) {
      locationRequestCache.delete(cacheKey);
      locationRequestCache.set(cacheKey, cached);
      return cloneLocationPayload(cached.value);
    }
    locationRequestCache.delete(cacheKey);
  }

  const existingFlight = locationInFlight.get(cacheKey);
  if (existingFlight && existingFlight.generation === locationCacheGeneration) {
    return existingFlight.promise.then(cloneLocationPayload);
  }

  const startGen = locationCacheGeneration;
  const promise = (async () => {
    const payload = await fetchVenueDirectoryResilient({
      supabase: getLocationSupabase(),
      // City slugs intentionally remove punctuation ("St. Augustine" becomes
      // "st-augustine"). Fetch the bounded state projection, then apply the
      // same slug normalizer below; an exact database city filter would turn
      // those canonical public URLs into false 404s.
      params: { limit: 1000, state },
      fallbackVenues: directorySnapshotData.venues || [],
      fallbackMetadata: directorySnapshotData.metadata || {},
      onFallback: (error) => {
        console.warn('[poker-near-me] Location directory database unavailable; using snapshot:', error?.message || error);
      },
    });
    const allStateVenues = (Array.isArray(payload.data) ? payload.data : [])
      .map(normalizeVenue)
      .filter(Boolean)
      .filter((venue) => !state || venue.state === state);

    const venues = allStateVenues
      .filter((venue) => !city || cityTitleToSlug(venue.city) === cityTitleToSlug(city))
      .sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || b.trust_score - a.trust_score || a.name.localeCompare(b.name));

    // Thin-content defense for a small city: rooms elsewhere in the state
    // that are genuinely near, nearest first (nearbyRooms.mjs). This used to
    // take the state's featured and most trusted rooms whatever the distance,
    // so Lake Tahoe's "within easy driving distance" listed the Las Vegas
    // Strip, 400 miles away. Nothing near means nothing listed.
    const nearbyVenues = (city && venues.length < 3)
      ? nearbyRoomsForCity({
          cityVenues: venues,
          otherVenues: allStateVenues.filter((v) => cityTitleToSlug(v.city) !== cityTitleToSlug(city)),
        })
      : [];

    const siblingCities = city
      ? aggregateVenueCities(
          allStateVenues.filter((venue) => cityTitleToSlug(venue.city) !== cityTitleToSlug(city)),
          state,
        )
      : [];

    return {
      venues,
      siblingCities,
      nearbyVenues,
      // Set when the page looked for nearby rooms, so it can say "none within
      // N miles" rather than show nothing or a far-away list.
      nearbyRadiusMiles: city && venues.length < 3 ? NEARBY_ROOM_MAX_MILES : null,
      degraded: payload.degraded === true,
      dataSource: payload.data_source || 'unavailable',
      dataRevision: payload.data_revision || null,
      snapshot: payload.snapshot || null,
      fetchedAt: new Date().toISOString(),
    };
  })();

  const flight = { generation: startGen, promise };
  locationInFlight.set(cacheKey, flight);

  try {
    const value = await promise;
    if (locationCacheGeneration === startGen && !value.degraded) {
      if (locationRequestCache.size >= LOCATION_CACHE_MAX_ENTRIES) {
        const pruneNow = Date.now();
        for (const [k, existing] of locationRequestCache) {
          if (existing.expiresAt <= pruneNow) locationRequestCache.delete(k);
          if (locationRequestCache.size < LOCATION_CACHE_MAX_ENTRIES) break;
        }
      }
      while (locationRequestCache.size >= LOCATION_CACHE_MAX_ENTRIES) {
        const oldestKey = locationRequestCache.keys().next().value;
        if (oldestKey === undefined) break;
        locationRequestCache.delete(oldestKey);
      }
      locationRequestCache.set(cacheKey, {
        value,
        generation: startGen,
        expiresAt: Date.now() + LOCATION_CACHE_TTL_MS,
      });
    }
    return cloneLocationPayload(value);
  } catch (error) {
    console.warn('[poker-near-me] Location directory fallback failed:', error?.message || error);
    return {
      venues: [],
      siblingCities: [],
      nearbyVenues: [],
      nearbyRadiusMiles: city ? NEARBY_ROOM_MAX_MILES : null,
      degraded: true,
      dataSource: 'unavailable',
      dataRevision: null,
      snapshot: null,
      fetchedAt: new Date().toISOString(),
    };
  } finally {
    if (locationInFlight.get(cacheKey) === flight) {
      locationInFlight.delete(cacheKey);
    }
  }
}

export function aggregateVenueStates(venues) {
  const counts = new Map();
  venues.forEach((venue) => {
    if (!US_STATES_BY_CODE[venue.state]) return;
    const current = counts.get(venue.state) || { code: venue.state, name: stateCodeToName(venue.state), venueCount: 0, cityCount: new Set() };
    current.venueCount += 1;
    if (venue.city) current.cityCount.add(venue.city.toLowerCase());
    counts.set(venue.state, current);
  });
  return [...counts.values()]
    .map((entry) => ({ ...entry, cityCount: entry.cityCount.size, href: `/hub/poker-near-me/in/${stateCodeToSlug(entry.code)}` }))
    .sort((a, b) => b.venueCount - a.venueCount || a.name.localeCompare(b.name));
}

/**
 * A VENUE THAT BELONGS TO NO STATE (AEO phase 3, 2026-09-19).
 *
 * aggregateVenueStates skips any venue whose state is not a US state code,
 * which is correct for a state index and left two real pages reachable from
 * nowhere: /hub/venues/2834 and /hub/venues/2835, the Charity Series of
 * Poker and Poker For Good, both carrying "MULTI" because they run in more
 * than one state. They are in the sitemap, they have content, and no
 * location page could ever list them.
 *
 * They are listed on the national index instead, under their own heading,
 * so the state index stays a state index and the pages stop being orphans.
 */
export function venuesWithoutAState(venues) {
  return (venues || [])
    .filter((venue) => venue?.id && venue?.name && !US_STATES_BY_CODE[venue.state])
    .map((venue) => ({
      id: venue.id,
      name: venue.name,
      where: [venue.city, venue.state].filter(Boolean).join(', ') || null,
      href: `/hub/venues/${venue.id}`,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function aggregateVenueCities(venues, stateCode) {
  const counts = new Map();
  venues.forEach((venue) => {
    if (!venue.city) return;
    const key = venue.city.toLowerCase();
    const current = counts.get(key) || { name: venue.city, venueCount: 0 };
    current.venueCount += 1;
    counts.set(key, current);
  });
  return [...counts.values()]
    .map((entry) => ({ ...entry, href: `/hub/poker-near-me/in/${stateCodeToSlug(stateCode)}/${cityTitleToSlug(entry.name)}` }))
    .sort((a, b) => b.venueCount - a.venueCount || a.name.localeCompare(b.name));
}

export function resolveStateSlug(slug) {
  const code = stateSlugToCode(slug);
  if (!code) return null;
  return { code, name: stateCodeToName(code), slug: stateCodeToSlug(code) };
}

export function venueLocationCanonical(stateCode, city) {
  if (!stateCode) return `${SITE_ORIGIN}/hub/poker-near-me/in`;
  const base = `${SITE_ORIGIN}/hub/poker-near-me/in/${stateCodeToSlug(stateCode)}`;
  return city ? `${base}/${cityTitleToSlug(city)}` : base;
}

/**
 * The address of the poker rooms page for a town, or for its state when no town is given, and null
 * when that page would answer 404 because it lists no rooms (or nobody can say). Any page that links
 * to one from a record of its own (a series, a home game) asks here: the same dead link was fixed on
 * the series pages in November 2026 and found on the home game pages in January 2027.
 */
export async function pokerRoomsPathFor(stateCode, city) {
  const state = resolveStateSlug(String(stateCode || '').trim());
  if (!state) return null;
  const wanted = city ? cityTitleToSlug(city) : '';
  if (city && !wanted) return null;
  try {
    const result = await fetchPokerVenueLocation({ state: state.code });
    const rooms = result?.venues || [];
    if (!wanted) return rooms.length ? `/hub/poker-near-me/in/${state.slug}` : null;
    const path = `/hub/poker-near-me/in/${state.slug}/${wanted}`;
    if (rooms.some((room) => cityTitleToSlug(room.city) === wanted)) return path;
    // A big city with no room of its own has a page when there are rooms around it.
    const metro = findMajorMetro(state.code, wanted);
    if (!metro) return null;
    const national = await fetchPokerVenueLocation({});
    return majorMetroRooms(metro, national?.venues || []).length ? path : null;
  } catch {
    return null;
  }
}
