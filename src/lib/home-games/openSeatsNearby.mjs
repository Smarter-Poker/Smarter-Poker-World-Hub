// "Open Seats Near You" on My Poker Nights. Everything here comes from the
// public discovery API: whole-mile distances, city and state, the next game's
// time and its open seat count. No address or coordinate is shown.
import { manualArea, manualOnly } from '../poker-near-me/manualOrigin.mjs';

export const NEARBY_LIMIT = 5;
export const NEARBY_RADIUS_MILES = 50;
export const LOCATION_KEY = 'sp-user-gps';
const DAY = 86400000;

/** The location fix the Home Games directory saved on this device, when still fresh. */
export function savedLocation(raw, now = Date.now()) {
  try {
    const fix = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Number.isFinite(fix?.lat) || !Number.isFinite(fix?.lng)) return null;
    if (Math.abs(fix.lat) > 90 || Math.abs(fix.lng) > 180) return null;
    const age = now - fix.time;
    if (!fix.time || !(age >= 0) || age >= DAY) return null;
    return { lat: fix.lat, lng: fix.lng };
  } catch { return null; }
}

/**
 * The area this player already chose or shared, as "27.91,-82.79", or null. The same one
 * savedDiscovery() opens Poker Near Me with, to about a mile. Nothing is asked for: location
 * turned off, or an area another account picked on this device, is no area.
 */
export function sharedArea(userId, target = typeof window === 'undefined' ? null : window, now = Date.now()) {
  try {
    const store = target.localStorage;
    if (store.getItem('pnm_location_enabled') === '0') return null;
    const at = manualOnly(target) ? manualArea(store) : savedLocation(store.getItem(LOCATION_KEY), now);
    if (!at || (at.account && at.account !== userId)) return null;
    return at.lat.toFixed(2) + ',' + at.lng.toFixed(2);
  } catch { return null; }
}

/** Discovery request for games around a fix. Two decimals is ample for whole-mile results. */
export function nearbyDiscoverUrl({ lat, lng, radius }, radiusMiles = radius ?? NEARBY_RADIUS_MILES) {
  const params = new URLSearchParams({
    lat: Number(lat).toFixed(2), lng: Number(lng).toFixed(2),
    radius_miles: String(radiusMiles), limit: '50',
  });
  return '/api/public/home-games/discover?' + params;
}

/**
 * Up to `limit` games with an open seat in their next game, nearest first.
 * A game is listed only when it has its own public page to link to, its RSVPs
 * are open, and the player is not already in it.
 */
export function nearbyOpenSeats(groups, { exclude = [], limit = NEARBY_LIMIT } = {}) {
  const mine = new Set(exclude);
  return (Array.isArray(groups) ? groups : [])
    .filter(g => g && g.slug && /^[a-z0-9_-]+$/i.test(g.slug) && !mine.has(g.id)
      && g.next_game_date && !g.next_game_rsvp_closed && Number(g.next_game_seats_left) > 0)
    .map(g => ({
      id: g.id,
      href: '/hub/home-games/' + g.slug + (g.next_game_id ? '?seatEvent=' + encodeURIComponent(g.next_game_id) : ''),
      name: g.name || 'Home Game',
      title: g.next_game_title || '',
      place: [g.city, g.state].filter(Boolean).join(', '),
      distance: Number.isFinite(g.distance_miles) ? g.distance_miles : null,
      seats: Number(g.next_game_seats_left),
      date: g.next_game_date,
      time: String(g.next_game_time || '').slice(0, 5),
      zone: g.next_game_zone || '',
      game: [(g.next_game_type || g.default_game_type || '').toUpperCase(), g.next_game_stakes || g.default_stakes || ''].filter(Boolean).join(' '),
    }))
    .sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity))
    .slice(0, limit);
}
