// What a player pinned to their own Hub: up to four places for the bottom row
// and one choice for each blue box. A place is a directory id, or one page, club,
// player or poker room by its own id. Addresses are always built here and never
// stored, so saved data cannot become a link to somewhere else.
import { getHubDestination } from './navigation.mjs';
import { venuePlateUrl } from '../../components/poker-near-me/venuePlates.js';
import { phrase } from './words.mjs';

export const MAX_PINS = 4;
export const SHORTCUTS_CHANGED = 'sp:hub-shortcuts-changed';
export const GAMES_STALE = 'sp:hub-games-stale';

const PREFIX = 'sp:hub-shortcuts:v1:user:';
const KEPT_PLACES = 16;
const PLACE = /^(?:(page|club|player):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})|(room):([1-9]\d{0,9}))$/;
const USERNAME = /^[^\s/?#\u0000-\u001f\u007f]{1,64}$/;
const HREF = {
  page: id => '/hub/social-pages/' + id,
  club: id => '/hub/club-arena/clubs/' + id,
  room: id => '/hub/venues/' + id,
  // Profiles open by username, which can change; the id keeps the pin.
  player: (_id, slug) => '/hub/user/' + encodeURIComponent(slug),
};
/** Cash outs waiting on this player. Only the live games answer says how many. */
export const REQUESTS = 'requests';

export const EMPTY_SHORTCUTS = Object.freeze({ left: 'auto', right: 'auto', pins: Object.freeze([]), places: Object.freeze({}) });
export const pagePlaceId = id => `page:${String(id).toLowerCase()}`;
export const clubPlaceId = id => `club:${String(id).toLowerCase()}`;
export const placeKind = id => { const [, named, , room] = PLACE.exec(id) ?? []; return named ?? room ?? null; };
/** Kinds the server can look up again. Clubs come with the live games answer. */
export const isLookedUp = id => ['page', 'player', 'room'].includes(placeKind(id));
/** Kinds the row remembers after a visit. A profile you looked at is nobody else's business. */
export const isRemembered = id => ['page', 'room'].includes(placeKind(id));
const name = value => String(value ?? '');
export const pagePlace = page => ({ id: pagePlaceId(page.id), name: name(page.name), image: venuePlateUrl(page.linked_venue_id) || cleanImage(page.logo_url) || cleanImage(page.avatar_url) });
export const roomPlace = venue => ({ id: 'room:' + venue.id, name: name(venue.name), image: venuePlateUrl(venue.id) || cleanImage(venue.host_venue_logo_url) || cleanImage(venue.logo_url) || cleanImage(venue.profile_photo_url) });
export const playerPlace = profile => ({
  id: 'player:' + String(profile.id).toLowerCase(), slug: profile.username, name: name(profile.display_name || profile.username),
  image: (profile.use_avatar_as_profile_pic ? profile.arena_avatar_url : null) || profile.avatar_url || null,
});

/** True for anything a player can pin: a directory page, a social page or a club. */
export const isPlace = id => typeof id === 'string' && (PLACE.test(id) || Boolean(getHubDestination(id)?.href));

const cleanName = value => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '');
const cleanImage = value => (typeof value === 'string' && value.length < 500 && /^(https:\/\/|\/(?!\/))/.test(value) ? value : null);

function cleanPlaces(value) {
  const places = {};
  if (!value || typeof value !== 'object') return places;
  for (const id of Object.keys(value).slice(-KEPT_PLACES * 2)) {
    const label = PLACE.test(id) ? cleanName(value[id]?.name) : '';
    const { slug, seen, gone } = value[id] ?? {};
    const player = placeKind(id) === 'player';
    if (!label || (player && !(typeof slug === 'string' && USERNAME.test(slug)))) continue;
    places[id] = {
      name: label, image: cleanImage(value[id].image), ...(player ? { slug } : {}),
      ...(Number.isFinite(Date.parse(seen)) ? { seen } : {}), ...(gone === true ? { gone } : {}),
    };
  }
  return places;
}

/** Only known places with a name survive, whatever was saved. */
export function cleanShortcuts(saved) {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return EMPTY_SHORTCUTS;
  const places = cleanPlaces(saved.places);
  const usable = id => isPlace(id) && (!PLACE.test(id) || Boolean(places[id]));
  const boxed = id => id === REQUESTS || usable(id);
  return {
    left: boxed(saved.left) ? saved.left : 'auto',
    right: saved.right === 'none' || boxed(saved.right) ? saved.right : 'auto',
    pins: [...new Set(Array.isArray(saved.pins) ? saved.pins : [])].filter(usable).slice(0, MAX_PINS),
    places,
  };
}

const store = () => globalThis.window?.localStorage;
// Full or blocked storage must not make the next choice start from old ones.
const thisVisit = new Map();
function load(key, storage) {
  if (thisVisit.has(key)) return thisVisit.get(key);
  try { return JSON.parse(storage?.getItem(key) || 'null'); } catch { return null; }
}
function keep(key, value, storage) {
  try {
    if (!storage) throw new Error('no storage');
    storage.setItem(key, JSON.stringify(value));
    thisVisit.delete(key);
  } catch { thisVisit.set(key, value); }
}
export function readShortcuts(userId, storage = store()) {
  if (!userId) return EMPTY_SHORTCUTS;
  return cleanShortcuts(load(PREFIX + userId, storage));
}

const inUse = ({ left, right, pins }) => new Set([left, right, ...pins]);

/** Keep every chosen place, and the newest names of the rest. `account` is what the
 *  account held when this device last heard from it. Both go in one record: kept
 *  apart, full storage could take the small one and refuse the other, and pins
 *  this device never stored would then read as pins the player removed. */
export function writeShortcuts(userId, next, storage = store(), account = readAccountChoices(userId, storage)) {
  if (!userId) return EMPTY_SHORTCUTS;
  const clean = cleanShortcuts(next);
  const used = inUse(clean);
  const spare = Object.keys(clean.places).filter(id => !used.has(id)).slice(-KEPT_PLACES);
  const kept = { ...clean, places: Object.fromEntries(Object.entries(clean.places).filter(([id]) => used.has(id) || spare.includes(id))) };
  keep(PREFIX + userId, account ? { ...kept, account: choicesOf(account) } : kept, storage);
  globalThis.window?.dispatchEvent?.(new CustomEvent(SHORTCUTS_CHANGED, { detail: { userId, shortcuts: kept } }));
  return kept;
}

export const choicesOf = ({ left, right, pins }) => ({ left, right, pins: [...pins] });
export const sameChoices = (a, b) => JSON.stringify(choicesOf(a)) === JSON.stringify(choicesOf(b));

/** The choices the account held when this device last heard from it, or null if it never has. */
export function readAccountChoices(userId, storage = store()) {
  const saved = userId ? load(PREFIX + userId, storage)?.account : null;
  return Array.isArray(saved?.pins) ? choicesOf(saved) : null;
}

/** What this device changed since `base`, applied to what the account holds now.
 *  A device that has not heard from the account can add to it, never wipe it. */
export function mergeShortcuts(base, device, account) {
  const was = base ?? EMPTY_SHORTCUTS;
  const same = JSON.stringify(was.pins) === JSON.stringify(account.pins);
  const pins = same ? device.pins : [
    ...account.pins.filter(id => device.pins.includes(id) || !was.pins.includes(id)),
    ...device.pins.filter(id => !was.pins.includes(id) && !account.pins.includes(id)),
  ];
  const side = name => (device[name] === was[name] ? account[name] : device[name]);
  return cleanShortcuts({ left: side('left'), right: side('right'), pins, places: { ...account.places, ...device.places } });
}

/** The account copy holds the choices, never the list of pages visited. */
export function accountCopy(shortcuts) {
  const used = inUse(shortcuts);
  return { ...shortcuts, places: Object.fromEntries(Object.entries(shortcuts.places).filter(([id]) => used.has(id))) };
}

/** Learn or refresh one named place. `seen` is when the player last opened it. */
export function withPlace(shortcuts, { id, name: label, image = null, slug, seen }) {
  if (!PLACE.test(id) || !cleanName(label)) return shortcuts;
  const { [id]: old, ...others } = shortcuts.places;
  const fresh = cleanPlaces({ [id]: { name: label, image, slug: slug ?? old?.slug, seen: seen ?? old?.seen } });
  return fresh[id] ? { ...shortcuts, places: { ...others, ...fresh } } : shortcuts;
}

/** Fold in what the server knows now: new names, and places that no longer exist. */
export function withAnswer(shortcuts, { found = {}, gone = [] } = {}) {
  const places = { ...shortcuts.places };
  for (const [id, now] of Object.entries(found)) {
    if (!places[id]) continue;
    const next = withPlace(shortcuts, { id, name: now.name, image: now.image, slug: now.slug }).places[id];
    if (next) places[id] = next;
  }
  for (const id of gone) if (places[id]) places[id] = { ...places[id], gone: true };
  return JSON.stringify(places) === JSON.stringify(shortcuts.places) ? shortcuts : { ...shortcuts, places };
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

/** { id, label, href, image, kind, gone } for one place, or null when nothing is known of it. */
export function describePlace(id, places = {}) {
  if (id === REQUESTS) return { id, kind: REQUESTS, label: 'Cash Out Requests', image: null, href: null };
  const kind = placeKind(id);
  if (kind) {
    const known = places[id];
    return known ? {
      id, kind, label: known.name, image: known.image, href: HREF[kind](id.slice(kind.length + 1), known.slug), ...(known.gone ? { gone: true } : {}),
    } : null;
  }
  const entry = getHubDestination(id);
  return entry?.href ? { id, kind: 'feature', label: entry.label, image: null, href: entry.href } : null;
}

/** What is happening at a page or room now: live tables first, then posts since the last visit. */
export function placeActivity(now, seen, words = null) {
  const say = (name, ...values) => phrase(words, name, ...values);
  if (now?.tables > 0) return { short: say('gLiveShort', now.tables), long: say(now.tables === 1 ? 'gLive1' : 'gLive', now.tables) };
  const since = Date.parse(seen);
  const posts = Number.isFinite(since) ? (now?.posts ?? []).filter(at => Date.parse(at) > since).length : 0;
  const shown = posts > 9 ? '9+' : posts;
  return posts ? { short: say(posts === 1 ? 'gNewShort1' : 'gNewShort', shown), long: say(posts === 1 ? 'gPost1' : 'gPosts', shown) } : null;
}

/** Pins first and in the player's order, then what the row would show anyway. */
export function rowIds(pins, recent) {
  return [...new Set([...pins, ...recent])].slice(0, MAX_PINS);
}
/** The name of a phrase in words.mjs, or null to keep the row's own heading. */
export function rowHeading(pins) {
  if (!pins.length) return null;
  return pins.length >= MAX_PINS ? 'rowMine' : 'rowMixed';
}

/** What a pin counts as. Never which page, club, player or room it was. */
export function countedAs(id) {
  if (id === REQUESTS) return REQUESTS;
  return { page: 'social-page', club: 'poker-club', player: 'player-profile', room: 'poker-room' }[placeKind(id)] ?? id;
}
