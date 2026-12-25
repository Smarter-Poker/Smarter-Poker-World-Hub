// What a player pinned to their own Hub: up to four places for the bottom row
// and one choice for each blue box. A place is a directory id, 'page:<uuid>' for
// a social page or 'club:<uuid>' for a club. Addresses are always built here and
// never stored, so saved data cannot become a link to somewhere else.
import { getHubDestination } from './navigation.mjs';

export const MAX_PINS = 4;
export const SHORTCUTS_CHANGED = 'sp:hub-shortcuts-changed';
export const GAMES_STALE = 'sp:hub-games-stale';

const PREFIX = 'sp:hub-shortcuts:v1:user:';
const KEPT_PLACES = 16;
const PLACE = /^(page|club):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const HREF = { page: '/hub/social-pages/', club: '/hub/club-arena/clubs/' };

export const EMPTY_SHORTCUTS = Object.freeze({ left: 'auto', right: 'auto', pins: Object.freeze([]), places: Object.freeze({}) });
export const pagePlaceId = id => `page:${String(id).toLowerCase()}`;
export const clubPlaceId = id => `club:${String(id).toLowerCase()}`;
export const isPagePlace = id => typeof id === 'string' && id.startsWith('page:') && PLACE.test(id);

/** True for anything a player can pin: a directory page, a social page or a club. */
export const isPlace = id => typeof id === 'string' && (PLACE.test(id) || Boolean(getHubDestination(id)?.href));

const cleanName = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 60) : '');
const cleanImage = value => (typeof value === 'string' && value.length < 500 && /^(https:\/\/|\/(?!\/))/.test(value) ? value : null);

function cleanPlaces(value) {
  const places = {};
  if (!value || typeof value !== 'object') return places;
  for (const id of Object.keys(value).slice(-KEPT_PLACES * 2)) {
    const name = PLACE.test(id) ? cleanName(value[id]?.name) : '';
    if (name) places[id] = { name, image: cleanImage(value[id].image) };
  }
  return places;
}

/** Only known places with a name survive, whatever was saved. */
export function cleanShortcuts(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return EMPTY_SHORTCUTS;
  const places = cleanPlaces(saved.places);
  const usable = id => isPlace(id) && (!PLACE.test(id) || Boolean(places[id]));
  return {
    left: usable(saved.left) ? saved.left : 'auto',
    right: saved.right === 'none' || usable(saved.right) ? saved.right : 'auto',
    pins: [...new Set(Array.isArray(saved.pins) ? saved.pins : [])].filter(usable).slice(0, MAX_PINS),
    places,
  };
}

const store = () => globalThis.window?.localStorage;
export function readShortcuts(userId, storage = store()) {
  if (!userId) return EMPTY_SHORTCUTS;
  try { return cleanShortcuts(JSON.parse(storage?.getItem(PREFIX + userId) || 'null')); } catch { return EMPTY_SHORTCUTS; }
}

const inUse = ({ left, right, pins }) => new Set([left, right, ...pins]);

/** Keep every chosen place, and the newest names of the rest. */
export function writeShortcuts(userId, next, storage = store()) {
  if (!userId) return EMPTY_SHORTCUTS;
  const clean = cleanShortcuts(next);
  const used = inUse(clean);
  const spare = Object.keys(clean.places).filter(id => !used.has(id)).slice(-KEPT_PLACES);
  const kept = { ...clean, places: Object.fromEntries(Object.entries(clean.places).filter(([id]) => used.has(id) || spare.includes(id))) };
  try { storage?.setItem(PREFIX + userId, JSON.stringify(kept)); } catch { /* This visit only. */ }
  globalThis.window?.dispatchEvent?.(new CustomEvent(SHORTCUTS_CHANGED, { detail: { userId, shortcuts: kept } }));
  return kept;
}

/** The account copy holds the choices, never the list of pages visited. */
export function accountCopy(shortcuts) {
  const used = inUse(shortcuts);
  return { ...shortcuts, places: Object.fromEntries(Object.entries(shortcuts.places).filter(([id]) => used.has(id))) };
}

/** Learn or refresh the name and picture of a page or club. */
export function withPlace(shortcuts, id, name, image = null) {
  if (!PLACE.test(id) || !cleanName(name)) return shortcuts;
  const { [id]: _old, ...others } = shortcuts.places;
  return { ...shortcuts, places: { ...others, [id]: { name: cleanName(name), image: cleanImage(image) } } };
}

export function togglePin(shortcuts, id) {
  if (shortcuts.pins.includes(id)) return { ...shortcuts, pins: shortcuts.pins.filter(pin => pin !== id) };
  return shortcuts.pins.length < MAX_PINS && isPlace(id) ? { ...shortcuts, pins: [...shortcuts.pins, id] } : shortcuts;
}

export function movePinUp(shortcuts, id) {
  const at = shortcuts.pins.indexOf(id);
  if (at < 1) return shortcuts;
  const pins = [...shortcuts.pins];
  [pins[at - 1], pins[at]] = [pins[at], pins[at - 1]];
  return { ...shortcuts, pins };
}

/** { id, label, href, image, kind } for one saved place, or null when it is gone. */
export function describePlace(id, places = {}) {
  const [, kind, uuid] = PLACE.exec(id) ?? [];
  if (kind) return places[id] ? { id, kind, label: places[id].name, image: places[id].image, href: HREF[kind] + uuid } : null;
  const entry = getHubDestination(id);
  return entry?.href ? { id, kind: 'feature', label: entry.label, image: null, href: entry.href } : null;
}

/** Pins first and in the player's order, then what the row would show anyway. */
export function rowIds(pins, recent) {
  return [...new Set([...pins, ...recent])].slice(0, MAX_PINS);
}
export function rowHeading(pins, heading) {
  if (!pins.length) return heading;
  return pins.length >= MAX_PINS ? 'My Shortcuts' : 'Shortcuts And Recent';
}
