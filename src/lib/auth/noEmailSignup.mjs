// A FACEBOOK ACCOUNT THAT SHARES NO EMAIL IS STILL A SIGNUP (2026-12-25).
// /auth/callback stops such a player to ask for an email address. Until now it
// stopped before anything was saved and the emailed link came back to the front
// page, so the club invite, the page they were headed for and Step 2 (age,
// location, alias, avatar) were all lost: 8 players in six days, none with an
// invite on record. The signup is held on the ACCOUNT first, so the link works
// in any browser on any device, and the link returns to /auth/callback.
import { newPlayerFirstScreen } from '../firstStops.mjs';

const DETAILS_PATH = '/api/profile/signup-details';
/** GoTrue refuses a second email to one account inside this window. */
export const RESEND_WAIT_S = 60;

/** How often the waiting page asks whether the emailed link was opened somewhere. */
export const ATTACH_EMAIL_LOOK_MS = 10_000;

/** The address is on the account and proved, so the signup can go on. */
export function attachedEmailConfirmed(user) {
    return Boolean(user?.email && user.email_confirmed_at);
}

/** Where Step 2 sends this player when it is done. firstStops.mjs owns the lane. */
export function heldSignupNext({ destination = null, referral = false, paidTraining = false } = {}) {
    return newPlayerFirstScreen({ destination, referral, paidTraining })
        || `/hub/verify-phone?welcome=1&next=${encodeURIComponent(destination || '/hub/club-arena/')}`;
}

/** The emailed link's return address. What it returns to is held on the account. */
export function attachEmailReturnUrl(origin) {
    return `${origin}/auth/callback?signup_profile=1`;
}

/**
 * Record on the account that Step 2 is owed, with its destination and referral.
 * True once the server has it (or says nothing is owed); false is worth a retry.
 */
export async function holdSocialSignup({ accessToken, accountId, next, referralExpected = null, fetchImpl = globalThis.fetch } = {}) {
    if (!accessToken || !accountId) return false;
    const begin = (expected) => fetchImpl(DETAILS_PATH, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ action: 'begin', accountId, next, referralExpected: expected }),
    });
    try {
        let response = await begin(referralExpected);
        // A code from another link is refused; the signup is held without it.
        if (response.status === 409 && referralExpected) response = await begin(null);
        return response.ok || response.status === 403;
    } catch {
        return false;
    }
}

/** What the player reads when the address could not be used. Never the raw provider text. */
export function attachEmailError(error) {
    const code = String(error?.code || '');
    if (error?.status === 429) {
        return 'We Just Sent You A Link. Please Check Your Inbox And Spam Folder, Or Try Again In One Minute.';
    }
    if (code === 'email_exists') {
        return 'That Email Already Has A Smarter.Poker Account. Please Sign In With It, Or Enter A Different Email.';
    }
    if (code === 'email_address_invalid' || code === 'validation_failed') return 'Please Enter A Valid Email Address.';
    return 'We Could Not Send The Link. Please Try Again, Or Use Email Signup Below.';
}
