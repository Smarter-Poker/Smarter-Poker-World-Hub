/**
 * Canonical shared constants & distance unit utilities for Poker Near Me.
 * Single source of truth across API routes, hooks, and UI surfaces so date ranges,
 * venue types, cache TTLs, and distance unit preferences cannot drift.
 */

export const PNM_DATE_RANGES = Object.freeze([
  'today',
  'tomorrow',
  'week',
  'weekend',
  '14days',
  '30days',
  '60days',
  '90days',
]);

export const PNM_VENUE_TYPES = Object.freeze({
  CASINO: 'casino',
  CARD_ROOM: 'card_room',
  POKER_CLUB: 'poker_club',
  CHARITY: 'charity',
  HOME_GAME: 'home_game',
});

export const PNM_CARD_CLUB_TYPES = Object.freeze([
  PNM_VENUE_TYPES.CARD_ROOM,
  PNM_VENUE_TYPES.POKER_CLUB,
]);

export const PNM_CACHE_TTLS = Object.freeze({
  REVIEWS_S_MAXAGE: 120,
  REVIEWS_SWR: 600,
  PROMOTIONS_S_MAXAGE: 300,
  PROMOTIONS_SWR: 600,
  VENUE_CALENDAR_S_MAXAGE: 300,
  VENUE_CALENDAR_SWR: 1800,
  OFFLINE_DEFAULT_MS: 12 * 60 * 60 * 1000,
  OFFLINE_STATE_PACK_MS: 48 * 60 * 60 * 1000,
});

export const PNM_DISTANCE_UNIT_STORAGE_KEY = 'sp_pnm_distance_unit_v1';
export const PNM_DISTANCE_UNIT_EVENT = 'pnm-distance-unit-changed';
export const MILES_TO_KM = 1.609344;

export function normalizeDistanceUnit(raw) {
  return String(raw || '').toLowerCase() === 'km' ? 'km' : 'mi';
}

export function readDistanceUnit() {
  if (typeof window === 'undefined') return 'mi';
  try {
    return normalizeDistanceUnit(window.localStorage.getItem(PNM_DISTANCE_UNIT_STORAGE_KEY));
  } catch {
    return 'mi';
  }
}

export function writeDistanceUnit(unit) {
  const normalized = normalizeDistanceUnit(unit);
  if (typeof window === 'undefined') return normalized;
  try {
    window.localStorage.setItem(PNM_DISTANCE_UNIT_STORAGE_KEY, normalized);
    window.dispatchEvent(new CustomEvent(PNM_DISTANCE_UNIT_EVENT, { detail: { unit: normalized } }));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
  return normalized;
}

export function milesToKm(miles) {
  if (miles === null || miles === undefined || miles === '' || typeof miles === 'boolean') return null;
  const n = Number(miles);
  if (!Number.isFinite(n) || n < 0) return null;
  return n * MILES_TO_KM;
}

export function formatDistance(miles, unit = 'mi') {
  if (miles === null || miles === undefined || miles === '' || typeof miles === 'boolean') return '';
  const n = Number(miles);
  if (!Number.isFinite(n) || n < 0) return '';
  const u = normalizeDistanceUnit(unit);
  if (u === 'km') {
    const km = n * MILES_TO_KM;
    if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m`;
    return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
  }
  if (n < 0.25) return `${Math.max(100, Math.round((n * 5280) / 100) * 100)} ft`;
  return `${n < 10 ? n.toFixed(1) : Math.round(n)} mi`;
}

export function formatRadiusOption(miles, unit = 'mi') {
  const n = Number(miles);
  if (!Number.isFinite(n) || n <= 0) return '';
  const u = normalizeDistanceUnit(unit);
  if (u === 'km') {
    return `${Math.round(n * MILES_TO_KM)} Km`;
  }
  return `${Math.round(n)} Mi`;
}

export const CURRENCY_SYMBOLS = Object.freeze({
  USD: '$',
  CAD: 'CA$',
  GBP: '£',
  EUR: '€',
});

export function formatBuyInCurrency(amount, currency = 'USD') {
  if (amount === null || amount === undefined || amount === '' || typeof amount === 'boolean') return '';
  const n = Number(String(amount).replace(/[$,\s]/g, ''));
  if (!Number.isFinite(n) || n < 0) return '';
  const code = String(currency || 'USD').trim().toUpperCase();
  const sym = CURRENCY_SYMBOLS[code] || '$';
  return `${sym}${Math.round(n).toLocaleString('en-US')}`;
}

export const US_STATE_NAME_TO_CODE = Object.freeze({
  ALABAMA: 'AL', ALASKA: 'AK', ARIZONA: 'AZ', ARKANSAS: 'AR', CALIFORNIA: 'CA',
  COLORADO: 'CO', CONNECTICUT: 'CT', DELAWARE: 'DE', 'DISTRICT OF COLUMBIA': 'DC',
  FLORIDA: 'FL', GEORGIA: 'GA', HAWAII: 'HI', IDAHO: 'ID', ILLINOIS: 'IL',
  INDIANA: 'IN', IOWA: 'IA', KANSAS: 'KS', KENTUCKY: 'KY', LOUISIANA: 'LA',
  MAINE: 'ME', MARYLAND: 'MD', MASSACHUSETTS: 'MA', MICHIGAN: 'MI', MINNESOTA: 'MN',
  MISSISSIPPI: 'MS', MISSOURI: 'MO', MONTANA: 'MT', NEBRASKA: 'NE', NEVADA: 'NV',
  'NEW HAMPSHIRE': 'NH', 'NEW JERSEY': 'NJ', 'NEW MEXICO': 'NM', 'NEW YORK': 'NY',
  'NORTH CAROLINA': 'NC', 'NORTH DAKOTA': 'ND', OHIO: 'OH', OKLAHOMA: 'OK',
  OREGON: 'OR', PENNSYLVANIA: 'PA', 'RHODE ISLAND': 'RI', 'SOUTH CAROLINA': 'SC',
  'SOUTH DAKOTA': 'SD', TENNESSEE: 'TN', TEXAS: 'TX', UTAH: 'UT', VERMONT: 'VT',
  VIRGINIA: 'VA', WASHINGTON: 'WA', 'WEST VIRGINIA': 'WV', WISCONSIN: 'WI', WYOMING: 'WY',
});

export function normalizeUsStateCode(raw) {
  const s = String(raw || '').trim().toUpperCase();
  if (!s) return '';
  if (/^[A-Z]{2}$/.test(s)) return s;
  return US_STATE_NAME_TO_CODE[s] || '';
}

/**
 * Deterministic drive-time estimation from straight-line (haversine) miles.
 * Uses a conservative 1.25x road-routing factor and tiered average speeds
 * (<=5 mi @ 25 mph, 5..20 mi @ 38 mph, >20 mi @ 55 mph). Returns null for
 * missing, empty, boolean, negative, or non-finite inputs.
 */
export function estimateDriveMinutes(straightLineMiles) {
  if (straightLineMiles == null || straightLineMiles === '' || typeof straightLineMiles === 'boolean') return null;
  const miles = Number(straightLineMiles);
  if (!Number.isFinite(miles) || miles < 0) return null;
  if (miles < 0.25) return 2;

  const roadMiles = miles * 1.25;
  let hours = 0;
  if (roadMiles <= 5) {
    hours = roadMiles / 25;
  } else if (roadMiles <= 20) {
    hours = 5 / 25 + (roadMiles - 5) / 38;
  } else {
    hours = 5 / 25 + 15 / 38 + (roadMiles - 20) / 55;
  }

  return Math.max(2, Math.round(hours * 60));
}

/** Human-readable drive-time label (e.g. "~12 min", "~1h 15m") or empty string. */
export function formatDriveTime(straightLineMiles) {
  const minutes = estimateDriveMinutes(straightLineMiles);
  if (minutes == null) return '';
  if (minutes < 60) return `~${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `~${hrs}h ${rem}m` : `~${hrs}h`;
}
