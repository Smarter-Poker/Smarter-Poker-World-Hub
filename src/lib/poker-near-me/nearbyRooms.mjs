/**
 * NEARBY MEANS NEAR (2026-11-30).
 *
 * A city page with fewer than three rooms adds "Nearby Poker Rooms In
 * <state> ... Within Easy Driving Distance". The list was the state's
 * featured and most trusted rooms, sorted by trust and name and never by
 * distance, so /hub/poker-near-me/in/nv/stateline (Lake Tahoe) offered
 * Bellagio, Aria and Binion's on the Las Vegas Strip, about 400 miles away.
 *
 * Nearby rooms are now measured from the city itself (the mean position of
 * its own mapped rooms), kept only within NEARBY_ROOM_MAX_MILES, nearest
 * first. A room without a trustworthy map position cannot be called near.
 * When nothing is that close the list is empty and the page says so instead
 * of padding it.
 *
 * Pure: no imports.
 */

export const NEARBY_ROOM_MAX_MILES = 60;
export const NEARBY_ROOM_LIMIT = 6;

const EARTH_RADIUS_MILES = 3958.8;

function coordinate(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function position(venue) {
  if (!venue || venue?.location_quality?.mappable === false) return null;
  const lat = coordinate(venue.latitude ?? venue.lat);
  const lng = coordinate(venue.longitude ?? venue.lng);
  if (lat === null || lng === null || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;
  return { lat, lng };
}

export function milesBetween(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** The mean position of a city's mapped rooms, or null when none is mapped. */
export function cityAnchor(cityVenues = []) {
  const points = (Array.isArray(cityVenues) ? cityVenues : []).map(position).filter(Boolean);
  if (points.length === 0) return null;
  return {
    lat: points.reduce((sum, p) => sum + p.lat, 0) / points.length,
    lng: points.reduce((sum, p) => sum + p.lng, 0) / points.length,
  };
}

/**
 * Rooms from `otherVenues` within `maxMiles` of the city, nearest first, each
 * with a whole-mile `distance_mi`. Empty when the city has no mapped room to
 * measure from or nothing is close.
 */
export function nearbyRoomsForCity({
  cityVenues = [],
  otherVenues = [],
  maxMiles = NEARBY_ROOM_MAX_MILES,
  limit = NEARBY_ROOM_LIMIT,
} = {}) {
  const anchor = cityAnchor(cityVenues);
  if (!anchor) return [];
  return (Array.isArray(otherVenues) ? otherVenues : [])
    .map((venue) => {
      const at = position(venue);
      return at ? { venue, miles: milesBetween(anchor, at) } : null;
    })
    .filter((entry) => entry && entry.miles <= maxMiles)
    .sort((a, b) => a.miles - b.miles
      || Number(Boolean(b.venue.is_featured)) - Number(Boolean(a.venue.is_featured))
      || String(a.venue.name || '').localeCompare(String(b.venue.name || '')))
    .slice(0, limit)
    .map(({ venue, miles }) => ({ ...venue, distance_mi: Math.max(1, Math.round(miles)) }));
}

/**
 * Rooms within `maxMiles` of a metro anchor. Used when the searched city has
 * no listed room of its own, so the page can still show real nearby rooms.
 */
export function nearbyRoomsFromAnchor({
  anchor = null,
  venues = [],
  maxMiles = NEARBY_ROOM_MAX_MILES,
  limit = 16,
} = {}) {
  if (!anchor || !Number.isFinite(anchor.lat) || !Number.isFinite(anchor.lng)) return [];
  return (Array.isArray(venues) ? venues : [])
    .map((venue) => {
      const at = position(venue);
      return at ? { venue, miles: milesBetween(anchor, at) } : null;
    })
    .filter((entry) => entry && entry.miles <= maxMiles)
    .filter((entry) => String(entry.venue.city || '').trim().toLowerCase() !== 'multiple locations')
    .sort((a, b) => a.miles - b.miles
      || Number(Boolean(b.venue.is_featured)) - Number(Boolean(a.venue.is_featured))
      || String(a.venue.name || '').localeCompare(String(b.venue.name || '')))
    .slice(0, limit)
    .map(({ venue, miles }) => ({ ...venue, distance_mi: Math.max(1, Math.round(miles)) }));
}
