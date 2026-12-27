/**
 * First-visit city welcome. Skippable, never a gate in front of the opening,
 * tutorial, Welcome Aboard cards, phone offer or Step 2.
 */

export const CITY_WELCOME_SKIP_KEY = 'sp:city-welcome:v1';
export const CITY_WELCOME_PATH = '/hub/near-you';

export function cityWelcomeSkipKey(userId) {
    return userId ? `${CITY_WELCOME_SKIP_KEY}:${userId}` : CITY_WELCOME_SKIP_KEY;
}

export function cityWelcomeDue({
    user,
    city,
    skipped = false,
    firstScreenPending = false,
} = {}) {
    if (!user?.id) return false;
    if (firstScreenPending) return false;
    if (skipped) return false;
    if (typeof city === 'string' && city.trim()) return false;
    const created = Date.parse(user.created_at || '');
    if (!Number.isFinite(created)) return false;
    return Date.now() - created < 14 * 24 * 60 * 60 * 1000;
}

export function cleanCityName(value) {
    if (typeof value !== 'string') return null;
    const city = value.trim().replace(/\s+/g, ' ').slice(0, 80);
    return /^[\p{L}0-9 .'-]{2,80}$/u.test(city) ? city : null;
}

export function cleanRegion(value) {
    if (typeof value !== 'string') return null;
    const region = value.trim().slice(0, 40);
    return /^[\p{L}0-9 .'-]{2,40}$/u.test(region) ? region : null;
}
