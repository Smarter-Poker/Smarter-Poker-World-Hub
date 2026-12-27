import { milesFrom } from './localDiscovery.mjs';

export function withinAlertRadius(center, row, rooms, radius) {
    const limit = Number(radius);
    const point = rooms.get(String(row.venue_id ?? '')) ?? {
        lat: row.latitude ?? row.venue_lat ?? row.lat,
        lng: row.longitude ?? row.venue_lng ?? row.lng,
    };
    return Number.isFinite(limit) && limit > 0 && milesFrom(center, point) <= limit;
}

// Foreground matching only. Showing a local alert never subscribes a device.
export async function showTournamentMatch(matches, getRegistration, claimDisplay) {
    const registration = await getRegistration();
    // The user may have changed location, filters or tabs during activation.
    if (!claimDisplay()) return;
    const first = matches[0];
    await registration.showNotification('Tournament Alert', {
        body: `${matches.length} tournament${matches.length > 1 ? 's match' : ' matches'} your preferences! ${first.name || first.venue_name || ''}`,
        icon: '/favicon.ico',
        tag: 'tournament-alert',
        data: { url: '/hub/poker-near-me/alerts' },
    });
}
