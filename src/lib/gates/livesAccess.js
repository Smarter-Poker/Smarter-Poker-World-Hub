/**
 * LIVES: WHO MAY DO WHAT (owner ruling 2026-12-22)
 *
 *   Watching a stream            free for everyone, signed in or not
 *   Going live (broadcasting)    VIP or a pass
 *   Live chat (sending)          VIP or a pass
 *
 * "VIP" includes Lifetime and the free first week. "A pass" is an unexpired
 * `lives` pass or an unexpired All-Access pass (`daily_unlock_all`: the 24-hour and
 * the 7-day one are both written under that key); the order of checks is `checkServerFeatureAccess`'s.
 *
 * This is the one server-side answer for the two paid actions. The routes
 * that perform them call `refuseWithoutLivesAccess` and stop when it returns
 * true. No viewer route may call it.
 * Pinned by __tests__/watching-lives-is-free.law.test.mjs.
 */
import { checkServerFeatureAccess, isGateUnavailable } from './serverFeatureGate';

export const LIVES_FEATURE_KEY = 'lives';
export const LIVES_ACCESS_REQUIRED = 'LIVES_ACCESS_REQUIRED';
export const LIVES_ACCESS_UNKNOWN = 'LIVES_ACCESS_UNKNOWN';

const ACTION_COPY = {
    broadcast: 'Going Live Needs VIP Or A Lives Pass. Watching Is Always Free.',
    chat: 'Live Chat Needs VIP Or A Lives Pass. Watching Is Always Free.',
};

/**
 * @param {object} res        Next.js response
 * @param {object} supabase   service-role client
 * @param {string} userId     the authenticated caller
 * @param {'broadcast'|'chat'} action
 * @returns {Promise<boolean>} true when the response has been sent (refused)
 */
export async function refuseWithoutLivesAccess(res, supabase, userId, action) {
    const access = await checkServerFeatureAccess(supabase, userId, LIVES_FEATURE_KEY);
    if (access.hasAccess) return false;
    if (isGateUnavailable(access)) {
        // The database did not answer. Not a paywall: ask them to try again.
        res.status(503).json({
            error: 'We Could Not Confirm Your Access Right Now. Please Try Again.',
            code: LIVES_ACCESS_UNKNOWN,
        });
        return true;
    }
    res.status(403).json({
        error: ACTION_COPY[action] || ACTION_COPY.broadcast,
        code: LIVES_ACCESS_REQUIRED,
    });
    return true;
}
