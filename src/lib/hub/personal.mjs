// A player's own shortcuts into the shared directory. Everything is stored as
// directory ids, never URLs, so a moved or retired page cannot leave a dead link.
import { HUB_DESTINATIONS, getHubDestination } from './navigation.mjs';

const PREFIX = 'sp:hub-personal:v1:';
export const MAX_FAVORITES = 12;
export const MAX_RECENT = 4;
export const PERSONAL_CHANGED = 'sp:hub-personal-changed';

const EMPTY = Object.freeze({ favorites: [], recent: [], seen: [], checklistHidden: false, newsSeen: null });
const known = (ids, limit = Infinity) => [...new Set(Array.isArray(ids) ? ids : [])]
  .filter(id => typeof id === 'string' && getHubDestination(id)).slice(0, limit);
const keyFor = userId => PREFIX + (userId ? 'user:' + userId : 'guest');
const store = () => globalThis.window?.localStorage;

export function readPersonal(userId, storage = store()) {
  try {
    const saved = JSON.parse(storage?.getItem(keyFor(userId)) || 'null');
    if (!saved || typeof saved !== 'object') return { ...EMPTY };
    return {
      favorites: known(saved.favorites, MAX_FAVORITES),
      recent: known(saved.recent, MAX_RECENT),
      seen: known(saved.seen),
      checklistHidden: saved.checklistHidden === true,
      newsSeen: typeof saved.newsSeen === 'string' ? saved.newsSeen : null,
    };
  } catch {
    return { ...EMPTY };
  }
}

function write(userId, next, storage = store()) {
  try { storage?.setItem(keyFor(userId), JSON.stringify(next)); } catch { /* This visit only. */ }
  globalThis.window?.dispatchEvent?.(new Event(PERSONAL_CHANGED));
  return next;
}

export function toggleFavorite(userId, id, storage) {
  const now = readPersonal(userId, storage);
  const favorites = now.favorites.includes(id)
    ? now.favorites.filter(item => item !== id)
    : known([...now.favorites, id], MAX_FAVORITES);
  return write(userId, { ...now, favorites }, storage);
}

export function setFavorites(userId, ids, storage) {
  return write(userId, { ...readPersonal(userId, storage), favorites: known(ids, MAX_FAVORITES) }, storage);
}

export function hideChecklist(userId, storage) {
  return write(userId, { ...readPersonal(userId, storage), checklistHidden: true }, storage);
}

export function closeNews(userId, id, storage) {
  return write(userId, { ...readPersonal(userId, storage), newsSeen: id }, storage);
}

export function recordDestination(userId, id, storage) {
  if (!getHubDestination(id)) return readPersonal(userId, storage);
  const now = readPersonal(userId, storage);
  // Home is where the player already is, and display is a setting. They count
  // as seen, never as a place to pick back up.
  const recent = id === 'hub' || id === 'display' ? now.recent : known([id, ...now.recent], MAX_RECENT);
  const seen = now.seen.includes(id) ? now.seen : [...now.seen, id];
  if (seen === now.seen && recent.join() === now.recent.join()) return now;
  return write(userId, { ...now, recent, seen }, storage);
}

const byRoute = new Map();
for (const { id, href } of HUB_DESTINATIONS) if (href) byRoute.set(href, id);
// Several rows open one page at different sections. A bare path means the page.
const bare = path => byRoute.get(path)
  ?? HUB_DESTINATIONS.find(item => item.href?.split('?')[0] === path)?.id ?? null;

export function destinationForRoute(url) {
  if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) return null;
  const full = url.split('#')[0].replace(/\/+(?=\?|$)/, '') || '/';
  return byRoute.get(full) ?? bare(full.split('?')[0]);
}

// Eight optional discoveries. Each completes from a real visit, never a click
// on the list alone, and any one of its ids counts.
export const CHECKLIST = Object.freeze([
  { label: 'Explore Your World Hub', open: 'hub', done: ['hub'] },
  { label: 'Discover Poker Arena', open: 'club-arena', done: ['club-arena', 'my-clubs', 'tournaments', 'join-club'] },
  { label: 'Find Your Messages', open: 'messenger', done: ['messenger'] },
  { label: 'Explore Poker Academy', open: 'poker-academy', done: ['poker-academy'] },
  { label: 'Try A Training Game', open: 'training', done: ['training', 'daily-challenge'] },
  { label: 'Discover Free Tournaments', open: 'freerolls', done: ['freerolls'] },
  { label: 'Customize Your World Hub', open: 'customize', done: ['customize'] },
  { label: 'Meet Geeves', open: 'help', done: ['help'] },
]);

export function checklistProgress({ seen, checklistHidden }) {
  const visited = new Set(['hub', ...seen]);
  const steps = CHECKLIST.map(step => ({ ...step, complete: step.done.some(id => visited.has(id)) }));
  const count = steps.filter(step => step.complete).length;
  return { steps, count, total: steps.length, show: !checklistHidden && count < steps.length };
}
