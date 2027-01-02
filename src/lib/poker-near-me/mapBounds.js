import { toLeafletLatLng } from './mapPoint.mjs';

const BOUND_KEYS = Object.freeze(['north', 'south', 'east', 'west']);

function scalar(value) {
  if (Array.isArray(value)) return value[0];
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'object') return null;
  return String(value);
}

/**
 * Parse a public map viewport without silently accepting partial or malformed
 * coordinates. East may be lower than west for a viewport crossing the date line.
 */
export function parsePokerMapBounds(input = {}) {
  if (BOUND_KEYS.some((key) => Array.isArray(input[key]) || (input[key] && typeof input[key] === 'object'))) {
    return { bounds: null, error: 'Map bounds must be scalar values' };
  }
  const raw = Object.fromEntries(BOUND_KEYS.map((key) => [key, scalar(input[key])]));
  const supplied = BOUND_KEYS.filter((key) => raw[key] !== null);
  if (supplied.length === 0) return { bounds: null, error: null };
  if (supplied.length !== BOUND_KEYS.length) {
    return { bounds: null, error: 'north, south, east, and west must be provided together' };
  }

  const bounds = Object.fromEntries(BOUND_KEYS.map((key) => [key, Number(raw[key])]));
  if (BOUND_KEYS.some((key) => !Number.isFinite(bounds[key]))) {
    return { bounds: null, error: 'Map bounds must be finite numbers' };
  }
  if (bounds.north < -90 || bounds.north > 90 || bounds.south < -90 || bounds.south > 90) {
    return { bounds: null, error: 'north and south must be between -90 and 90' };
  }
  if (bounds.east < -180 || bounds.east > 180 || bounds.west < -180 || bounds.west > 180) {
    return { bounds: null, error: 'east and west must be between -180 and 180' };
  }
  if (bounds.north <= bounds.south) {
    return { bounds: null, error: 'north must be greater than south' };
  }
  return { bounds, error: null };
}

export function isVenueWithinPokerMapBounds(venue, bounds) {
  if (!bounds) return true;
  const coords = toLeafletLatLng(venue?.latitude ?? venue?.lat, venue?.longitude ?? venue?.lng);
  if (!coords) return false;
  const [latitude, longitude] = coords;
  const latitudeMatches = latitude >= bounds.south && latitude <= bounds.north;
  const longitudeMatches = bounds.east >= bounds.west
    ? longitude >= bounds.west && longitude <= bounds.east
    : longitude >= bounds.west || longitude <= bounds.east;
  return latitudeMatches && longitudeMatches;
}

export function pokerMapBoundsFromLeaflet(bounds) {
  if (!bounds) return null;
  const candidate = {
    north: Number(bounds.getNorth?.()),
    south: Number(bounds.getSouth?.()),
    east: Number(bounds.getEast?.()),
    west: Number(bounds.getWest?.()),
  };
  return BOUND_KEYS.every((key) => Number.isFinite(candidate[key])) ? candidate : null;
}

export function appendPokerMapBounds(params, bounds) {
  if (!params || !bounds) return params;
  BOUND_KEYS.forEach((key) => params.set(key, String(Math.round(bounds[key] * 10000) / 10000)));
  return params;
}

export const pokerMapBoundsContract = Object.freeze({
  queryKeys: BOUND_KEYS,
  coordinatePrecision: 4,
  supportsDateLine: true,
});

/**
 * Where a map opens before a player has chosen an area: the part of the country their clock is
 * set to. On a phone the whole country is an inch tall, between Canada and Colombia. A time zone
 * is not a location, needs no permission and is never sent.
 */
export const US_BOUNDS = Object.freeze([[24.396308, -125.0], [49.384358, -66.93457]]);
const REGIONS = [
  [/^America\/(New_York|Detroit|Toronto|Kentucky\/|Indiana\/(Indianapolis|Marengo|Petersburg|Vevay|Vincennes|Winamac))/, [[30.0, -87.0], [44.5, -71.5]]],
  [/^America\/(Chicago|Menominee|Winnipeg|Indiana\/(Knox|Tell_City)|North_Dakota\/)/, [[28.5, -99.5], [45.5, -85.5]]],
  [/^America\/(Denver|Boise|Phoenix|Edmonton)/, [[31.5, -115.5], [47.5, -102.5]]],
  [/^America\/(Los_Angeles|Vancouver|Tijuana)/, [[32.3, -124.5], [48.5, -112.5]]],
];
export function openingBounds(timeZone) {
  return REGIONS.find(([zone]) => zone.test(String(timeZone || '')))?.[1] || US_BOUNDS;
}
