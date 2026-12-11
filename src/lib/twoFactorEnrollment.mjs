/**
 * The enrolment path for an account that is asked for a second factor it has
 * not turned on (2026-12-10, security lane W3-B).
 *
 * A platform god/admin is refused on operator and platform-authority writes
 * until the text-code factor is on (src/lib/adminSecondFactor.js). The refusal
 * sends the browser to /auth/mfa, which used to say "head back and carry on":
 * a dead end. Now /auth/mfa offers Turn On Two-Factor, which opens the
 * existing enrolment modal in Settings, and Settings sends the account back to
 * /auth/mfa (to get the code the refused action needs) and then on to the page
 * it came from. Only same-origin relative paths are ever carried.
 */
import { isSafeRelativePath } from './clubInvite.js';

export const ENROLL_PARAM = 'enroll';
export const ENROLL_VALUE = '2fa';

/** Settings with the two-factor enrolment modal open, remembering where to return. */
export function twoFactorEnrollmentUrl(next) {
    const params = new URLSearchParams({ section: 'account', [ENROLL_PARAM]: ENROLL_VALUE });
    if (isSafeRelativePath(next)) params.set('next', next);
    return `/hub/settings?${params.toString()}`;
}

/** Did Settings open for enrolment? */
export function isEnrollmentRequest(search) {
    try {
        return new URLSearchParams(search || '').get(ENROLL_PARAM) === ENROLL_VALUE;
    } catch {
        return false;
    }
}

/**
 * Where Settings sends the account once the factor is on: /auth/mfa for the
 * code, carrying the original page. Null when Settings was not opened for
 * enrolment.
 */
export function enrollmentReturnUrl(search) {
    if (!isEnrollmentRequest(search)) return null;
    const next = new URLSearchParams(search || '').get('next');
    return isSafeRelativePath(next) ? `/auth/mfa?next=${encodeURIComponent(next)}` : '/auth/mfa';
}
