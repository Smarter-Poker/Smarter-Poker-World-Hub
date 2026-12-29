import { tourCalendarToday, tourStopRange } from './tourStopCalendar.mjs';
import { toLeafletLatLng } from './mapPoint.mjs';

// Shared by the lobby, venue searches and their API requests. A stale
// panel-specific selection must never override the current search area.
export function lobbyRadius(filters = {}) {
  const value = Number(filters.radius ?? filters.nmRadius);
  return Number.isInteger(value) && value > 0 ? Math.min(value,150) : 50;
}

// Never compare the rounded distance printed on a card to a search boundary.
export function milesFrom(center, row) {
  const a = toLeafletLatLng(center?.lat, center?.lng);
  const b = toLeafletLatLng(row?.latitude ?? row?.lat, row?.longitude ?? row?.lng);
  if (!a || !b) return Infinity;
  const rad = Math.PI / 180;
  const h = Math.sin((b[0]-a[0])*rad/2)**2 +
    Math.cos(a[0]*rad)*Math.cos(b[0]*rad)*Math.sin((b[1]-a[1])*rad/2)**2;
  return 3958.7613 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export function localRows(rows, center, radius) {
  if ((!center && radius == null) || String(radius).toLowerCase() === 'any' || radius === 'all') return rows;
  const limit = Number(radius);
  if (!Number.isFinite(limit) || limit <= 0) return [];
  return rows.filter(row => milesFrom(center, row) <= limit);
}

export function locationQuery({lat, lng, radius}) {
  if (lat === undefined && lng === undefined) return null;
  const coords = toLeafletLatLng(lat, lng);
  const miles = Number(radius ?? 50);
  if (!coords || Array.isArray(radius) || !Number.isFinite(miles) || miles <= 0) return false;
  return {lat: coords[0], lng: coords[1], radius: miles};
}

// Only documented coordinates or a unique venue match qualify. A city
// centroid or the first poker room in a city is not a tournament location.
export function hostPoint(row, rooms = []) {
  const coords = toLeafletLatLng(row?.latitude ?? row?.lat, row?.longitude ?? row?.lng);
  const ownPoint = coords && {latitude:coords[0],longitude:coords[1]};
  const norm = v => String(v || '').trim().toLowerCase();
  const name = norm(row?.venue_name || row?.venue || row?.host_venue_name);
  const [city,state] = String(row?.location || '').split(',');
  if (!row?.venue_id && !name) return ownPoint;
  const hits = rooms.filter(room => row.venue_id
    ? String(room.id) === String(row.venue_id)
    : norm(room.name) === name &&
      (!norm(row.city || city) || norm(room.city) === norm(row.city || city)) &&
      (!norm(row.state || state) || norm(room.state) === norm(row.state || state)));
  if (hits.length !== 1) return ownPoint;
  // Traveling organizers can have a permanent office in a different city.
  // Use the stop's coordinates and never borrow a different site's branding.
  if (ownPoint && milesFrom({lat:ownPoint.latitude,lng:ownPoint.longitude}, hits[0]) > 0.1) return ownPoint;
  const point = toLeafletLatLng(hits[0].latitude, hits[0].longitude);
  return point ? {...hits[0], latitude:ownPoint?.latitude ?? point[0], longitude:ownPoint?.longitude ?? point[1]} : ownPoint;
}

export function localEvents(rows, center, radius, rooms) {
  if ((!center && radius == null) || radius === 'all' || radius === 'any') return rows;
  return rows.filter(row => milesFrom(center, hostPoint(row, rooms)) <= Number(radius));
}

export function localTours(tours, center, radius, rooms, day = tourCalendarToday()) {
  if ((!center && radius == null) || radius === 'all' || radius === 'any') return tours;
  return tours.flatMap(tour => {
    const scoped = {...tour};
    let count = 0;
    for (const key of Object.keys(tour)) {
      if (!/^(stops|series)(_[0-9]{4})?$|^upcoming_series$/.test(key) || !Array.isArray(tour[key])) continue;
      const stops = tour[key].filter(stop => tourStopRange(stop)?.end >= day);
      scoped[key] = localEvents(stops, center, radius, rooms);
      count += scoped[key].length;
    }
    if (Array.isArray(scoped.upcoming_series)) {
      scoped.upcoming_series_total = scoped.upcoming_series.length;
      scoped.has_schedule = scoped.upcoming_series_total > 0;
    }
    return count ? [scoped] : [];
  });
}

import { manualOnly, manualArea } from './manualOrigin.mjs';

export function savedDiscovery() {
  try {
    if (manualOnly()) {
      const area = manualArea(localStorage);
      return area ? locationQuery(area) : null;
    }
    const gps = JSON.parse(localStorage.getItem('sp-user-gps') || 'null');
    const filters = JSON.parse(localStorage.getItem('poker-near-me-search-filters') || '{}');
    const age = Date.now() - Number(gps?.time);
    if (!(age >= 0 && age < 86400000)) return null;
    return locationQuery({lat:gps.lat,lng:gps.lng,radius:filters.radius ?? 50}) || null;
  } catch {
    return null;
  }
}

// Compare complete blind pairs. A room spreading $1/$3 does not spread
// $1/$2 unless a separate game explicitly reports that pair.
export function matchesBlinds(value, requested) {
  if (!requested || requested === 'all' || requested === 'any') return true;
  const target = String(requested).replaceAll('$','').match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)(\+)?$/);
  if (!target) return false;
  for (const match of String(value || '').matchAll(/(?:^|[^\d.])\$?(\d+(?:\.\d+)?)\s*\/\s*\$?(\d+(?:\.\d+)?)(?![\d.])/g)) {
    const small = Number(match[1]), big = Number(match[2]);
    if (target[3] ? small >= +target[1] && big >= +target[2] : small === +target[1] && big === +target[2]) return true;
  }
  return false;
}

export function cashRoomSearch(rooms, query, selected, decode = String) {
  const text = query.trim().toLowerCase();
  if (!text && !selected) return rooms;
  return rooms.filter(room => {
    if (selected) {
      const sameRoom = (selected.id != null && room.id === selected.id)
        || (selected.bravo_slug && room.bravo_slug === selected.bravo_slug);
      if (!sameRoom) return false;
    }
    return decode(room.name || '').toLowerCase().includes(text);
  });
}

export function comparisonRooms(rooms, center) {
  if (!center) return [];
  return localRows(rooms, center, center.radius)
    .slice().sort((a, b) => milesFrom(center, a) - milesFrom(center, b));
}

// Permission belongs to this device. A denied GPS refresh must never erase
// a city that the player deliberately picked or disable another device.
export function discardDeniedGps(target = window) {
  try {
    const store = target.localStorage;
    if (store.getItem('pnm_location_mode') === 'manual') return false;
    for (const key of ['sp-user-gps', 'pnm_last_location', 'pnm_last_city', 'pnm_last_state']) store.removeItem(key);
    target.dispatchEvent(new Event('sp_user_gps_updated'));
  } catch { /* Still clear component state if iOS blocks storage. */ }
  return true;
}

// A directory selection takes precedence over the lobby when entering Home Games.
export function homeGameRadius(requested, saved) {
  for (const value of [requested, saved?.radius]) {
    const miles = Number(value);
    if (miles >= 1 && miles <= 500) return miles;
  }
  return 50;
}
