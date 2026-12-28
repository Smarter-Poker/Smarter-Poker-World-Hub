/**
 * P5-23 — Geofenced Waitlist Arrival Check-In ("I'm Here")
 *
 * Exact spherical Haversine distance calculation and GPS arrival evaluation
 * rejecting spoofed, null-island, low-accuracy (> 250m), or out-of-range
 * coordinates before marking a waitlist entry as on-property verified.
 */

export const EARTH_RADIUS_METERS = 6371000;
export const DEFAULT_GEOFENCE_RADIUS_METERS = 300;
export const MAX_ALLOWED_GPS_ACCURACY_METERS = 250;

function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

export function isValidLatitude(lat) {
  const n = Number(lat);
  return Number.isFinite(n) && n >= -90 && n <= 90;
}

export function isValidLongitude(lng) {
  const n = Number(lng);
  return Number.isFinite(n) && n >= -180 && n <= 180;
}

/**
 * Exact Haversine great-circle distance in meters between two WGS84 points.
 * Returns NaN if any coordinate is invalid.
 */
export function haversineMeters(lat1, lng1, lat2, lng2) {
  if (
    !isValidLatitude(lat1) ||
    !isValidLongitude(lng1) ||
    !isValidLatitude(lat2) ||
    !isValidLongitude(lng2)
  ) {
    return Number.NaN;
  }

  const phi1 = toRadians(Number(lat1));
  const phi2 = toRadians(Number(lat2));
  const dPhi = toRadians(Number(lat2) - Number(lat1));
  const dLambda = toRadians(Number(lng2) - Number(lng1));

  const sinHalfPhi = Math.sin(dPhi / 2);
  const sinHalfLambda = Math.sin(dLambda / 2);

  const a =
    sinHalfPhi * sinHalfPhi +
    Math.cos(phi1) * Math.cos(phi2) * sinHalfLambda * sinHalfLambda;
  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));

  return EARTH_RADIUS_METERS * c;
}

/**
 * Evaluate whether a player's GPS reading qualifies for geofenced waitlist arrival.
 */
export function evaluateGeofenceArrival({
  userLat,
  userLng,
  venueLat,
  venueLng,
  radiusMeters = DEFAULT_GEOFENCE_RADIUS_METERS,
  accuracyMeters,
}) {
  const uLat = Number(userLat);
  const uLng = Number(userLng);
  const vLat = Number(venueLat);
  const vLng = Number(venueLng);
  const radius = Number.isFinite(Number(radiusMeters)) && Number(radiusMeters) > 0
    ? Number(radiusMeters)
    : DEFAULT_GEOFENCE_RADIUS_METERS;

  if (!isValidLatitude(uLat) || !isValidLongitude(uLng)) {
    return {
      allowed: false,
      code: 'INVALID_USER_COORDINATES',
      reason: 'Valid GPS coordinates are required to verify arrival',
      distanceMeters: null,
      radiusMeters: radius,
      accuracyMeters: accuracyMeters != null ? Number(accuracyMeters) : null,
    };
  }

  // Reject Null Island (0, 0) spoof/default coordinate
  if (uLat === 0 && uLng === 0) {
    return {
      allowed: false,
      code: 'SPOOFED_COORDINATES',
      reason: 'Invalid GPS fix (0, 0) rejected - enable precise location and retry',
      distanceMeters: null,
      radiusMeters: radius,
      accuracyMeters: accuracyMeters != null ? Number(accuracyMeters) : null,
    };
  }

  if (!isValidLatitude(vLat) || !isValidLongitude(vLng) || (vLat === 0 && vLng === 0)) {
    return {
      allowed: false,
      code: 'VENUE_COORDINATES_UNAVAILABLE',
      reason: 'Venue GPS coordinates are not configured - check in at the floor desk',
      distanceMeters: null,
      radiusMeters: radius,
      accuracyMeters: accuracyMeters != null ? Number(accuracyMeters) : null,
    };
  }

  let parsedAccuracy = null;
  if (accuracyMeters !== undefined && accuracyMeters !== null && accuracyMeters !== '') {
    parsedAccuracy = Number(accuracyMeters);
    if (!Number.isFinite(parsedAccuracy) || parsedAccuracy < 0) {
      return {
        allowed: false,
        code: 'LOW_GPS_ACCURACY',
        reason: 'Invalid GPS accuracy reading - move near an entrance and retry',
        distanceMeters: null,
        radiusMeters: radius,
        accuracyMeters: null,
      };
    }
    if (parsedAccuracy > MAX_ALLOWED_GPS_ACCURACY_METERS) {
      return {
        allowed: false,
        code: 'LOW_GPS_ACCURACY',
        reason: `GPS accuracy (${Math.round(parsedAccuracy)}m) exceeds maximum allowed (${MAX_ALLOWED_GPS_ACCURACY_METERS}m) - enable precise location and retry`,
        distanceMeters: null,
        radiusMeters: radius,
        accuracyMeters: Math.round(parsedAccuracy),
      };
    }
  }

  const distanceMeters = haversineMeters(uLat, uLng, vLat, vLng);
  if (!Number.isFinite(distanceMeters)) {
    return {
      allowed: false,
      code: 'DISTANCE_CALCULATION_FAILED',
      reason: 'Unable to calculate venue distance',
      distanceMeters: null,
      radiusMeters: radius,
      accuracyMeters: parsedAccuracy != null ? Math.round(parsedAccuracy) : null,
    };
  }

  const roundedDistance = Math.round(distanceMeters * 10) / 10;

  if (distanceMeters > radius) {
    return {
      allowed: false,
      code: 'OUT_OF_GEOFENCE',
      reason: `You are ${Math.round(distanceMeters)}m from the venue (must be within ${Math.round(radius)}m)`,
      distanceMeters: roundedDistance,
      radiusMeters: radius,
      accuracyMeters: parsedAccuracy != null ? Math.round(parsedAccuracy) : null,
    };
  }

  return {
    allowed: true,
    code: 'VERIFIED',
    reason: 'On-property venue arrival verified',
    distanceMeters: roundedDistance,
    radiusMeters: radius,
    accuracyMeters: parsedAccuracy != null ? Math.round(parsedAccuracy) : null,
  };
}
