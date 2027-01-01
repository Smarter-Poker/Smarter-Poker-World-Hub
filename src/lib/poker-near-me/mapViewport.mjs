import { toLeafletLatLng } from './mapPoint.mjs';
import { localRows, milesFrom } from './localDiscovery.mjs';

// The drawn pins, panning counter and integrity summary must use the same
// radius, even when a directory response contains nearby and distant rooms.
export function scopedMapRows(rows, center, radius) {
  const visible = localRows(Array.isArray(rows) ? rows : [], center, radius ?? 'any')
    .filter(row => row && !row.hideOnMap);
  // Search and map chips run after the tour lookup. Only suppress a venue
  // when its exact host pin is actually in the final set being drawn.
  const hosts = new Set(visible
    .filter(v => v.venue_type === 'tour_stop' && v.host_venue_id != null)
    .map(v => String(v.host_venue_id)));
  return hosts.size ? visible.filter(v => v.id == null || !hosts.has(String(v.id))) : visible;
}

const KEY = 'pnm:map-views:v1';
const MAX_VIEWS = 4;

function recentViews() {
  try {
    const views = JSON.parse(window.sessionStorage.getItem(KEY));
    return Array.isArray(views) ? views.slice(0, MAX_VIEWS) : [];
  } catch {
    return [];
  }
}

// Camera positions belong to this tab, never to a public/shareable link,
// device-wide filters, search origins, notifications, or an API request.
// `restore` is false on a phone, where the small map always shows the whole area.
export function bindMapViewport(map, origin, radius, onMoved, { restore = true } = {}) {
  const point = toLeafletLatLng(origin?.lat, origin?.lng);
  const miles = Number(radius);
  if (!map || !point || !Number.isFinite(miles) || miles <= 0) return;
  const scope = [...point, miles].join('/');
  const valid = view => view?.scope === scope && Number.isInteger(view.zoom)
    && view.zoom >= map.getMinZoom() && view.zoom <= map.getMaxZoom()
    && milesFrom(origin, view) <= miles;
  const saved = restore ? recentViews().find(valid) : null;
  if (saved) {
    map.setView([Number(saved.lat), Number(saved.lng)], saved.zoom, {animate:false});
    onMoved(true);
  }
  // Do not store auto-pans (popup opened, layout changed, fullscreen).
  let moving = false;
  const start = () => { moving = true; };
  const finish = () => {
    if (!moving) return;
    moving = false;
    const {lat, lng} = map.getCenter();
    const view = {scope, lat, lng, zoom:map.getZoom()};
    const others = recentViews().filter(v => v?.scope !== scope);
    const next = valid(view) ? [view, ...others].slice(0, MAX_VIEWS) : others;
    try { window.sessionStorage.setItem(KEY, JSON.stringify(next)); }
    catch { /* Private browsing or quota limits must never disable the map. */ }
    onMoved(true);
  };
  const reset = () => {
    moving = false;
    const others = recentViews().filter(v => v?.scope !== scope);
    try { window.sessionStorage.setItem(KEY, JSON.stringify(others)); }
    catch { /* Storage is optional. */ }
    onMoved(false);
  };
  map.on('pnm:reset-view', reset);
  map.on('dragstart zoomstart', start);
  map.on('moveend', finish);
  return () => {
    map.off('dragstart zoomstart', start);
    map.off('moveend', finish);
    map.off('pnm:reset-view', reset);
  };
}
