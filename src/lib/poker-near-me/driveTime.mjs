/**
 * Deterministic drive-time estimation from straight-line (haversine) miles.
 *
 * Uses a conservative 1.25x road-routing factor and tiered average speeds:
 *   - <= 5 road miles:  25 mph (urban / downtown signals)
 *   - 5..20 road miles: 38 mph (suburban arterials)
 *   - > 20 road miles:  55 mph (interstate / highway cruise)
 *
 * Returns null for missing, negative, or non-finite inputs so callers can
 * omit the label cleanly rather than displaying fabricated numbers.
 */
export function estimateDriveMinutes(straightLineMiles) {
  if (straightLineMiles == null || straightLineMiles === '' || typeof straightLineMiles === 'boolean') return null;
  const miles = Number(straightLineMiles);
  if (!Number.isFinite(miles) || miles < 0) return null;
  if (miles < 0.25) return 2;

  const roadMiles = miles * 1.25;
  let hours = 0;
  if (roadMiles <= 5) {
    hours = roadMiles / 25;
  } else if (roadMiles <= 20) {
    hours = 5 / 25 + (roadMiles - 5) / 38;
  } else {
    hours = 5 / 25 + 15 / 38 + (roadMiles - 20) / 55;
  }

  return Math.max(2, Math.round(hours * 60));
}

/**
 * Human-readable drive-time label (e.g. "~12 min", "~1h 15m") or empty string.
 */
export function formatDriveTime(straightLineMiles) {
  const minutes = estimateDriveMinutes(straightLineMiles);
  if (minutes == null) return '';
  if (minutes < 60) return `~${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem > 0 ? `~${hrs}h ${rem}m` : `~${hrs}h`;
}
