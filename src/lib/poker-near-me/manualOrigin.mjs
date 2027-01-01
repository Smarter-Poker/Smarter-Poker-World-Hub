// iPadOS can present a Macintosh user agent even in standalone mode.
export function manualOnly(target = typeof window === 'undefined' ? null : window) {
  const nav = target?.navigator;
  return !!(nav?.userAgentData?.mobile || /Android|Mobile|iPhone|iPad|iPod|Silk/i.test(nav?.userAgent)
    || (/Mac/i.test(nav?.platform || nav?.userAgent) && nav.maxTouchPoints > 1)
    || target?.matchMedia?.('(pointer: coarse)')?.matches);
}

export function zipPoint(zip, data) {
  const place = data?.places?.[0];
  if (!/^\d{5}$/.test(zip) || data?.['post code'] !== zip || data['country abbreviation'] !== 'US'
      || !place?.latitude || !place.longitude || !/^[A-Z]{2}$/.test(place['state abbreviation'])) return null;
  const lat = Number(place.latitude), lng = Number(place.longitude);
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng))) return null;
  const city = String(place['place name'] || '').trim();
  return { lat, lng, label: zip, ...(city ? { city } : {}), state: place['state abbreviation'], source: 'zip' };
}

/** What a person calls the area: its city. The ZIP stays in `label`, which is checked on reading. */
export const areaName = (point) => point?.city || point?.label || '';

export function isManualPoint(point) {
  return (point?.source === 'pin' || point?.source === 'zip') &&
    Number.isFinite(point.lat) && Math.abs(point.lat) <= 90 &&
    Number.isFinite(point.lng) && Math.abs(point.lng) <= 180 && !!(point.lat || point.lng);
}

// A search area is a preference, not a sensor reading. Keep it independent
// of the shared browser GPS cache so expiry or a cache refresh cannot move it.
export const AREA_KEY = 'pnm_manual_area_v1';
const FILTERS = 'poker-near-me-search-filters';
export const AREA_EVENT = 'pnm:search-area-changed';
export const validMiles = n => Number.isInteger(n) && n >= 1 && n <= 150;

function stored(store, key) {
  try { return JSON.parse(store.getItem(key)); } catch { return null; }
}

export function migrateManualArea(store, account) {
  if (store.getItem(AREA_KEY)) return;
  const area = manualArea(store);
  if (area) store.setItem(AREA_KEY, JSON.stringify({...area, account:account ?? null}));
}

export function manualArea(store) {
  try { store ??= window.localStorage; } catch { return null; }
  const point = stored(store, AREA_KEY) || stored(store, 'sp-user-gps');
  if (!isManualPoint(point) || !Number.isFinite(point.time) || point.time <= 0 || point.time > Date.now()) return null;
  if (point.source === 'zip' && !/^\d{5}$/.test(point.label)) return null;
  const miles = Number(point.radius ?? stored(store, FILTERS)?.radius);
  return {...point, radius:validMiles(miles) ? miles : 50};
}

function writeEntries(store, entries) {
  const prior = entries.map(([key]) => [key, store.getItem(key)]);
  const write = ([key, value]) => value === null ? store.removeItem(key) : store.setItem(key, value);
  try { entries.forEach(write); }
  catch (error) { prior.reverse().forEach(write); throw error; }
}

export function saveManualPoint(point, target = window, account, radius) {
  if (!isManualPoint(point)) throw new Error('Choose a valid location.');
  const store = target.localStorage;
  const filters = stored(store, FILTERS) || {};
  const miles = Number(radius ?? manualArea(store)?.radius ?? filters.radius);
  const area = {...point, radius:validMiles(miles) ? miles : 50, time:Date.now(), account};
  writeEntries(store, [
    ['pnm_last_location', null], ['pnm_last_selected_city', null],
    ['pnm_last_city', areaName(point)], ['pnm_last_state', point.state || null],
    ['pnm_location_mode', 'manual'], ['pnm_location_enabled', '1'],
    ['sp-user-gps', JSON.stringify({...point, time:area.time})],
    [FILTERS, JSON.stringify({...filters, radius:area.radius})],
    [AREA_KEY, JSON.stringify(area)],
  ]);
  target.dispatchEvent(new Event('sp_user_gps_updated'));
  target.dispatchEvent(new Event(AREA_EVENT));
  return area;
}

export function saveManualRadius(value, target = window, account) {
  const radius = Number(value);
  if (!manualOnly(target) || !validMiles(radius)) return;
  const store = target.localStorage;
  const area = manualArea(store);
  const filters = stored(store, FILTERS) || {};
  if (!area || area.radius === radius) {
    if (Number(filters.radius) !== radius) store.setItem(FILTERS, JSON.stringify({...filters,radius}));
    return;
  }
  writeEntries(store, [
    [FILTERS, JSON.stringify({...filters,radius})],
    [AREA_KEY, JSON.stringify({...area, radius, time:Date.now(), account})],
  ]);
  target.dispatchEvent(new Event(AREA_EVENT));
}

// Bookmarks are explicit device-local choices. Do not keep a history of pins.
const bookmarkKey = account => 'pnm:area-bookmarks:v1:' + (account || 'guest');
function bookmark(point) {
  const name = typeof point?.name === 'string' ? point.name.trim().replace(/\s+/g,' ') : '';
  if (!name || name.length > 32 || !isManualPoint(point) || !validMiles(point.radius)) return null;
  if (point.source === 'zip' && !/^\d{5}$/.test(point.label)) return null;
  return {name, source:point.source, lat:point.lat, lng:point.lng, radius:point.radius,
    label:point.source === 'zip' ? point.label : 'Dropped Pin',
    state:/^[A-Z]{2}$/.test(point.state) ? point.state : ''};
}

export function savedAreas(store, account) {
  const list = stored(store, bookmarkKey(account));
  return Array.isArray(list) ? list.map(bookmark).filter(Boolean).slice(0,12) : [];
}

export function editSavedArea(store, account, name, point) {
  const list = savedAreas(store, account);
  const next = point ? bookmark({...point,name}) : null;
  if (point && (!next || (point.account != null && point.account !== account)))
    throw new Error('Choose An Area And A Name First.');
  const key = (next?.name || name).toLowerCase();
  const rest = list.filter(item => item.name.toLowerCase() !== key);
  if (next && rest.length !== list.length) throw new Error('Choose Another Name.');
  if (next && rest.length >= 12) throw new Error('Remove A Saved Area First.');
  if (next) rest.unshift(next);
  store.setItem(bookmarkKey(account),JSON.stringify(rest));
  return rest;
}
