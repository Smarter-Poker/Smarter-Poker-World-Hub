/* ===========================================================================
   THE FRONT DOOR: what is protected, how hard, and what a refusal says.
   ===========================================================================

   Shared by the browser (instrumentation-client.js tells Vercel BotID which
   requests to sign) and the server (pages/api/auth/front-door.js and the
   phone/email code routes). No node: imports here, so both can load it.

   Why a front door at all: signup, sign-in, magic links and password reset go
   from the browser straight to Supabase Auth, and a fresh account earns the
   25-chip signup bonus and referral diamonds, so account farming by script is
   a real abuse path. The page now asks /api/auth/front-door first. That route
   runs Vercel BotID (invisible: no puzzle, no checkbox) and durable
   per-address and per-device limits (check_rate_limit_strict), and for a
   human signup records a short pass in the database. The database's
   before-user-created hook (Club Arena 20261211213330) can then refuse a
   self-service signup that never came through here.  */

/** BotID's own same-origin script and proxy prefix (botid/next/config). */
export const BOTID_PATH_PREFIX = '/149e9513-01fa-4fb0-aad4-566afd725d1b/';

export const FRONT_DOOR_PATH = '/api/auth/front-door';

/**
 * Durable caps per action. `address` is per hashed network address, `device`
 * per first-party device cookie. Generous for a person (a family behind one
 * router, a typo or two), tight for a farm.
 */
export const FRONT_DOOR_ACTIONS = Object.freeze({
    signup: { address: { max: 10, windowSeconds: 3600 }, device: { max: 5, windowSeconds: 3600 } },
    'sign-in': { address: { max: 60, windowSeconds: 600 }, device: { max: 20, windowSeconds: 600 } },
    'magic-link': { address: { max: 15, windowSeconds: 3600 }, device: { max: 6, windowSeconds: 3600 } },
    'password-reset': { address: { max: 10, windowSeconds: 3600 }, device: { max: 5, windowSeconds: 3600 } },
    'email-code': { address: { max: 20, windowSeconds: 3600 }, device: { max: 10, windowSeconds: 3600 } },
});

export function isFrontDoorAction(action) {
    return typeof action === 'string' && Object.prototype.hasOwnProperty.call(FRONT_DOOR_ACTIONS, action);
}

/**
 * Every request BotID signs. The server half calls checkBotId() on each of
 * these; a path missing here would make every real person look like a bot.
 */
export const BOT_PROTECTED_ROUTES = Object.freeze([
    { path: FRONT_DOOR_PATH, method: 'POST' },
    { path: '/api/auth/quick-signup', method: 'POST' },
    { path: '/api/sms/send-otp', method: 'POST' },
    { path: '/api/auth/mfa/send-code', method: 'POST' },
    { path: '/api/email/send-verification', method: 'POST' },
]);

/** The site's normal error style: Title Case, no blame, a next step. */
export const FRONT_DOOR_MESSAGES = Object.freeze({
    bot: 'We Could Not Verify Your Browser. Please Refresh The Page And Try Again.',
    limited: 'Too Many Attempts From This Network. Please Wait A Few Minutes And Try Again.',
    unavailable: 'Sign In Protection Is Temporarily Unavailable. Please Try Again In A Moment.',
    // The two refusals the database hook can send back through Supabase Auth.
    hookAddress: 'Too Many New Accounts Have Been Created From This Network. Please Try Again Later.',
    hookNoPass: 'Please Create Your Account On The Smarter.Poker Sign Up Page.',
});

/** True when an Auth error is one of the hook's own refusals, so the page shows it as written. */
export function isFrontDoorHookRefusal(error) {
    const message = String(error?.message || '');
    return message === FRONT_DOOR_MESSAGES.hookAddress || message === FRONT_DOOR_MESSAGES.hookNoPass;
}
