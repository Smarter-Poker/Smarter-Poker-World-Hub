/* ===========================================================================
   BOT GATE: one Vercel BotID verdict for a Pages Router API request.
   ===========================================================================

   Verdicts:
     'bot'          BotID classified the request as automated (verified bots
                    included: a search crawler has no business creating an
                    account or asking for a code). The caller refuses, 403,
                    with FRONT_DOOR_MESSAGES.bot. This is the fail-closed half.
     'human'        BotID classified the request as a person.
     'bypassed'     Not production (local dev, tests): BotID answers human
                    without asking Vercel. SP_BOTID_DEV_BYPASS = HUMAN, BAD-BOT
                    or GOOD-BOT forces a verdict there (BotID's own
                    developmentOptions.bypass; ignored in production).
     'unavailable'  BotID could not answer (Vercel outage, missing OIDC token,
                    a thrown error). The caller may continue ONLY behind a
                    durable rate limit: that is the fail-open half, and every
                    caller of this module has one.

   No visible challenge exists anywhere in this path.  */
import { checkBotId } from 'botid/server';

const DEV_BYPASS = new Set(['HUMAN', 'BAD-BOT', 'GOOD-BOT']);

export async function botVerdictFor(req, { check = checkBotId } = {}) {
    const options = { advancedOptions: { headers: req?.headers || {} } };
    const forced = String(process.env.SP_BOTID_DEV_BYPASS || '').trim().toUpperCase();
    if (process.env.NODE_ENV !== 'production' && DEV_BYPASS.has(forced)) {
        options.developmentOptions = { bypass: forced };
    }
    try {
        const result = await check(options);
        if (!result || typeof result !== 'object') return { verdict: 'unavailable' };
        if (result.isBot === true || result.isVerifiedBot === true) {
            return { verdict: 'bot', verified: result.isVerifiedBot === true };
        }
        if (result.bypassed === true) return { verdict: 'bypassed' };
        if (result.isHuman === true || result.isBot === false) return { verdict: 'human' };
        return { verdict: 'unavailable' };
    } catch (error) {
        console.warn('[bot-gate] BotID unavailable:', String(error?.message || error).slice(0, 160));
        return { verdict: 'unavailable' };
    }
}
