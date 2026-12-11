/**
 * Location sharing in the messenger: the static map preview URL.
 *
 * The Google Maps browser key comes from NEXT_PUBLIC_GOOGLE_MAPS_KEY, the same
 * variable GoogleMapPicker uses. It is never a literal in source: a key in a
 * public repository can be lifted and billed against the account. When the
 * variable is not set the share still goes out (coordinates as text), just
 * without a map image. It fails closed to "no image", never to a shipped key.
 */

const STATIC_MAP_BASE = 'https://maps.googleapis.com/maps/api/staticmap';

// Next inlines NEXT_PUBLIC_* into the client bundle only when the expression is
// written out literally as process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY, so it is.
export function readGoogleMapsBrowserKey() {
  const raw = typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY : '';
  return typeof raw === 'string' ? raw.trim() : '';
}

export function buildLocationStaticMapUrl(latitude, longitude, key = readGoogleMapsBrowserKey()) {
  if (!key) return null;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const center = `${latitude},${longitude}`;
  const params = new URLSearchParams({
    center,
    zoom: '15',
    size: '300x200',
    markers: `color:red|${center}`,
    key,
  });
  return `${STATIC_MAP_BASE}?${params.toString()}`;
}

export function buildLocationShareMessage(latitude, longitude, key = readGoogleMapsBrowserKey()) {
  const text = `Location: ${latitude.toFixed(4)}, ${longitude.toFixed(4)}`;
  const location = { lat: latitude, lng: longitude };
  const image = buildLocationStaticMapUrl(latitude, longitude, key);
  return { text, meta: image ? { image, location } : { location } };
}
