/**
 * A LOCATION IS DRAWN ONLY WHEN IT HAS COORDINATES (2026-12-18).
 *
 * "Arkansas" is a location to the events calendar ({ lat: null, lng: null,
 * state: 'AR' }) and not a point to a map. The maps tested the object, not the
 * numbers: Leaflet turns [null, null] into null and then reads `.lat` from it,
 * which took the whole page down on /hub/events-calendar?state=AR. The one
 * numeric check in VenueMap let it through as well, because Number(null) is 0.
 *
 * Returns the same object (so effects keyed on it do not re-run), or null.
 */
function isCoordinate(value, limit) {
    if (value === null || value === undefined || value === '' || typeof value === 'boolean') return false;
    const n = Number(value);
    return Number.isFinite(n) && Math.abs(n) <= limit;
}

export function mapPoint(location) {
    return location && isCoordinate(location.lat, 90) && isCoordinate(location.lng, 180) ? location : null;
}
