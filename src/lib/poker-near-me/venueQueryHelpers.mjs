/**
 * Pure state-name, city-geocoding, geo-distance, charity-schedule, and
 * pagination-cap helpers extracted from pages/api/poker/venues.js for
 * maintainability and direct unit testability.
 */

export const STATE_ABBREV_TO_NAME = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado',
  CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho',
  IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi',
  MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey',
  NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma',
  OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington',
  WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', DC: 'District of Columbia',
};

export const STATE_NAME_TO_ABBREV = Object.fromEntries(
  Object.entries(STATE_ABBREV_TO_NAME || {}).map(([k, v]) => [v.toLowerCase(), k]),
);

/** Resolve a search term to a state abbreviation (if it matches a state name). */
export function resolveStateAbbrev(term) {
  if (!term) return null;
  const trimmed = String(term).trim();
  const upper = trimmed.toUpperCase();
  if (STATE_ABBREV_TO_NAME[upper]) return upper;
  return STATE_NAME_TO_ABBREV[trimmed.toLowerCase()] || null;
}

/** Built-in city geocoding lookup keyed as "city, state" (lowercase). */
export const BUILTIN_CITY_COORDS = {
  'las vegas, nv': { lat: 36.1699, lng: -115.1398 },
  'los angeles, ca': { lat: 34.0522, lng: -118.2437 },
  'phoenix, az': { lat: 33.4484, lng: -112.0740 },
  'houston, tx': { lat: 29.7604, lng: -95.3698 },
  'miami, fl': { lat: 25.7617, lng: -80.1918 },
  'new york, ny': { lat: 40.7128, lng: -74.0060 },
  'chicago, il': { lat: 41.8781, lng: -87.6298 },
  'denver, co': { lat: 39.7392, lng: -104.9903 },
  'atlanta, ga': { lat: 33.7490, lng: -84.3880 },
  'seattle, wa': { lat: 47.6062, lng: -122.3321 },
  'san francisco, ca': { lat: 37.7749, lng: -122.4194 },
  'dallas, tx': { lat: 32.7767, lng: -96.7970 },
  'orlando, fl': { lat: 28.5383, lng: -81.3792 },
  'san diego, ca': { lat: 32.7157, lng: -117.1611 },
  'tampa, fl': { lat: 27.9506, lng: -82.4572 },
  'portland, or': { lat: 45.5051, lng: -122.6750 },
  'nashville, tn': { lat: 36.1627, lng: -86.7816 },
  'austin, tx': { lat: 30.2672, lng: -97.7431 },
  'new orleans, la': { lat: 29.9511, lng: -90.0715 },
  'philadelphia, pa': { lat: 39.9526, lng: -75.1652 },
  'detroit, mi': { lat: 42.3314, lng: -83.0458 },
  'minneapolis, mn': { lat: 44.9778, lng: -93.2650 },
  'boston, ma': { lat: 42.3601, lng: -71.0589 },
  'sacramento, ca': { lat: 38.5816, lng: -121.4944 },
  'reno, nv': { lat: 39.5296, lng: -119.8138 },
  'atlantic city, nj': { lat: 39.3643, lng: -74.4229 },
  'biloxi, ms': { lat: 30.3960, lng: -88.8853 },
  'tunica, ms': { lat: 34.6851, lng: -90.3837 },
  'oklahoma city, ok': { lat: 35.4676, lng: -97.5164 },
  'kansas city, mo': { lat: 39.0997, lng: -94.5786 },
  'cleveland, oh': { lat: 41.4993, lng: -81.6944 },
  'cincinnati, oh': { lat: 39.1031, lng: -84.5120 },
  'pittsburgh, pa': { lat: 40.4406, lng: -79.9959 },
  'shreveport, la': { lat: 32.5252, lng: -93.7502 },
  'henderson, nv': { lat: 36.0395, lng: -114.9817 },
  'san antonio, tx': { lat: 29.4241, lng: -98.4936 },
  'fort worth, tx': { lat: 32.7555, lng: -97.3308 },
  'el paso, tx': { lat: 31.7619, lng: -106.4850 },
  'jacksonville, fl': { lat: 30.3322, lng: -81.6557 },
  'hollywood, fl': { lat: 26.0112, lng: -80.1495 },
};

const GEOCODE_TTL = 24 * 60 * 60 * 1000;
const GEOCODE_TIMEOUT_MS = 1500;
const GEOCODE_MAX_ENTRIES = 500;
const _geocodeCache = new Map();

export async function geocodeCity(cityName, stateCode) {
  const key = `${String(cityName || '').toLowerCase()}, ${String(stateCode || '').toLowerCase()}`;
  const cached = _geocodeCache.get(key);
  if (cached && (Date.now() - cached.at) < GEOCODE_TTL) return cached.coords;

  let coords = null;
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), GEOCODE_TIMEOUT_MS) : null;
  try {
    const url = `https://nominatim.openstreetmap.org/search?city=${encodeURIComponent(cityName)}`
      + `&state=${encodeURIComponent(stateCode)}&country=us&format=json&limit=1`;
    const gResp = await fetch(url, {
      headers: { 'User-Agent': 'SmarterPoker/1.0', 'Accept-Language': 'en-US,en' },
      signal: controller ? controller.signal : undefined,
    });
    if (gResp.ok) {
      const data = await gResp.json();
      if (Array.isArray(data) && data.length > 0 && data[0].lat && data[0].lon) {
        coords = { lat: data[0].lat, lng: data[0].lon };
      }
    }
  } catch (e) {
    console.warn('[venues] Dynamic geocode failed:', e?.message || e);
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (_geocodeCache.size >= GEOCODE_MAX_ENTRIES) {
    const oldest = _geocodeCache.keys().next().value;
    if (oldest !== undefined) _geocodeCache.delete(oldest);
  }
  _geocodeCache.set(key, { coords, at: Date.now() });
  return coords;
}

/** Haversine formula for distance calculation (km). */
export function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180)
    * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

const DAYS_ORDER = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

/** Current day-of-week index in US Eastern, so Vercel's UTC clock doesn't drift the schedule. */
export function easternTodayIndex(now = new Date()) {
  const localCurrentTime = now.toLocaleString('en-US', { timeZone: 'America/New_York' });
  return new Date(localCurrentTime).getDay();
}

/** Resolve a charity social page's `metadata.run_schedule` into today's + next upcoming event. */
export function computeCharitySchedule(schedule, now = new Date()) {
  const sched = schedule || {};
  const todayIdx = easternTodayIndex(now);
  const todayKey = DAYS_ORDER[todayIdx];

  const schedBuyIns = Object.values(sched)
    .map((d) => d?.buy_in)
    .filter((b) => b != null && b > 0 && b < 10000);
  const fallbackBuyIn = schedBuyIns.length > 0 ? schedBuyIns[0] : null;

  const today = sched[todayKey];
  if (today && today.open && today.location) {
    return {
      isOpenToday: true,
      todayLocation: today.location.trim(),
      todayStartTime: today.start_time || null,
      todayBuyIn: (today.buy_in > 0 ? today.buy_in : fallbackBuyIn) || null,
      nextEvent: null,
    };
  }

  for (let i = 1; i <= 7; i += 1) {
    const nextDayStr = DAYS_ORDER[(todayIdx + i) % 7];
    const nextDayData = sched[nextDayStr];
    if (nextDayData && nextDayData.open && nextDayData.location) {
      return {
        isOpenToday: false,
        todayLocation: null,
        todayStartTime: null,
        todayBuyIn: null,
        nextEvent: {
          day: nextDayStr.charAt(0).toUpperCase() + nextDayStr.slice(1),
          days_away: i,
          location: nextDayData.location.trim(),
          start_time: nextDayData.start_time || null,
          buy_in: (nextDayData.buy_in > 0 ? nextDayData.buy_in : fallbackBuyIn) || null,
        },
      };
    }
  }

  return { isOpenToday: false, todayLocation: null, todayStartTime: null, todayBuyIn: null, nextEvent: null };
}

/** Cap venues list while keeping core rows intact and bounding `_merged_social` additions to ~30%. */
export function capVenues(list, max) {
  if (!Array.isArray(list) || !(max > 0) || list.length <= max) return list;

  const merged = [];
  const core = [];
  for (const v of list) {
    if (v && v._merged_social === true) merged.push(v);
    else core.push(v);
  }
  if (merged.length === 0) return list.slice(0, max);

  const mergedQuota = Math.max(1, Math.ceil(max * 0.3));
  if (core.length <= max && merged.length <= mergedQuota) return list;

  const kept = new Set(core.slice(0, max));
  merged.slice(0, mergedQuota).forEach((v) => kept.add(v));
  return list.filter((v) => kept.has(v));
}
