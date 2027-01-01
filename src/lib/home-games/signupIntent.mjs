export const HOME_GAME_HOST = '/hub/commander/home-games?host=1';
export const HOME_GAME_CREATE = '/hub/commander/home-games/create';
// Home games are free (owner decision, 2026-12-31): no plan, no card, no trial.
export const HOME_GAME_PRICE = 'Free Player Account. Listing And Hosting A Home Game Are Free. No Card Needed.';
export const HOME_GAME_BENEFITS = [
    'Schedule Games And Manage RSVPs',
    'Show Only A General Area On The Map',
    'Players Contact The Host Directly For The Address',
];

// Only an explicit local game return can take precedence over an earlier
// invitation. Never unwrap a welcome or verification step for navigation.
export function homeGameDestination(path) {
    if (typeof path !== 'string') return null;
    const target = /^\/hub\/(?:verify-phone|welcome)\?/.test(path)
        ? new URLSearchParams(path.slice(path.indexOf('?') + 1)).get('next')
        : path;
    if (target === HOME_GAME_HOST || target === '/hub/commander/home-games?join=1') return target;
    // The listing form keeps what a Host link filled in (city, game, stakes).
    if (/^\/hub\/commander\/home-games\/create\?[\w=&%.+$-]{1,300}$/.test(target)) return target;
    return /^\/hub\/(?:commander\/)?home-games(?:\/[a-zA-Z0-9_-]+)?\/?$/.test(target) ? target : null;
}

export const HOME_GAME_OFFER = 'Free. No Card Needed.';
