/**
 * Shared Twilio SMS validation, sender-compatibility, body-length, and
 * permanent-error classification helpers.
 *
 * Zero imports on purpose so this module is safe in server routes, crons,
 * unit tests, and client bundles (see client-bundles-never-import-node-crypto).
 *
 * Root causes hardened here (Twilio Health Score audit, 2026-12-28):
 *   - 21211: fictional NANP 555 area-code / 555-01xx test numbers dialed
 *   - 21408 / 21612: US Toll-Free (+18xx) sender dialing non-NANP (+44/+30) numbers
 *   - 21610: opted-out (STOP) recipients retried repeatedly or never suppressed on sync 400
 *   - 21617: outbound SMS body exceeding Twilio's 1,600-character limit
 */

export const MAX_TWILIO_SMS_BODY = 1550;

const GSM7_REPLACEMENTS = [
    [/[\u2018\u2019\u201A\u201B\u2032]/g, "'"],
    [/[\u201C\u201D\u201E\u201F\u2033]/g, '"'],
    [/[\u2013\u2014\u2212]/g, '-'],
    [/\u2026/g, '...'],
    [/[\u00A0\u2007\u202F]/g, ' '],
];

const STOP_KEYWORDS = new Set([
    'STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT', 'REVOKE', 'OPTOUT',
]);

/**
 * Replace common non-GSM-7 punctuation (smart quotes, em/en dashes, ellipsis,
 * non-breaking spaces) with GSM-7 ASCII equivalents so Twilio does not fall
 * back to 70-char UCS-2 segments and double/triple SMS segment cost.
 */
export function sanitizeGsm7Sms(body) {
    let text = String(body ?? '');
    for (const [re, rep] of GSM7_REPLACEMENTS) {
        text = text.replace(re, rep);
    }
    return text;
}

/** True when an inbound SMS body or Twilio OptOutType is a carrier STOP opt-out. */
export function isSmsOptOutMessage(body, optOutType = '') {
    if (String(optOutType || '').trim().toUpperCase() === 'STOP') return true;
    const firstWord = String(body || '').trim().toUpperCase().replace(/[^A-Z]/g, ' ').trim().split(/\s+/)[0] || '';
    return STOP_KEYWORDS.has(firstWord);
}

export const PERMANENT_TWILIO_ERROR_CODES = new Set([
    21211, // Invalid 'To' Phone Number
    21408, // Permission to send an SMS has not been enabled for the region
    21610, // Attempt to send to unsubscribed recipient (STOP)
    21612, // Message cannot be sent with the current combination of 'To' and/or 'From'
    21614, // 'To' number is not a valid mobile number
    30003, // Unreachable destination handset
    30004, // Message blocked
    30005, // Unknown destination handset
    30006, // Landline or unreachable carrier
]);

/** Error codes that permanently disqualify the recipient number across all campaigns. */
export const SUPPRESSIBLE_TWILIO_ERROR_CODES = new Set([
    21211,
    21610,
    21614,
    30004,
    30005,
    30006,
]);

const US_TOLL_FREE_RE = /^\+1(800|833|844|855|866|877|888)\d{7}$/;
const PERMANENT_CODE_RE = /\b(21211|21408|21610|21612|21614|30003|30004|30005|30006)\b/;
const PERMANENT_TEXT_RE = /suppressed|refused by the carrier|unsubscribed|permission to send an sms has not been enabled|cannot be sent with the current combination|not a valid phone number|invalid 'to' phone number|not a valid mobile number|phone number cannot be dialed|toll-free sender cannot text/i;

export function isUsTollFreeNumber(e164) {
    return US_TOLL_FREE_RE.test(String(e164 || '').trim());
}

/**
 * Normalize a raw phone string to E.164, rejecting undialable, malformed, and
 * fictional NANP test numbers (e.g. area code 555, 555-0100..0199, invalid
 * NPA/NXX starting with 0 or 1, trunk-zero national numbers, all-same-digit).
 */
export function normalizeSendablePhone(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return null;
    if (digits.startsWith('0')) return null; // trunk-zero national number has no country code
    if (digits.length < 10 || digits.length > 15) return null;
    if (/^(\d)\1+$/.test(digits)) return null; // all identical digits (e.g. 1111111111)

    let normalized;
    if (digits.length === 10) {
        normalized = `+1${digits}`;
    } else if (digits.length === 11 && digits.startsWith('1')) {
        normalized = `+${digits}`;
    } else {
        normalized = `+${digits}`;
    }

    // Strict NANP validation for +1 numbers
    if (normalized.startsWith('+1')) {
        if (normalized.length !== 12) return null;
        const npa = normalized.slice(2, 5);
        const nxx = normalized.slice(5, 8);
        if (npa[0] < '2' || nxx[0] < '2') return null; // NANP NPA and NXX must start with 2-9
        if (npa === '555') return null; // Area code 555 does not exist in NANP (seed/test numbers)
        if (/^(\d)\1{9}$/.test(normalized.slice(2))) return null;
    }

    return normalized;
}

/**
 * Validate a destination phone number against NANP/E.164 rules and, when a
 * sender `from` is provided, US Toll-Free regional compatibility.
 */
export function validateSmsDestination(to, from = null) {
    const normalized = normalizeSendablePhone(to);
    if (!normalized) {
        return {
            ok: false,
            permanent: true,
            code: 'INVALID_PHONE',
            reason: 'permanent: invalid or fictional phone number',
        };
    }
    if (from && isUsTollFreeNumber(from) && !normalized.startsWith('+1')) {
        return {
            ok: false,
            permanent: true,
            code: 'TOLL_FREE_UNSUPPORTED_REGION',
            reason: `permanent: US toll-free sender cannot text non-NANP destination (${normalized.slice(0, 4)}...)`,
        };
    }
    return { ok: true, to: normalized };
}

/** Guarantee an SMS body is GSM-7 clean and safely below Twilio's 1,600-character hard limit. */
export function truncateSmsBody(body, maxLen = MAX_TWILIO_SMS_BODY) {
    const text = sanitizeGsm7Sms(body);
    const limit = Math.max(16, Math.min(Number(maxLen) || MAX_TWILIO_SMS_BODY, MAX_TWILIO_SMS_BODY));
    if (text.length <= limit) return text;
    return `${text.slice(0, limit - 3)}...`;
}

export function isPermanentTwilioErrorCode(code) {
    const n = Number(code);
    return Number.isFinite(n) && PERMANENT_TWILIO_ERROR_CODES.has(n);
}

export function isSuppressibleTwilioErrorCode(code) {
    const n = Number(code);
    return Number.isFinite(n) && SUPPRESSIBLE_TWILIO_ERROR_CODES.has(n);
}

/** True when an error string represents a permanent SMS failure that must never be retried. */
export function isPermanentSmsError(err) {
    const s = String(err || '').trim();
    if (!s) return false;
    if (s.toLowerCase().startsWith('permanent:')) return true;
    if (PERMANENT_CODE_RE.test(s)) return true;
    return PERMANENT_TEXT_RE.test(s);
}

/**
 * Canonical Owner Handset Protection (SMS Suppression Immunity)
 * =============================================================
 * Ensures accidental/spoofed inbound STOP keywords or transient carrier
 * rejection codes (e.g. 30005 / 21610) can never deactivate the owner handset
 * in `newsletter_subscribers`, insert an owner hash into
 * `smarter_private.sms_suppressed_numbers`, or scrub `profiles.phone` on
 * `OWNER_USER_ID`.
 */
export const OWNER_USER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
export const DEFAULT_OWNER_SMS_PHONE = '+17088863172';

const OWNER_PHONE_ENV_KEYS = Object.freeze([
    'OWNER_ALERT_PHONE',
    'OWNER_ALERT_SMS_TO',
    'OWNER_ALERT_PHONE_E164',
    'OWNER_FORWARD_SMS_PHONE',
    'ALERT_SMS_TO',
]);

export function normalizeUsPhoneE164(raw) {
    const s = String(raw || '').trim();
    if (!s) return null;
    const digits = s.replace(/\D/g, '');
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
    if (s.startsWith('+') && digits.length >= 10 && digits.length <= 15) {
        return `+${digits}`;
    }
    return null;
}

export function getProtectedOwnerPhones(env = process.env) {
    const set = new Set([DEFAULT_OWNER_SMS_PHONE]);
    const src = env && typeof env === 'object' ? env : {};
    for (const key of OWNER_PHONE_ENV_KEYS) {
        const norm = normalizeUsPhoneE164(src[key]);
        if (norm) set.add(norm);
    }
    return set;
}

export function isProtectedOwnerPhone({ phone, matchedProfiles = null, env = process.env } = {}) {
    if (
        Array.isArray(matchedProfiles) &&
        matchedProfiles.some((p) => p && String(p.id || '').trim() === OWNER_USER_ID)
    ) {
        return true;
    }
    const norm = normalizeUsPhoneE164(phone);
    if (!norm) return false;
    return getProtectedOwnerPhones(env).has(norm);
}
