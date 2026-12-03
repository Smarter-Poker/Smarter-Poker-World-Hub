/**
 * Pure Poker Near Me Directory Hygiene & Anomaly Analyzer.
 * Detects likely duplicate listings (coordinate collisions < 0.15 mi),
 * missing hours/phone/stakes/games, broken websites, and stale scrapes (> 30d).
 */

const EARTH_RADIUS_MI = 3958.7613;
const DUPLICATE_COLLISION_MI = 0.15;
const STALE_DAYS_THRESHOLD = 30;

function haversineMiles(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(a)));
}

function isValidHttpUrl(raw) {
  if (!raw || typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return false;
  }
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return ['http:', 'https:'].includes(u.protocol) && u.hostname.includes('.');
  } catch {
    return false;
  }
}

export function analyzeDirectoryHygiene(venues = [], { nowMs = Date.now(), staleDays = STALE_DAYS_THRESHOLD } = {}) {
  const list = Array.isArray(venues) ? venues : [];
  const missingHours = [];
  const missingPhone = [];
  const missingGames = [];
  const missingStakes = [];
  const invalidWebsite = [];
  const staleRooms = [];
  const withCoords = [];

  const staleCutoffMs = nowMs - (staleDays * 86400000);

  for (const v of list) {
    if (!v || typeof v !== 'object') continue;
    const summary = {
      id: v.id,
      slug: v.slug || null,
      name: v.name || 'Unknown',
      city: v.city || '',
      state: v.state || '',
    };

    const hasHours = Boolean(
      (v.hours_weekday && String(v.hours_weekday).trim())
      || (v.hours_weekend && String(v.hours_weekend).trim())
      || (v.hours && String(v.hours).trim()),
    );
    if (!hasHours) missingHours.push(summary);

    if (!v.phone || !String(v.phone).trim()) missingPhone.push(summary);

    const hasGames = Array.isArray(v.games_offered)
      ? v.games_offered.length > 0
      : Boolean(v.games_offered && String(v.games_offered).trim());
    if (!hasGames) missingGames.push(summary);

    const hasStakes = Array.isArray(v.stakes_cash)
      ? v.stakes_cash.length > 0
      : Boolean(v.stakes_cash && String(v.stakes_cash).trim());
    if (!hasStakes) missingStakes.push(summary);

    if (v.website && !isValidHttpUrl(v.website)) {
      invalidWebsite.push({ ...summary, website: String(v.website).slice(0, 120) });
    }

    const lastScraped = v.schedule_last_scraped_at || v.last_scraped || v.scrape_timestamp || null;
    if (lastScraped) {
      const ts = Date.parse(lastScraped);
      if (Number.isFinite(ts) && ts < staleCutoffMs) {
        staleRooms.push({
          ...summary,
          last_scraped: lastScraped,
          days_stale: Math.floor((nowMs - ts) / 86400000),
        });
      }
    }

    const lat = Number(v.latitude);
    const lng = Number(v.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
      withCoords.push({ ...summary, lat, lng });
    }
  }

  // Detect near-identical coordinate collisions (< 0.15 mi apart, potential duplicates)
  const coordinateCollisions = [];
  for (let i = 0; i < withCoords.length; i += 1) {
    const a = withCoords[i];
    for (let j = i + 1; j < withCoords.length; j += 1) {
      const b = withCoords[j];
      if (Math.abs(a.lat - b.lat) > 0.005 || Math.abs(a.lng - b.lng) > 0.005) continue;
      const dist = haversineMiles(a.lat, a.lng, b.lat, b.lng);
      if (dist <= DUPLICATE_COLLISION_MI) {
        coordinateCollisions.push({
          distance_mi: Math.round(dist * 1000) / 1000,
          a: { id: a.id, name: a.name, city: a.city, state: a.state },
          b: { id: b.id, name: b.name, city: b.city, state: b.state },
        });
      }
    }
  }

  staleRooms.sort((a, b) => b.days_stale - a.days_stale);
  coordinateCollisions.sort((a, b) => a.distance_mi - b.distance_mi);

  return {
    total_rooms: list.length,
    counts: {
      coordinate_collisions: coordinateCollisions.length,
      missing_hours: missingHours.length,
      missing_phone: missingPhone.length,
      missing_games: missingGames.length,
      missing_stakes: missingStakes.length,
      invalid_website: invalidWebsite.length,
      stale_rooms: staleRooms.length,
    },
    coordinate_collisions: coordinateCollisions.slice(0, 40),
    stale_rooms: staleRooms.slice(0, 40),
    invalid_website: invalidWebsite.slice(0, 40),
    missing_hours_sample: missingHours.slice(0, 30),
    missing_phone_sample: missingPhone.slice(0, 30),
  };
}
