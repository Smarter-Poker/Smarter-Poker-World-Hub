// Saved Home Games searches live on the player's account (2026-12-22).
//
// Until then they lived in one browser's device storage, so they did not
// follow the player and nothing on the server could ever tell the player about
// a new match. Every function here goes through the signed-in player's own
// database session; identity is the session, never an argument.
//
// The database returns the same payload from every call, so the screen always
// shows what is stored: { searches, limit, alertsPaused }.
import { SAVED_SEARCH_LIMIT, SAVED_SEARCH_SEEN_MAX, validSavedName, validSavedValue, coarsePoint, searchUsesLocation, storedSearchValue } from './savedSearchMatch.mjs';

/** Where searches were kept before they moved to the account. */
export const deviceSearchKey = (userId) => 'pnm.home.saved.v1.' + userId;

const CODES = Object.freeze({
  AUTH_REQUIRED: 'Sign In To Use Saved Searches.',
  INVALID_SAVED_SEARCH: 'That Search Could Not Be Saved. Check The Name And Try Again.',
  SAVED_SEARCH_LIMIT: 'Remove A Search Before Saving Another.',
  SAVED_SEARCH_NOT_FOUND: 'That Search Is No Longer Saved.',
  SAVED_SEARCH_ALERT_UNAVAILABLE: 'Friends Attending And Playing Now Filters Cannot Be Alerted. Remove Them From The Search First.',
  LOCATION_REQUIRED: 'Enable Location To Alert On A Radius Search. A State Or City Search Can Be Alerted Without Location.',
});

/** Words for a refused or failed saved search request. Never a raw database message. */
export function savedSearchError(error, fallback = 'Saved Searches Are Unavailable Right Now. Try Again.') {
  const code = String(error?.message || '').trim();
  return Object.hasOwn(CODES, code) ? CODES[code] : fallback;
}

function entry(row) {
  if (!row || typeof row.id !== 'string' || !validSavedName(row.name) || !validSavedValue(row.value)) return null;
  return {
    id: row.id,
    name: row.name,
    value: row.value,
    seen: Array.isArray(row.seen) ? row.seen.filter(v => typeof v === 'string') : [],
    alerts: row.alerts === true,
    hasLocation: row.hasLocation === true,
  };
}

/** The stored list as the screen reads it. A shape this cannot read is an error, never an empty list. */
export function readSavedSearches(data) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.searches)) throw new Error('Unreadable Saved Searches');
  return {
    searches: data.searches.map(entry).filter(Boolean).slice(0, SAVED_SEARCH_LIMIT),
    alertsPaused: data.alertsPaused === true,
    imported: Number.isInteger(data.imported) ? data.imported : 0,
  };
}

async function call(db, name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return readSavedSearches(data);
}

const marks = (seen) => (Array.isArray(seen) ? seen : []).filter(v => typeof v === 'string' && v.length <= 200).slice(0, SAVED_SEARCH_SEEN_MAX);

export const listSavedSearches = (db) => call(db, 'hg_my_saved_searches');
export const saveSearch = (db, name, value, seen) => call(db, 'hg_save_search', { p_name: String(name).trim(), p_value: storedSearchValue(value), p_seen: marks(seen) });
export const removeSavedSearch = (db, id) => call(db, 'hg_remove_saved_search', { p_id: id });
export const markSavedSearchSeen = (db, id, seen) => call(db, 'hg_mark_saved_search_seen', { p_id: id, p_seen: marks(seen) });

/**
 * The player's opt-in for one search. A location is sent only when the search
 * has a radius, and only as a coarse point (two decimals). Turning alerts off
 * sends none, and the database deletes the one it held.
 */
export function setSavedSearchAlerts(db, search, on, location) {
  const point = on && searchUsesLocation(search?.value) ? coarsePoint(location) : null;
  return call(db, 'hg_set_saved_search_alerts', { p_id: search.id, p_on: on === true, p_lat: point?.lat ?? null, p_lng: point?.lng ?? null });
}

/** The entries a device kept, in the shape the screen wrote them. Unreadable ones are left out. */
export function deviceSearches(raw) {
  let stored;
  try { stored = JSON.parse(raw || '[]'); } catch { return []; }
  if (!Array.isArray(stored)) return [];
  return stored.filter(item => validSavedName(item?.name) && validSavedValue(item.value)
    && Array.isArray(item.events) && item.events.every(v => typeof v === 'string'))
    .slice(0, SAVED_SEARCH_LIMIT)
    .map(item => ({ name: item.name.trim(), value: item.value, events: marks(item.events) }));
}

/**
 * One-time move of this device's searches to the account. The device copy is
 * removed only after the account confirmed the import, so a failed request
 * loses nothing and is tried again on the next visit. Returns the stored list
 * when something was imported, otherwise null.
 */
export async function importDeviceSearches(db, storage, userId) {
  const key = deviceSearchKey(userId);
  let raw;
  try { raw = storage.getItem(key); } catch { return null; }
  if (raw == null) return null;
  const items = deviceSearches(raw);
  let result = null;
  if (items.length) result = await call(db, 'hg_import_saved_searches', { p_items: items });
  try { storage.removeItem(key); } catch { /* The account holds them now; a second import adds nothing. */ }
  return result;
}
