/**
 * The city welcome: one line in the World Hub's corner reminder that opens
 * /hub/near-you. It is a reminder and never a screen: CLAUDE.md 10.73 says what
 * a new player sees first, and nothing here may move them off the Hub.
 */
import { resolveStateAbbrev } from '../poker-near-me/venueQueryHelpers.mjs';

export const CITY_WELCOME_PATH = '/hub/near-you';
// Accounts older than the page are never asked: 2,903 of the 3,254 players who
// joined in the two weeks before it had no city on record.
export const CITY_WELCOME_SINCE = Date.parse('2026-12-28T06:00:00Z');
const CITY_WELCOME_DAYS = 14;

/** Could this account be asked at all? Answered from the session, so nobody else costs a request. */
export function cityWelcomeAccount(user, now = Date.now()) {
    const created = Date.parse(user?.created_at || '');
    return Boolean(user?.id) && created >= CITY_WELCOME_SINCE && now - created < CITY_WELCOME_DAYS * 86_400_000;
}

/**
 * Due only on the account's own answer. A failed read is not "no city": the
 * player is left alone until the next visit.
 */
export function cityWelcomeDue({ user, answer = null, now = Date.now() } = {}) {
    if (!cityWelcomeAccount(user, now)) return false;
    if (!answer || typeof answer !== 'object' || !('city' in answer) || !('skipped' in answer)) return false;
    return !answer.skipped && !(typeof answer.city === 'string' && answer.city.trim());
}

// The World Hub's second box asks every player with no town, and may take the place of
// their club's next event on one visit a day. The day is the device's own.
const TOWN_DAY = 'hub_town_asked_on';
/** May it take the event's place on this visit? A device that cannot remember never lets it. */
export function townQuestionDue(target = typeof window === 'undefined' ? null : window, now = new Date()) {
    try { return target.localStorage.getItem(TOWN_DAY) !== now.toDateString(); } catch { return false; }
}
export function townQuestionShown(target = window, now = new Date()) {
    try { target.localStorage.setItem(TOWN_DAY, now.toDateString()); } catch { /* It was not due either. */ }
}

export function cleanCityName(value) {
    if (typeof value !== 'string') return null;
    const city = value.trim().replace(/\s+/g, ' ');
    return /^[\p{L}0-9 .'-]{2,80}$/u.test(city) ? city : null;
}

/** "Illinois" and "il" are both IL, the way every room and profile stores it. */
export function cleanRegion(value) {
    if (typeof value !== 'string') return null;
    const region = value.trim();
    if (!/^[\p{L}0-9 .'-]{2,40}$/u.test(region)) return null;
    return resolveStateAbbrev(region) || region;
}
