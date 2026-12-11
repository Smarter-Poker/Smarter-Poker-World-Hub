/**
 * Multi-Stop Poker Road-Trip Corridor Planner Math.
 * Projects poker rooms onto the route segment between an origin and destination
 * and returns rooms within `maxDetourMi` sorted in driving order from origin -> destination.
 */

const DEG_TO_RAD = Math.PI / 180;
const EARTH_RADIUS_MI = 3958.7613;

export function haversineDistanceMi(lat1, lng1, lat2, lng2) {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLng = (lng2 - lng1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * DEG_TO_RAD) * Math.cos(lat2 * DEG_TO_RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_MI * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Find poker rooms within `maxDetourMi` of the route segment from `origin` to `destination`.
 */
export function findRoomsAlongCorridor(venues = [], origin, destination, maxDetourMi = 40, limit = 12) {
  if (!origin || !destination || !Array.isArray(venues) || venues.length === 0) return [];
  const oLat = Number(origin.lat);
  const oLng = Number(origin.lng);
  const dLat = Number(destination.lat);
  const dLng = Number(destination.lng);
  if (![oLat, oLng, dLat, dLng].every(Number.isFinite)) return [];

  const midLat = ((oLat + dLat) / 2) * DEG_TO_RAD;
  const cosLat = Math.max(0.1, Math.cos(midLat));
  const ax = oLng * cosLat * 69.172;
  const ay = oLat * 69.0;
  const bx = dLng * cosLat * 69.172;
  const by = dLat * 69.0;
  const dx = bx - ax;
  const dy = by - ay;
  const segLenSq = dx * dx + dy * dy;

  const cap = Math.max(5, Math.min(200, Number(maxDetourMi) || 40));
  const matches = [];

  for (const v of venues) {
    if (!v || typeof v !== 'object') continue;
    const vLat = Number(v.latitude ?? v.lat);
    const vLng = Number(v.longitude ?? v.lng);
    if (!Number.isFinite(vLat) || !Number.isFinite(vLng)) continue;

    const px = vLng * cosLat * 69.172;
    const py = vLat * 69.0;
    let t = 0;
    if (segLenSq > 1e-6) {
      t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / segLenSq));
    }
    const projLng = (ax + t * dx) / (cosLat * 69.172);
    const projLat = (ay + t * dy) / 69.0;
    const detourMi = haversineDistanceMi(vLat, vLng, projLat, projLng);
    if (detourMi <= cap) {
      matches.push({
        ...v,
        _corridorProgress: Number(t.toFixed(4)),
        _detourMi: Number(detourMi.toFixed(1)),
      });
    }
  }

  matches.sort((a, b) => a._corridorProgress - b._corridorProgress || a._detourMi - b._detourMi);
  return matches.slice(0, Math.max(1, Math.min(50, Number(limit) || 12)));
}
