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
