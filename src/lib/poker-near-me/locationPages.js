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
import { NEARBY_ROOM_MAX_MILES, nearbyRoomsForCity } from './nearbyRooms.mjs';

const SITE_ORIGIN = 'https://smarter.poker';
const LOCATION_CACHE_TTL_MS = 5 * 60 * 1000;
export const LOCATION_CACHE_MAX_ENTRIES = 256;

const locationRequestCache = new Map();
const locationInFlight = new Map();
let locationCacheGeneration = 0;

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

export function clearPokerVenueLocationCache() {
  locationCacheGeneration += 1;
  locationRequestCache.clear();
  locationInFlight.clear();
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
    return cloneLocationPayload(await existingFlight.promise);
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

    const nearbyVenues = (city && venues.length < 3)
      ? nearbyRoomsForCity({
          cityVenues: venues,
          otherVenues: allStateVenues.filter((v) => cityTitleToSlug(v.city) !== cityTitleToSlug(city)),
        })
      : [];

    return {
      venues,
      nearbyVenues,
      nearbyRadiusMiles: city && venues.length < 3 ? NEARBY_ROOM_MAX_MILES : null,
      degraded: payload.degraded === true,
      dataSource: payload.data_source || 'unavailable',
      dataRevision: payload.data_revision || null,
      snapshot: payload.snapshot || null,
      fetchedAt: new Date().toISOString(),
    };
  })();

  const flightRecord = { generation: startGen, promise };
  locationInFlight.set(cacheKey, flightRecord);

  try {
    const value = await promise;
    // Never poison the L1 cache with degraded / error fallback responses.
    if (locationCacheGeneration === startGen && !value.degraded) {
      const writeNow = Date.now();
      if (locationRequestCache.size >= LOCATION_CACHE_MAX_ENTRIES) {
        for (const [k, entry] of locationRequestCache) {
          if (entry.expiresAt <= writeNow || entry.generation !== locationCacheGeneration) {
            locationRequestCache.delete(k);
          }
          if (locationRequestCache.size < LOCATION_CACHE_MAX_ENTRIES) break;
        }
      }
      while (locationRequestCache.size >= LOCATION_CACHE_MAX_ENTRIES) {
        const oldestKey = locationRequestCache.keys().next().value;
        if (oldestKey === undefined) break;
        locationRequestCache.delete(oldestKey);
      }
      locationRequestCache.set(cacheKey, {
        value: cloneLocationPayload(value),
        expiresAt: writeNow + LOCATION_CACHE_TTL_MS,
        generation: startGen,
      });
    }
    return cloneLocationPayload(value);
  } catch (error) {
    console.warn('[poker-near-me] Location directory fallback failed:', error?.message || error);
    return {
      venues: [],
      degraded: true,
      dataSource: 'unavailable',
      dataRevision: null,
      snapshot: null,
      fetchedAt: new Date().toISOString(),
    };
  } finally {
    if (locationInFlight.get(cacheKey) === flightRecord) {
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
    .map((entry) => ({
      code: entry.code,
      name: entry.name,
      slug: stateCodeToSlug(entry.code),
      venueCount: entry.venueCount,
      cityCount: entry.cityCount.size,
      href: `/hub/poker-near-me/${stateCodeToSlug(entry.code)}`,
    }))
    .sort((a, b) => b.venueCount - a.venueCount || a.name.localeCompare(b.name));
}

export function aggregateStateCities(venues, stateCode) {
  const counts = new Map();
  venues
    .filter((venue) => venue.state === stateCode && venue.city)
    .forEach((venue) => {
      const slug = cityTitleToSlug(venue.city);
      if (!slug) return;
      const current = counts.get(slug) || { name: venue.city, slug, venueCount: 0 };
      current.venueCount += 1;
      counts.set(slug, current);
    });

  return [...counts.values()]
    .map((city) => ({
      ...city,
      href: `/hub/poker-near-me/${stateCodeToSlug(stateCode)}/${city.slug}`,
    }))
    .sort((a, b) => b.venueCount - a.venueCount || a.name.localeCompare(b.name));
}

export function buildPokerLocationJsonLd({ title, description, canonicalPath, breadcrumbs = [], venues = [] }) {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: title,
        description,
        url: `${SITE_ORIGIN}${canonicalPath}`,
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: breadcrumbs.map((crumb, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: crumb.label,
          item: `${SITE_ORIGIN}${crumb.href}`,
        })),
      },
      {
        '@type': 'ItemList',
        name: title,
        numberOfItems: venues.length,
        itemListElement: venues.slice(0, 50).map((venue, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: venue.name,
          url: `${SITE_ORIGIN}/hub/venues/${venue.id}`,
        })),
      },
    ],
  };
}

export { cityTitleToSlug, stateCodeToName, stateCodeToSlug, stateSlugToCode };
