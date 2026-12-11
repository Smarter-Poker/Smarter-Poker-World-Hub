/**
 * SMS / VOICE CODE SEND GUARD (2026-12-11, security lane X1)
 *
 * Every verification text or call this platform pays for goes through
 * guardSmsSend() first. SMS pumping (toll fraud) works by making a site send
 * codes to number ranges the fraudster earns a share of: premium and shared
 * cost ranges, and countries with high termination rates. A per-number limit
 * alone does not stop it, because the attack walks thousands of numbers.
 *
 * The guard therefore refuses, before any money is spent:
 *   1. a destination outside SMS_ALLOWED_COUNTRIES (decided from where
 *      verified players actually are, see below);
 *   2. a number libphonenumber-js does not call valid, or whose type is not a
 *      personal line (premium rate, shared cost, toll free, UAN, pager,
 *      voicemail, personal-number redirect, unknown);
 *   3. anything over a durable, never-decremented counter
 *      (check_rate_limit_strict) per number (hour and day, per purpose), per
 *      signed-in account (hour and day), per caller address (hour and day,
 *      HMAC'd key) and a platform-wide ceiling (hour and day) shared with
 *      Club Commander;
 *   4. and when a counter cannot be read it refuses (503), never passes.
 *
 * ALLOWED COUNTRIES. Measured 2026-12-11 (read-only aggregate over
 * profiles.phone where phone_verified): 97 verified numbers in US/Canada,
 * one each in Greece, Italy and South Korea, nothing else. The send log's
 * busiest hour ever was 13 codes and its busiest day 20. The list below is
 * those countries plus the low-fraud-risk Western European and English
 * speaking markets the verify page offers. Countries the page lists that are
 * common SMS-pumping destinations stay off until a real player needs one:
 * adding a country is one line here and one in Commander's copy
 * (src/lib/commander/smsSendGuard.js), and should be matched by Prelude's
 * dashboard geo permissions.
 *
 * NANP: +1 covers 25 countries. The guard reads the region, not the dial
 * code, so a Caribbean +1 number (a classic pumping range) is refused while
 * US and Canadian numbers pass.
 */
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';

export const SMS_ALLOWED_COUNTRIES = Object.freeze([
    // Where verified players are (2026-12-11 measurement).
    'US', 'CA', 'GR', 'IT', 'KR',
    // Low-risk markets offered on /hub/verify-phone.
    // GB numbers include the Crown Dependencies' +44 ranges (GG, JE, IM).
    'GB', 'GG', 'JE', 'IM', 'IE', 'AU', 'NZ', 'DE', 'FR', 'ES', 'NL', 'BE', 'AT', 'CH',
    'PT', 'SE', 'NO', 'DK', 'FI',
]);

/** Line types a person can receive a code on. Everything else is refused. */
export const SMS_ALLOWED_LINE_TYPES = Object.freeze([
    'MOBILE', 'FIXED_LINE_OR_MOBILE', 'FIXED_LINE', 'VOIP',
]);

export const SMS_SEND_LIMITS = Object.freeze({
    phoneHour: 3,
    phoneDay: 8,
    accountHour: 5,
    accountDay: 10,
    addressHour: 10,
    addressDay: 20,
    // About five times the busiest hour and fifteen times the busiest day
    // ever measured; a pumping run hits this long before it costs real money.
    globalHour: 60,
    globalDay: 300,
});

const HOUR = 3600;
const DAY = 86400;

/**
 * Is this E.164 number one we will pay to text or call?
 * @returns {{ok:true, country:string, type:string} | {ok:false, reason:'invalid'|'country'|'line_type'}}
 */
export function checkSmsDestination(e164) {
    if (typeof e164 !== 'string' || !/^\+[1-9]\d{6,14}$/.test(e164)) {
        return { ok: false, reason: 'invalid' };
    }
    let parsed = null;
    try {
        parsed = parsePhoneNumberFromString(e164);
    } catch (_err) {
        parsed = null;
    }
    if (!parsed || !parsed.isValid()) return { ok: false, reason: 'invalid' };
    const country = parsed.country || null;
    if (!country || !SMS_ALLOWED_COUNTRIES.includes(country)) {
        return { ok: false, reason: 'country', country };
    }
    const type = parsed.getType() || null;
    if (!type || !SMS_ALLOWED_LINE_TYPES.includes(type)) {
        return { ok: false, reason: 'line_type', country, type };
    }
    return { ok: true, country, type };
}

const DESTINATION_REFUSALS = Object.freeze({
    invalid: 'Please enter a valid mobile phone number with its country code.',
    country: 'Phone verification is not available for numbers in this country yet. Contact support@smarter.poker for help.',
    line_type: 'This number cannot receive verification codes. Please use a personal mobile number.',
});

/**
 * Count one hit on a durable counter. 'ok' | 'limited' | 'unavailable'.
 * check_rate_limit_strict is service-role only, never decremented, and
 * returns false (not an error) when it fails internally; both non-true
 * answers refuse.
 */
async function countHit(supabase, key, limit, windowSeconds) {
    try {
        const { data, error } = await supabase.rpc('check_rate_limit_strict', {
            p_key: String(key).slice(0, 240),
            p_limit: limit,
            p_window_seconds: windowSeconds,
        });
        if (error) {
            console.warn('[smsSendGuard] counter unavailable:', error.message);
            return 'unavailable';
        }
        return data === true ? 'ok' : 'limited';
    } catch (err) {
        console.warn('[smsSendGuard] counter threw:', err?.message || err);
        return 'unavailable';
    }
}

/**
 * Decide whether one paid verification send may go out.
 *
 * @param {object} supabase  service-role client
 * @param {object} args
 * @param {string} args.phone       E.164 destination (the real number)
 * @param {string} args.purpose     short tag, e.g. 'phone-verify', 'mfa'
 * @param {string|null} args.userId signed-in account, when there is one
 * @param {string|null} args.callerKey durableCallerKey(req) (HMAC'd address); null refuses unless userId is set
 * @returns {Promise<{ok:true, country:string} | {ok:false, status:number, reason:string, error:string, retryAfter?:number}>}
 */
export async function guardSmsSend(supabase, { phone, purpose, userId = null, callerKey = null } = {}) {
    const dest = checkSmsDestination(phone);
    if (!dest.ok) {
        return { ok: false, status: 400, reason: `destination_${dest.reason}`, error: DESTINATION_REFUSALS[dest.reason] };
    }
    if (!supabase || !purpose) {
        return { ok: false, status: 503, reason: 'counter_unavailable', error: 'Unable To Send A Code Right Now. Please Try Again.' };
    }
    // Without a signed-in account the caller's address is the only
    // per-caller limit, so a missing address key refuses. A signed-in send
    // is still counted per account when the address cannot be keyed.
    if (!callerKey && !userId) {
        console.warn('[smsSendGuard] no caller key and no account; refusing');
        return { ok: false, status: 503, reason: 'counter_unavailable', error: 'Unable To Send A Code Right Now. Please Try Again.' };
    }

    const L = SMS_SEND_LIMITS;
    const checks = [
        // Platform-wide first: when the ceiling is hit nothing else matters.
        ['global', 'sms-guard:global:hour', L.globalHour, HOUR],
        ['global', 'sms-guard:global:day', L.globalDay, DAY],
        ['phone', `sms-guard:${purpose}:phone:${phone}:hour`, L.phoneHour, HOUR],
        ['phone', `sms-guard:${purpose}:phone:${phone}:day`, L.phoneDay, DAY],
    ];
    if (callerKey) {
        checks.push(['address', `sms-guard:addr:${callerKey}:hour`, L.addressHour, HOUR]);
        checks.push(['address', `sms-guard:addr:${callerKey}:day`, L.addressDay, DAY]);
    }
    if (userId) {
        checks.push(['account', `sms-guard:user:${userId}:hour`, L.accountHour, HOUR]);
        checks.push(['account', `sms-guard:user:${userId}:day`, L.accountDay, DAY]);
    }

    for (const [kind, key, limit, windowSeconds] of checks) {
        const verdict = await countHit(supabase, key, limit, windowSeconds);
        if (verdict === 'unavailable') {
            return { ok: false, status: 503, reason: 'counter_unavailable', error: 'Unable To Send A Code Right Now. Please Try Again.' };
        }
        if (verdict !== 'ok') {
            if (kind === 'global') {
                console.warn(`[smsSendGuard] platform-wide ceiling reached (${key}); refusing sends`);
            }
            return {
                ok: false,
                status: kind === 'global' ? 503 : 429,
                reason: `limited_${kind}`,
                error: kind === 'global'
                    ? 'Verification codes are paused for a few minutes. Please try again later.'
                    : 'Too many verification requests. Please try again later.',
                retryAfter: windowSeconds,
            };
        }
    }
    return { ok: true, country: dest.country };
}

/**
 * Prelude's anti-fraud signals for a web request (Verify v2 `signals`).
 * The address is the one Vercel sets (x-real-ip), never the client-supplied
 * leftmost x-forwarded-for.
 */
export function preludeSignalsFor(req) {
    const headers = req?.headers || {};
    const realIp = typeof headers['x-real-ip'] === 'string' ? headers['x-real-ip'].trim() : '';
    let ip = realIp;
    if (!ip && typeof headers['x-forwarded-for'] === 'string') {
        const parts = headers['x-forwarded-for'].split(',');
        ip = parts[parts.length - 1].trim();
    }
    if (!ip) ip = req?.socket?.remoteAddress || '';
    const ua = typeof headers['user-agent'] === 'string' ? headers['user-agent'].trim() : '';
    return { ip: ip || null, userAgent: ua || null };
}
