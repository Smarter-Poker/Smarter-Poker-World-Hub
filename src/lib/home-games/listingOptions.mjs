// ONE canonical list of Home Game listing keys. HomeListing.jsx (the host
// editor), NightDirectory.jsx (the player filters) and the public discover
// API all read it, and __tests__/home-game-listing-options.test.mjs proves the
// hg_listing whitelist in the latest listing migration holds exactly these
// keys. Before 2026-12-17 four copies existed (the editor, the directory, a
// hard-coded array in discover.js and the SQL whitelist) and every new option
// had to be added to all four by hand.

export const LISTING_AMENITIES = Object.freeze({
  parking: 'Parking', food: 'Food', drinks: 'Drinks', accessible: 'Wheelchair Accessible',
  smoke_free: 'Smoke Free', dealer: 'Dedicated Dealer', byob: 'BYOB Permitted', pets: 'Pet Friendly',
  shuffler: 'Automatic Shuffler', tvs: 'TVs', pets_present: 'Pets Present', multiple_tvs: 'Multiple TVs',
});

export const LISTING_STYLES = Object.freeze({
  beginners: 'Beginner Friendly', social: 'Social', casual: 'Casual', competitive: 'Competitive',
  experienced: 'Experienced Players', dealer_choice: 'Dealer\u2019s Choice', mixed: 'Mixed Games',
});

// Invitation labels: stored with the amenities, never filters.
export const LISTING_LABELS = Object.freeze({ invite: 'Invitation Preferred', invite_only: 'Invitation Only' });

// Every stored key, in the order discover has always returned them (the order
// of the hg_listing whitelist). The test proves this is exactly the union of
// the three groups above.
export const LISTING_KEYS = Object.freeze(['parking', 'food', 'drinks', 'accessible', 'smoke_free', 'dealer', 'beginners',
  'byob', 'pets', 'shuffler', 'tvs', 'social', 'competitive', 'experienced', 'dealer_choice', 'mixed', 'invite',
  'pets_present', 'multiple_tvs', 'invite_only', 'casual']);

const MAX_KEYS = 32;

function keysOf(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw == null || raw === '') return [];
  if (typeof raw !== 'string' || raw.length > 600) return null;
  return [...new Set(raw.split(',').map((k) => k.trim()).filter(Boolean))];
}

/**
 * Parse ?amenities=a,b (ALL must match) and ?styles=x,y (ANY must match).
 * Returns { ok:false, error } for an unknown key so a typo is never a silent
 * "no filter".
 */
export function parseListingFilters(query = {}) {
  const amenities = keysOf(query.amenities);
  const styles = keysOf(query.styles);
  if (amenities === null || styles === null) return { ok: false, error: 'Invalid listing filter.' };
  if (amenities.length > MAX_KEYS || styles.length > MAX_KEYS) return { ok: false, error: 'Too many listing filters.' };
  const badAmenity = amenities.find((k) => !Object.hasOwn(LISTING_AMENITIES, k));
  const badStyle = styles.find((k) => !Object.hasOwn(LISTING_STYLES, k));
  if (badAmenity || badStyle) return { ok: false, error: 'Unknown listing filter: ' + (badAmenity || badStyle) + '.' };
  return { ok: true, amenities, styles };
}

export function matchesListingFilters(listed, { amenities = [], styles = [] } = {}) {
  const has = new Set(Array.isArray(listed) ? listed : []);
  return amenities.every((k) => has.has(k)) && (!styles.length || styles.some((k) => has.has(k)));
}

/** The query string NightDirectory sends for its saved choices. */
export function listingFilterParams({ amenity, style } = {}) {
  const pick = (v, known) => String(v || '').split(',').map((k) => k.trim()).filter((k) => Object.hasOwn(known, k));
  const params = {};
  const a = pick(amenity, LISTING_AMENITIES);
  const s = pick(style, LISTING_STYLES);
  if (a.length) params.amenities = a.join(',');
  if (s.length) params.styles = s.join(',');
  return params;
}
