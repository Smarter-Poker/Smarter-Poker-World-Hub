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
function parseCoordinate(value, limit) {
    if (typeof value === 'number') {
        return Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) return null;
        const parsed = Number(trimmed);
        return Number.isFinite(parsed) && Math.abs(parsed) <= limit ? parsed : null;
    }
    return null;
}

export function mapPoint(location) {
    if (!location || typeof location !== 'object') return null;
    const lat = parseCoordinate(location.lat, 90);
    const lng = parseCoordinate(location.lng, 180);
    if (lat === null || lng === null) return null;
    // Reject (0, 0) Null Island (default un-geocoded / Number(null) placeholder),
    // while keeping non-zero equatorial/prime-meridian points valid.
    if (lat === 0 && lng === 0) return null;
    return location;
}

export function toLeafletLatLng(latInput, lngInput) {
    const lat = parseCoordinate(latInput, 90);
    const lng = parseCoordinate(lngInput, 180);
    if (lat === null || lng === null) return null;
    if (lat === 0 && lng === 0) return null;
    return [lat, lng];
}

/**
 * Aggregates raw `/api/poker/events-calendar` events into deduplicated map
 * venue rows with strictly finite numeric coordinates. Filters out state-only /
 * un-geocoded events (`latitude: null`, `"null"`, `"NaN"`, `0,0`, whitespace,
 * arrays, or partial single-axis rows) before any row reaches `<VenueMap />`.
 */
export function aggregateEventsCalendarVenues(events = [], dayOfWeek = '') {
    const list = Array.isArray(events) ? events : [];
    const venueMap = {};
    const normalizedFilter = typeof dayOfWeek === 'string' ? dayOfWeek.trim().toLowerCase() : '';
    const sourceEvents = !normalizedFilter
        ? list
        : list.filter((e) => {
              if (!e?.event_date) return false;
              const d = new Date(`${e.event_date}T12:00:00Z`);
              if (Number.isNaN(d.getTime())) return false;
              const dayName = d.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }).toLowerCase();
              if (normalizedFilter === 'weekend') {
                  return dayName === 'friday' || dayName === 'saturday' || dayName === 'sunday';
              }
              return dayName === normalizedFilter;
          });

    for (const e of sourceEvents) {
        if (!e || typeof e !== 'object') continue;
        const coords = toLeafletLatLng(e.latitude ?? e.lat, e.longitude ?? e.lng);
        if (!coords) continue;
        const [lat, lng] = coords;
        const vKey = e.venue_name || e.event_name;
        if (!vKey) continue;

        if (!venueMap[vKey]) {
            const stableId =
                e.venue_id ||
                e.series_id ||
                e.tour_event_id ||
                `loc-${lat.toFixed(4)}-${lng.toFixed(4)}`;
            const detailUrl =
                e.venue_id && e.source === 'daily'
                    ? `/hub/venues/${e.venue_slug || e.venue_id}`
                    : e.series_id
                      ? `/hub/series/${e.series_id}`
                      : e.tour_code && e.source === 'tour'
                        ? `/hub/tours/${encodeURIComponent(e.tour_code)}`
                        : null;
            venueMap[vKey] = {
                id: stableId,
                name: vKey,
                venue_type: e.source === 'series' || e.source === 'tour' ? 'poker_tour' : 'card_room',
                tour_code: e.tour_code,
                logo_url: e.logo_url,
                host_venue_logo_url: e.logo_url || null,
                latitude: lat,
                longitude: lng,
                city: e.city,
                state: e.state,
                trust_score: 5,
                detailUrl,
            };
        }
    }
    return Object.values(venueMap);
}
