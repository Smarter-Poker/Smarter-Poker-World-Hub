/**
 * INTERNATIONAL PHONE VERIFICATION — SHARED NORMALIZATION, VALIDATION & CHANNELS
 *
 * Owner direction (Dan, 2026-12-03): overseas players must be able to verify
 * their phone numbers via international SMS, automated Voice Call, or WhatsApp.
 *
 * Single source of truth shared by:
 *   - pages/api/sms/send-otp.js
 *   - pages/api/sms/verify-otp.js
 *   - pages/hub/verify-phone.js
 *   - src/components/gates/VerificationConsole.jsx
 *   - src/lib/pendingPhoneVerification.mjs
 */

export const SUPPORTED_CHANNELS = Object.freeze(['sms', 'call', 'whatsapp']);

export const COUNTRY_CODES = Object.freeze([
    { code: '+1',   label: 'US / Canada (+1)',     short: '+1' },
    { code: '+44',  label: 'United Kingdom (+44)', short: '+44' },
    { code: '+61',  label: 'Australia (+61)',      short: '+61' },
    { code: '+49',  label: 'Germany (+49)',        short: '+49' },
    { code: '+33',  label: 'France (+33)',         short: '+33' },
    { code: '+34',  label: 'Spain (+34)',          short: '+34' },
    { code: '+39',  label: 'Italy (+39)',          short: '+39' },
    { code: '+31',  label: 'Netherlands (+31)',    short: '+31' },
    { code: '+353', label: 'Ireland (+353)',       short: '+353' },
    { code: '+55',  label: 'Brazil (+55)',         short: '+55' },
    { code: '+52',  label: 'Mexico (+52)',         short: '+52' },
    { code: '+91',  label: 'India (+91)',          short: '+91' },
    { code: '+63',  label: 'Philippines (+63)',    short: '+63' },
    { code: '+46',  label: 'Sweden (+46)',         short: '+46' },
    { code: '+47',  label: 'Norway (+47)',         short: '+47' },
    { code: '+45',  label: 'Denmark (+45)',        short: '+45' },
    { code: '+358', label: 'Finland (+358)',       short: '+358' },
    { code: '+48',  label: 'Poland (+48)',         short: '+48' },
    { code: '+351', label: 'Portugal (+351)',      short: '+351' },
    { code: '+41',  label: 'Switzerland (+41)',    short: '+41' },
    { code: '+43',  label: 'Austria (+43)',        short: '+43' },
    { code: '+32',  label: 'Belgium (+32)',        short: '+32' },
    { code: '+420', label: 'Czechia (+420)',       short: '+420' },
    { code: '+30',  label: 'Greece (+30)',         short: '+30' },
    { code: '+40',  label: 'Romania (+40)',        short: '+40' },
    { code: '+380', label: 'Ukraine (+380)',       short: '+380' },
    { code: '+81',  label: 'Japan (+81)',          short: '+81' },
    { code: '+82',  label: 'South Korea (+82)',    short: '+82' },
    { code: '+66',  label: 'Thailand (+66)',       short: '+66' },
    { code: '+84',  label: 'Vietnam (+84)',        short: '+84' },
    { code: '+65',  label: 'Singapore (+65)',      short: '+65' },
    { code: '+60',  label: 'Malaysia (+60)',       short: '+60' },
    { code: '+62',  label: 'Indonesia (+62)',      short: '+62' },
    { code: '+886', label: 'Taiwan (+886)',        short: '+886' },
    { code: '+852', label: 'Hong Kong (+852)',     short: '+852' },
    { code: '+64',  label: 'New Zealand (+64)',    short: '+64' },
    { code: '+27',  label: 'South Africa (+27)',   short: '+27' },
    { code: '+54',  label: 'Argentina (+54)',      short: '+54' },
    { code: '+57',  label: 'Colombia (+57)',       short: '+57' },
    { code: '+56',  label: 'Chile (+56)',          short: '+56' },
    { code: '+51',  label: 'Peru (+51)',           short: '+51' },
    { code: '+506', label: 'Costa Rica (+506)',    short: '+506' },
    { code: '+972', label: 'Israel (+972)',        short: '+972' },
    { code: '+971', label: 'UAE (+971)',           short: '+971' },
    { code: '+90',  label: 'Turkey (+90)',         short: '+90' },
    { code: 'other', label: 'Other (+)',           short: 'Other' },
]);

/**
 * Normalize a US or international phone input into strict E.164 (+<cc><number>).
 *
 * - Leading '+' or '00' in `raw` always wins (explicit international number).
 * - When `defaultDialCode` is '+1' (default), 10-digit inputs become '+1<10>'
 *   and 11-digit inputs starting with '1' become '+<11>' (backwards compatible
 *   with every existing US caller and test).
 * - For non-'+1' country codes (e.g. '+44', '+61'), strips a single leading
 *   national trunk '0' (except Italy '+39' where leading 0 is significant) and
 *   prepends the dial code.
 */
export function normalizePhone(raw, defaultDialCode = '+1') {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed) return '';

    const hasExplicitPlus = trimmed.startsWith('+');
    const hasDoubleZero = !hasExplicitPlus && trimmed.startsWith('00');
    const digits = trimmed.replace(/\D/g, '');
    if (!digits) return '';

    if (hasExplicitPlus) {
        return '+' + digits;
    }
    if (hasDoubleZero && digits.length > 2) {
        return '+' + digits.slice(2);
    }

    const cleanDial =
        typeof defaultDialCode === 'string' && /^\+[1-9]\d{0,3}$/.test(defaultDialCode.trim())
            ? defaultDialCode.trim()
            : defaultDialCode === 'other'
                ? ''
                : '+1';

    if (!cleanDial) {
        return '+' + digits;
    }

    if (cleanDial === '+1') {
        if (digits.length === 10) return '+1' + digits;
        if (digits.length === 11 && digits.startsWith('1')) return '+' + digits;
        return '+1' + digits;
    }

    const ccDigits = cleanDial.slice(1);
    // Avoid doubling the country code if the user already typed it without '+'
    if (digits.startsWith(ccDigits) && digits.length >= ccDigits.length + 7 && digits.length <= 15) {
        return '+' + digits;
    }

    const national = cleanDial !== '+39' && digits.startsWith('0') ? digits.slice(1) : digits;
    return cleanDial + national;
}

/**
 * Validate a normalized E.164 phone number.
 * - NANP (+1): requires exactly 10 national digits (+1XXXXXXXXXX).
 * - All other countries (+2..+9): ITU-T E.164 allows 7 to 15 total digits.
 */
export function isValidPhoneE164(e164) {
    if (typeof e164 !== 'string') return false;
    if (e164.startsWith('+1')) {
        return /^\+1\d{10}$/.test(e164);
    }
    return /^\+[2-9]\d{6,14}$/.test(e164);
}

/**
 * Format a phone value for display in the input field.
 * - US/Canada (+1) without explicit foreign '+': formats as (XXX) XXX-XXXX.
 * - International: preserves clean international spacing/digits up to E.164 max.
 */
export function formatPhoneDisplay(value, countryCode = '+1') {
    const raw = String(value || '');
    if (countryCode === '+1' && !raw.trim().startsWith('+') && !raw.trim().startsWith('00')) {
        const cleaned = raw.replace(/\D/g, '').slice(0, 10);
        if (cleaned.length <= 3) return cleaned;
        if (cleaned.length <= 6) return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3)}`;
        return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3, 6)}-${cleaned.slice(6, 10)}`;
    }
    const leadPlus = raw.trim().startsWith('+') ? '+' : '';
    const digits = raw.replace(/\D/g, '').slice(0, 15);
    return leadPlus + digits;
}

/**
 * Split a stored E.164 phone back into { countryCode, localPhone } for reload
 * restoration on /hub/verify-phone.
 */
export function splitStoredPhone(stored) {
    const val = String(stored || '').trim();
    if (/^\d{10}$/.test(val)) {
        return { countryCode: '+1', localPhone: val };
    }
    if (!val.startsWith('+')) {
        return { countryCode: '+1', localPhone: val };
    }
    if (/^\+1\d{10}$/.test(val)) {
        return { countryCode: '+1', localPhone: val.slice(2) };
    }
    // Longest-prefix match against known country codes (excluding '+1' and 'other')
    const sorted = COUNTRY_CODES
        .filter((c) => c.code !== '+1' && c.code !== 'other')
        .sort((a, b) => b.code.length - a.code.length);
    for (const entry of sorted) {
        if (val.startsWith(entry.code) && val.length > entry.code.length + 4) {
            return { countryCode: entry.code, localPhone: val.slice(entry.code.length) };
        }
    }
    return { countryCode: 'other', localPhone: val };
}

/** Normalize requested OTP delivery channel ('sms' | 'call' | 'whatsapp'). */
export function normalizeChannel(raw) {
    const val = String(raw || 'sms').trim().toLowerCase();
    return SUPPORTED_CHANNELS.includes(val) ? val : null;
}

/** Build TwiML for automated voice-call OTP delivery (digits only, XML-safe). */
export function buildVoiceOtpTwiml(otpCode) {
    const safeDigits = String(otpCode || '').replace(/\D/g, '');
    const spoken = safeDigits.split('').join('. ');
    return (
        `<?xml version="1.0" encoding="UTF-8"?>` +
        `<Response>` +
        `<Pause length="1"/>` +
        `<Say voice="alice">Your Smarter Poker verification code is: ${spoken}.</Say>` +
        `<Pause length="1"/>` +
        `<Say voice="alice">I repeat, your Smarter Poker verification code is: ${spoken}.</Say>` +
        `</Response>`
    );
}

/** Format a Twilio WhatsApp address ('whatsapp:+15551234567'). */
export function toWhatsAppAddress(e164) {
    const trimmed = String(e164 || '').trim();
    if (!trimmed) return '';
    return trimmed.startsWith('whatsapp:') ? trimmed : `whatsapp:${trimmed}`;
}

/**
 * WHICH TWILIO PRODUCT CARRIES A CODE (2026-12-19).
 *
 * Twilio Verify carries every phone-verification code: SMS and voice calls,
 * in the US and abroad. The platform's own sender is a US toll-free number,
 * which carriers accept for texts to the US and Canada only, while Verify
 * sends from Twilio's own senders worldwide and keeps the code on Twilio's
 * side (send, then check). The stand-in provider added on 2026-12-07 while
 * the Twilio account was locked is removed (owner direction, 2026-12-19).
 *
 * WhatsApp through Verify needs the account's own registered WhatsApp sender
 * (Twilio retired its shared sender on 2024-03-01), so Verify carries WhatsApp
 * only when the operator has said the sender is registered
 * (TWILIO_VERIFY_WHATSAPP_ENABLED=true).
 *
 * Returns 'verify' | 'unavailable'.
 */
export function otpDeliveryRoute({ channel, verifyServiceSid, verifyWhatsAppEnabled } = {}) {
    if (!verifyServiceSid) return 'unavailable';
    if (channel === 'whatsapp') return verifyWhatsAppEnabled === true ? 'verify' : 'unavailable';
    if (channel === 'sms' || channel === 'call') return 'verify';
    return 'unavailable';
}

/**
 * What a Twilio refusal (Messaging, Voice or Verify)
 * means to the player. Returns null for anything this map does not know, which
 * the route reports as a plain failure.
 */
export function describeOtpDeliveryError(code, requestedChannel = 'sms') {
    const other = requestedChannel === 'call' ? 'whatsapp' : 'call';
    const rawStr = typeof code === 'string' ? code.trim().toLowerCase() : '';
    if (rawStr) {
        switch (rawStr) {
            case 'invalid_phone_number':
                return { status: 400, body: { error: 'Invalid phone number format. Check your country code and number.' } };
            case 'too_many_requests':
                return { status: 429, body: { error: 'Too many verification codes requested. Please wait 10 minutes and try again.' } };
            case 'blocked':
                return {
                    status: 400,
                    body: {
                        error: 'Verification to this number could not be completed on this channel. Please try Phone Call or contact support.',
                        suggestedChannel: other,
                    },
                };
            case 'channel_unavailable':
                return {
                    status: 400,
                    body: {
                        error: 'This delivery method is unavailable for your number right now. Please try another method.',
                        suggestedChannel: other,
                    },
                };
            case 'insufficient_balance':
            case 'unauthorized':
                return {
                    status: 503,
                    body: {
                        error: 'Verification service is temporarily unavailable. Please tap Skip For Now and try again later.',
                        serviceUnavailable: true,
                    },
                };
            default:
                break;
        }
    }
    switch (Number(code)) {
        case 20003:
        case 20005:
            return {
                status: 503,
                body: {
                    error: 'Verification service is temporarily unavailable. Please tap Skip For Now and try again later.',
                    serviceUnavailable: true,
                },
            };
        case 21211:
        case 60200:
        case 60033:
            return { status: 400, body: { error: 'Invalid phone number format. Check your country code and number.' } };
        case 21408:
        case 21215:
        case 60605:
            return {
                status: 400,
                body: {
                    error: 'International delivery is not enabled for this country on this channel yet. Please try Phone Call or WhatsApp instead.',
                    geoBlocked: true,
                    suggestedChannel: other,
                },
            };
        case 60410:
            return {
                status: 400,
                body: {
                    error: 'Text messages to this number are blocked right now. Tap Phone Call to verify instead.',
                    suggestedChannel: 'call',
                },
            };
        case 60203:
        case 60202:
        case 20429:
            return { status: 429, body: { error: 'Too many verification codes requested. Please wait 10 minutes and try again.' } };
        case 21614:
        case 21612:
        case 30006:
        case 60205:
            return {
                status: 400,
                body: {
                    error: 'This number cannot receive SMS text messages. Tap Phone Call or WhatsApp to verify instead.',
                    suggestedChannel: 'call',
                },
            };
        case 21608:
            return { status: 400, body: { error: 'Cannot send SMS to this phone number. Please try Phone Call or WhatsApp.' } };
        case 63016:
        case 63007:
        case 63024:
        case 68008:
            return {
                status: 400,
                body: {
                    error: 'Could not deliver via WhatsApp to this number. Please try Phone Call or SMS Text instead.',
                    suggestedChannel: 'call',
                },
            };
        default:
            return null;
    }
}

/**
 * TWILIO VERIFY + DIRECT CODE TEXTS (2026-12-19)
 *
 * Plain fetch() against the Twilio REST API (the `twilio` npm package is not
 * a dependency). Credentials are read when called, trimmed: production env
 * values have carried a trailing newline.
 */
/** One code per number per minute: the page's countdown and the route's repeat check share it. */
export const OTP_RESEND_SECONDS = 60;
/** Wrong guesses one code allows before verify-otp refuses it. */
export const OTP_MAX_ATTEMPTS = 5;
/** sms_otp_codes.code for a code Twilio Verify holds (the digits never touch our database). */
export const TWILIO_VERIFY_MARKER = '__TWILIO_VERIFY__';
export const TWILIO_VERIFY_API_BASE = 'https://verify.twilio.com/v2';
export const TWILIO_API_BASE = 'https://api.twilio.com/2010-04-01';

const trimEnv = (v) => (typeof v === 'string' ? v.trim() : '');

/** The Twilio account, sender and Verify service this process holds (values never logged). */
export function twilioCredentials(env = process.env) {
    return {
        accountSid: trimEnv(env.TWILIO_ACCOUNT_SID),
        authToken: trimEnv(env.TWILIO_AUTH_TOKEN),
        fromNumber: trimEnv(env.TWILIO_PHONE_NUMBER),
        verifyServiceSid: trimEnv(env.TWILIO_VERIFY_SERVICE_SID),
        verifyWhatsAppEnabled: trimEnv(env.TWILIO_VERIFY_WHATSAPP_ENABLED).toLowerCase() === 'true',
    };
}

/** True when Twilio Verify can send and check codes. */
export function twilioVerifyConfigured(creds = twilioCredentials()) {
    return Boolean(creds.accountSid && creds.authToken && creds.verifyServiceSid);
}

/** True when this process can text a code from its own Twilio number. */
export function twilioTextConfigured(creds = twilioCredentials()) {
    return Boolean(creds.accountSid && creds.authToken && creds.fromNumber);
}

/**
 * This account's code to this number that is still inside the resend interval,
 * or null. A repeat tap is answered with it instead of sending again (Twilio
 * Verify refuses a burst of sends to one number, and a second text would
 * replace a code the person is already typing). `phoneKey` is the storage
 * key: the bare number for phone verification, `mfa:+1...` for a second-factor
 * code, so neither is ever mistaken for the other.
 */
export async function recentCodeSend(supabase, { userId, phoneKey, label = 'phoneVerification' } = {}) {
    if (!userId || !phoneKey) return null;
    const { data, error } = await supabase
        .from('sms_otp_codes')
        .select('id, created_at')
        .eq('user_id', userId)
        .eq('phone', phoneKey)
        // A code spent on wrong guesses is not one to send anybody back to.
        .lt('attempts', OTP_MAX_ATTEMPTS)
        .gte('created_at', new Date(Date.now() - OTP_RESEND_SECONDS * 1000).toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
    if (error) {
        // Unreadable: the caller carries on to its durable caps, which fail closed.
        console.warn(`[${label}] recent send read failed:`, error.message);
        return null;
    }
    if (!data?.created_at) return null;
    const retryAfter = Math.ceil((Date.parse(data.created_at) + OTP_RESEND_SECONDS * 1000 - Date.now()) / 1000);
    if (retryAfter <= 0) return null;
    return {
        id: data.id,
        retryAfter,
        message: `A Code Was Just Sent. Enter It Below, Or Ask For Another In ${retryAfter} Seconds.`,
    };
}

/** Map Smarter.Poker OTP channel ('sms' | 'call' | 'whatsapp') to a Twilio Verify Channel. */
export function mapChannelToTwilioVerify(channel) {
    if (channel === 'call') return 'call';
    if (channel === 'whatsapp') return 'whatsapp';
    return 'sms';
}

const TOO_MANY_TWILIO_CODES = new Set([60203, 60202, 20429]);
const UNAVAILABLE_TWILIO_CODES = new Set([20003, 20005, 20404, 20008]);

function makeTwilioError(message, { code, status, twilioCode = null } = {}) {
    const err = new Error(message);
    err.provider = 'twilio';
    err.code = code;
    if (status != null) err.status = status;
    if (twilioCode != null) err.twilioCode = twilioCode;
    return err;
}

/**
 * A Twilio error body ({ code, message, status }) as the error the routes
 * read: 'too_many_requests' and 'unauthorized' as words (repeat-tap and
 * service-down handling), every other Twilio code as its number, which
 * describeOtpDeliveryError explains to the player.
 */
function twilioFailure(res, body, fallback) {
    const twilioCode = Number(body?.code) || null;
    let code = twilioCode ?? `http_${res.status}`;
    if (TOO_MANY_TWILIO_CODES.has(twilioCode) || res.status === 429) code = 'too_many_requests';
    else if (UNAVAILABLE_TWILIO_CODES.has(twilioCode) || res.status === 401 || res.status === 403) code = 'unauthorized';
    const msg = body?.message || `${fallback} with HTTP ${res.status}`;
    return makeTwilioError(msg, { code, status: res.status, twilioCode });
}

function basicAuth(creds) {
    return `Basic ${Buffer.from(`${creds.accountSid}:${creds.authToken}`).toString('base64')}`;
}

/** Start a Twilio Verify verification (POST /v2/Services/{sid}/Verifications). */
export async function sendTwilioVerification({
    phone,
    channel = 'sms',
    creds = twilioCredentials(),
    fetchImpl = fetch,
} = {}) {
    if (!twilioVerifyConfigured(creds)) {
        throw makeTwilioError('Twilio Verify is not configured', { code: 'unauthorized', status: 503 });
    }
    const res = await fetchImpl(`${TWILIO_VERIFY_API_BASE}/Services/${encodeURIComponent(creds.verifyServiceSid)}/Verifications`, {
        method: 'POST',
        headers: {
            Authorization: basicAuth(creds),
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ To: phone, Channel: mapChannelToTwilioVerify(channel) }).toString(),
        signal: AbortSignal.timeout(10000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw twilioFailure(res, body, 'Twilio Verify send failed');
    return {
        id: body?.sid || null,
        status: body?.status || 'pending',
        channel: body?.channel || mapChannelToTwilioVerify(channel),
        ...(body?.lookup?.carrier?.type ? { carrierType: body.lookup.carrier.type } : {}),
    };
}

/**
 * Optional fail-open Twilio Lookup v2 line-type intelligence check (VoIP / virtual
 * burner detection for ad-offer abuse prevention). Runs ONLY when
 * TWILIO_CARRIER_LOOKUP_ENABLED=true so standard OTP flows and unit tests pay
 * zero extra latency or cost. Never throws.
 */
export async function lookupPhoneCarrierType({
    phone,
    creds = twilioCredentials(),
    env = process.env,
    fetchImpl = fetch,
} = {}) {
    if (trimEnv(env?.TWILIO_CARRIER_LOOKUP_ENABLED).toLowerCase() !== 'true') return null;
    if (!phone || !creds?.accountSid || !creds?.authToken || typeof fetchImpl !== 'function') return null;
    try {
        const res = await fetchImpl(
            `https://lookups.twilio.com/v2/PhoneNumbers/${encodeURIComponent(phone)}?Fields=line_type_intelligence`,
            {
                method: 'GET',
                headers: { Authorization: basicAuth(creds) },
                signal: AbortSignal.timeout(2500),
            },
        );
        if (!res?.ok) return null;
        const json = await res.json().catch(() => ({}));
        const rawType = json?.line_type_intelligence?.type;
        return typeof rawType === 'string' && rawType.trim() ? rawType.trim().toLowerCase().slice(0, 40) : null;
    } catch {
        return null;
    }
}

/** Check a code against Twilio Verify (POST /v2/Services/{sid}/VerificationCheck). */
export async function checkTwilioVerification({
    phone,
    code,
    creds = twilioCredentials(),
    fetchImpl = fetch,
} = {}) {
    if (!twilioVerifyConfigured(creds)) {
        throw makeTwilioError('Twilio Verify is not configured', { code: 'unauthorized', status: 503 });
    }
    const res = await fetchImpl(`${TWILIO_VERIFY_API_BASE}/Services/${encodeURIComponent(creds.verifyServiceSid)}/VerificationCheck`, {
        method: 'POST',
        headers: {
            Authorization: basicAuth(creds),
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ To: phone, Code: String(code || '').trim() }).toString(),
        signal: AbortSignal.timeout(10000),
    });
    const body = await res.json().catch(() => ({}));
    // 404 / 20404: no pending verification for this number (expired, already
    // approved, or its check attempts used up).
    if (res.status === 404 || Number(body?.code) === 20404) {
        return { id: null, status: 'expired', approved: false, expired: true };
    }
    if (!res.ok) throw twilioFailure(res, body, 'Twilio Verify check failed');
    const status = body?.status || 'pending';
    return {
        id: body?.sid || null,
        status,
        approved: status === 'approved',
        expired: status === 'canceled' || status === 'expired',
    };
}

/**
 * Text a code from the platform's own Twilio number (Messages API). Used for
 * second-factor codes, which are 6 digits (the Verify service sends 4) and go
 * to US mobiles only. Throws with the Twilio code like the Verify helpers.
 */
export async function sendTwilioCodeText({
    phone,
    body,
    statusCallback = null,
    creds = twilioCredentials(),
    fetchImpl = fetch,
} = {}) {
    if (!twilioTextConfigured(creds)) {
        throw makeTwilioError('Twilio is not configured', { code: 'unauthorized', status: 503 });
    }
    const params = new URLSearchParams({ To: phone, From: creds.fromNumber, Body: String(body || '').slice(0, 600) });
    if (statusCallback) params.set('StatusCallback', statusCallback);
    const res = await fetchImpl(`${TWILIO_API_BASE}/Accounts/${encodeURIComponent(creds.accountSid)}/Messages.json`, {
        method: 'POST',
        headers: {
            Authorization: basicAuth(creds),
            'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
        signal: AbortSignal.timeout(15000),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.sid) throw twilioFailure(res, json, 'Twilio message send failed');
    return { id: json.sid, status: json.status || 'queued' };
}
