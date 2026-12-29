import { COMMANDER_PLANS, FIRST_MONTH_CENTS } from '../commanderPlans.mjs';

export const HOME_GAME_HOST = '/hub/commander/home-games?host=1';
export const HOME_GAME_PRICE = `Free Player Account. Club Commander Hosting Costs $${FIRST_MONTH_CENTS / 100} For The First Month, Then $${COMMANDER_PLANS.home_game.cents / 100} Monthly.`;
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
    return /^\/hub\/(?:commander\/)?home-games(?:\/[a-zA-Z0-9_-]+)?\/?$/.test(target) ? target : null;
}
