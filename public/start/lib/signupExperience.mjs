// Production email OTP is configured to six digits, the provider minimum.
// The owner requires a maximum of six; eight-digit tokens are never accepted.
export function isEmailVerificationCode(code) {
    return /^\d{6}$/.test(code);
}

export const CLUB_LOBBY_NEXT = '/hub/club-arena/';
export const PAID_SIGNUP_NEXT = '/hub/training';
// A brand-new player with nowhere else to be starts the free Poker Academy
// (2026-12-10). The Academy home reads welcome=signup to show Lesson 1 first
// and a Skip To The World Hub button.
export const ACADEMY_SIGNUP_NEXT = '/hub/training/academy?welcome=signup';
export const ACADEMY_SIGNUP_SKIP = '/hub';

/**
 * Where a finished signup continues after the verify-phone welcome step.
 * A club invite wins, then an explicit redirect, then paid first-touch
 * traffic, then a referral flow (a friend, arena or club referral code, a
 * promo or Reddit offer) keeps the club lobby it always had. Every other
 * brand-new player starts the Poker Academy.
 */
export function defaultSignupNext({ firstTouch, invitePath, redirect, referral } = {}) {
    if (typeof invitePath === 'string' && invitePath) return invitePath;
    if (typeof redirect === 'string' && redirect) return redirect;
    const medium = firstTouch && (firstTouch.utm_medium || firstTouch.acquisition_utm_medium);
    if (medium === 'paid') return PAID_SIGNUP_NEXT;
    if (referral) return CLUB_LOBBY_NEXT;
    return ACADEMY_SIGNUP_NEXT;
}

const REFERRAL_METADATA_KEYS = Object.freeze([
    'referral_player_number', 'arena_invite_code', 'signup_referral_expected',
    'promo_signup_token', 'promo_code', 'club_invite_code', 'club_join_path', 'growth_reddit_welcome',
]);

/**
 * True when a signup arrived through a referral flow: any truthy signal the
 * page holds (a referral code typed or linked, an arena invite, a promo
 * token or code, a Reddit offer) or a referral key in the account metadata.
 */
export function signupCameFromReferral({ signals = [], metadata = null } = {}) {
    if (Array.isArray(signals) && signals.some(Boolean)) return true;
    if (!metadata || typeof metadata !== 'object') return false;
    return REFERRAL_METADATA_KEYS.some((key) => {
        const value = metadata[key];
        return value !== undefined && value !== null && value !== '' && value !== false;
    });
}

/**
 * A provider sign-in that is the account's own signup: created moments ago.
 * Older accounts are returning players and keep the World Hub.
 */
export const BRAND_NEW_ACCOUNT_MS = 30 * 60 * 1000;
export function isBrandNewAccount(user, now = Date.now()) {
    const created = Date.parse(user?.created_at || '');
    if (!Number.isFinite(created)) return false;
    const age = now - created;
    return age >= -60_000 && age <= BRAND_NEW_ACCOUNT_MS;
}

/** Letters from the first name plus 3 or 4 digits, trimmed to 3-20 characters. */
export function suggestSignupAlias(firstName, digitCount) {
    const letters = String(firstName || '').replace(/[^a-zA-Z]/g, '');
    if (!letters) return '';
    const count = digitCount == null ? 3 + Math.floor(Math.random() * 2) : digitCount;
    const n = count < 3 ? 3 : count > 4 ? 4 : count;
    const suffix = String(Math.floor(Math.random() * (10 ** n))).padStart(n, '0');
    const alias = `${letters.slice(0, Math.max(0, 20 - suffix.length))}${suffix}`.slice(0, 20);
    return alias.length >= 3 ? alias : '';
}

export const INSTALL_ACCOUNT_DELAY_MS = 180_000;
export function installPromptDelay(user, pathname, now = Date.now()) {
    if (!user?.id || /^\/(?:auth|i)(?:\/|$)/.test(pathname || '')) return null;
    if (/^\/hub\/training\/arena(?:\/|$)/.test(pathname || '')) return null;
    const created = Date.parse(user.created_at);
    if (!Number.isFinite(created)) return null;
    return Math.max(0, created + INSTALL_ACCOUNT_DELAY_MS - now);
}
