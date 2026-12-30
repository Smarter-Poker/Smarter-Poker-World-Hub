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
 *   1. a destination outside SMS_ALLOWED_COUNTRIES (see below);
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
 * ALLOWED COUNTRIES. Owner direction 2026-12-24: open verification to the
 * low-risk developed markets (a Czech player could not verify under the
 * earlier 24-country list), and keep every high-risk or developing market
 * off. The list is the US and Canada, the EU, EEA and UK with Switzerland
 * and the European microstates, and the developed Asia-Pacific markets. It
 * is matched by the Twilio account's SMS geo permissions. NANP: the guard
 * reads the region, not the dial code, so a Caribbean +1 number (a classic
 * pumping range) is refused while US and Canadian numbers pass.
 */
import { createHash } from 'node:crypto';
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { COUNTRY_CODES, normalizePhone } from './phoneVerification.mjs';

export const SMS_ALLOWED_COUNTRIES = Object.freeze([
    // North America (US and Canada only; other +1 regions stay off).
    'US', 'CA',
    // European Union.
    'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU',
    'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
    // Rest of Western Europe. GB numbers include the Crown Dependencies' +44
    // ranges (GG, JE, IM).
    'GB', 'GG', 'JE', 'IM', 'CH', 'NO', 'IS', 'LI', 'AD', 'MC', 'SM',
    // Developed Asia-Pacific. Israel stays off: Twilio rates +972 high risk.
    'AU', 'NZ', 'JP', 'KR', 'SG', 'HK', 'TW',
]);

/** Line types a person can receive a code on. VoIP/app numbers are refused. */
export const SMS_ALLOWED_LINE_TYPES = Object.freeze([
    'MOBILE', 'FIXED_LINE_OR_MOBILE', 'FIXED_LINE',
]);

/** Twilio Lookup v2 line_type_intelligence types treated as virtual/app VoIP numbers. */
export const BLOCKED_TWILIO_VOIP_TYPES = Object.freeze([
    'nonfixedvoip',
    'non_fixed_voip',
    'voip',
]);

/**
 * Wholesale VoIP / burner-SMS aggregator carriers that sometimes report
 * line_type='mobile' or null (e.g. Onvoy Spectrum, Iristel/Fongo Canadian VoIP,
 * TextNow, Pinger, Bandwidth, Inteliquent, Telnyx, Plivo).
 */
export const BLOCKED_VOIP_CARRIER_PATTERNS = Object.freeze([
    /\bonvoy\b/i,
    /\btextnow\b/i,
    /\bpinger\b/i,
    /\bgoogle\s*\(grand\s*central\)/i,
    /\bbandwidth\b/i,
    /\binteliquent\b/i,
    /\bneutral\s*tandem\b/i,
    /\bpeerless\b/i,
    /\btelnyx\b/i,
    /\bplivo\b/i,
    /\btwilio\b/i,
    /\biristel\b/i,
    /\bfongo\b/i,
    /\bfibernetics\b/i,
    /\bburner\b/i,
    /\bringcentral\b/i,
    /\bmagicjack\b/i,
    /\booma\b/i,
    /\bvonage\b/i,
    /\btalkatone\b/i,
    /\bdingtone\b/i,
    /\btextfree\b/i,
    /\bsideline\b/i,
    /\bhushed\b/i,
    /\bopenphone\b/i,
    /\bgrasshopper\b/i,
    /\bline2\b/i,
]);

export const VOIP_REFUSAL_MESSAGE =
    'Free bonus chips and tickets require a standard mobile carrier number (Google Voice, TextNow, and VoIP app numbers cannot be used). Please enter your regular cell number to claim instantly.';

export const GEO_MISMATCH_MESSAGE =
    'Phone verification for free promotional bonuses is not available from this network location. Please disable any VPN/proxy or upgrade to $1 VIP to unlock 25 chips + 500 Diamonds immediately.';

export const ABUSE_DENIED_OFFRAMP_MESSAGE =
    'Free signup bonuses are limited to one per person, device, phone number, and household. Upgrade to $1 VIP to unlock 25 chips + 500 Diamonds immediately.';

/**
 * Uniform, non-leaking user-facing message for automated abuse gates so attackers
 * cannot probe which specific detector (email, VPN ASN, geo, device, bot velocity)
 * triggered the block. Internal reason codes are logged server-side only.
 */
export const NON_LEAKING_OFFRAMP_MESSAGE =
    'This account is not eligible for the free promotional bonus under our One-Account-Per-Player policy. You can still unlock Club Arena immediately with the $1 VIP intro offer.';

export function isValidHardwareFingerprintHash(value) {
    return typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
}

/**
 * Curated disposable / burner email domains frequently used by bonus farmers.
 */
export const DISPOSABLE_EMAIL_DOMAINS = Object.freeze(new Set([
    'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'guerrillamail.org',
    'guerrillamail.biz', 'guerrillamail.de', 'guerrillamailblock.com', 'sharklasers.com',
    'grr.la', 'pokemail.net', 'spam4.me', 'yopmail.com', 'yopmail.fr', 'yopmail.net',
    'cool.fr.nf', 'jetable.fr.nf', 'nospam.ze.tc', 'nomail.xl.cx', 'mega.zik.dj',
    'speed.1s.fr', 'courriel.fr.nf', 'moncourrier.fr.nf', 'monemail.fr.nf',
    '10minutemail.com', '10minutemail.net', '10minmail.com', 'minutemail.com',
    'tempmail.com', 'tempmail.net', 'tempmail.org', 'temp-mail.org', 'temp-mail.io',
    'temp-mail.ru', 'tmpmail.org', 'tmpmail.net', 'throwaway.email', 'throwawaymail.com',
    'trashmail.com', 'trashmail.net', 'trashmail.org', 'trashmail.me', 'trashmail.io',
    'dispostable.com', 'maildrop.cc', 'getnada.com', 'nada.email', 'mohmal.com',
    'burnermail.io', 'fakemail.net', 'fakemailgenerator.com', 'dropmail.me',
    'emailondeck.com', 'getairmail.com', 'harakirimail.com', 'inboxbear.com',
    'mailnesia.com', 'mintemail.com', 'mytemp.email', 'nada.ltd', 'spamgourmet.com',
    'tempinbox.com', 'tempmailo.com', 'tempr.email', 'wegwerfmail.de', 'mailcatch.com',
    'mailnull.com', 'spambox.us', 'incognitomail.org', 'crazymailing.com',
]));

/**
 * Canonicalize an email address for duplicate-identity detection:
 * - lowercases & trims
 * - resolves googlemail.com -> gmail.com
 * - strips +subaddress tags on all providers
 * - strips dots in local-part for Gmail/Googlemail
 */
export function canonicalizeEmail(email) {
    if (typeof email !== 'string') return null;
    const cleaned = email.trim().toLowerCase();
    const at = cleaned.indexOf('@');
    if (at <= 0 || at === cleaned.length - 1) return null;
    let local = cleaned.slice(0, at);
    let domain = cleaned.slice(at + 1);
    if (!domain || !domain.includes('.')) return null;
    if (domain === 'googlemail.com') domain = 'gmail.com';
    const plus = local.indexOf('+');
    if (plus > 0) local = local.slice(0, plus);
    if (domain === 'gmail.com') {
        local = local.replace(/\./g, '');
    }
    if (!local) return null;
    return `${local}@${domain}`;
}

export function canonicalEmailHash(email) {
    const canon = canonicalizeEmail(email);
    if (!canon) return null;
    return createHash('sha256').update(`signup-email:${canon}`).digest('hex');
}

export function isDisposableEmailDomain(email) {
    if (typeof email !== 'string') return false;
    const cleaned = email.trim().toLowerCase();
    const at = cleaned.lastIndexOf('@');
    if (at <= 0 || at === cleaned.length - 1) return false;
    const domain = cleaned.slice(at + 1);
    if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
    // Also match subdomains of listed burner providers (e.g. x.mailinator.com).
    for (const d of DISPOSABLE_EMAIL_DOMAINS) {
        if (domain.endsWith(`.${d}`)) return true;
    }
    return false;
}

/**
 * High-abuse datacenter / cloud VPS / commercial VPN ASNs frequently used to
 * spoof US IPs on free-bonus farms. Real residential/cellular players are on
 * consumer ISP/mobile ASNs and pass cleanly.
 */
export const BLOCKED_DATACENTER_VPN_ASNS = Object.freeze(new Set([
    '14061',  // DigitalOcean
    '63949',  // Linode / Akamai Cloud
    '20473',  // Vultr / Choopa
    '9009',   // M247 (NordVPN / Surfshark / ExpressVPN exit nodes)
    '16276',  // OVHcloud
    '24940',  // Hetzner Online
    '60781',  // Leaseweb
    '212238', // Datacamp / PacketHub (NordVPN / commercial VPNs)
    '60068',  // Datacamp Limited
    '16509',  // Amazon AWS
    '14618',  // Amazon AWS
    '15169',  // Google Cloud (non-Fi datacenter)
    '396982', // Google Cloud
    '8075',   // Microsoft Azure
    '39351',  // 31173 Services (Mullvad VPN)
    '209103', // ProtonVPN / Proton AG
    '51167',  // Contabo
    '31898',  // Oracle Cloud
    '12876',  // Scaleway
    '45102',  // Alibaba Cloud
    '132203', // Tencent Cloud
    '36352',  // ColoCrossing
    '46562',  // Performive / Total Server Solutions
    '29802',  // HVC-AS / Hive
    '62563',  // GTHost
]));

export function checkDatacenterOrVpnAsn(headers) {
    const rawAsn = headers?.['x-vercel-ip-as-number']
        || headers?.['X-Vercel-IP-AS-Number']
        || headers?.['cf-ipasn']
        || '';
    const asn = String(rawAsn).trim().replace(/^AS/i, '');
    if (!/^\d{1,10}$/.test(asn)) {
        return { ok: true, skipped: 'no_asn_header' };
    }
    if (BLOCKED_DATACENTER_VPN_ASNS.has(asn)) {
        return {
            ok: false,
            status: 403,
            reason: 'datacenter_vpn_asn',
            asn,
            error: NON_LEAKING_OFFRAMP_MESSAGE,
        };
    }
    return { ok: true, asn };
}

export const HEADLESS_BOT_UA_PATTERNS = Object.freeze([
    /headlesschrome/i,
    /\bpuppeteer\b/i,
    /\bplaywright\b/i,
    /\bphantomjs\b/i,
    /\bselenium\b/i,
    /\bwebdriver\b/i,
    /^curl\//i,
    /^python-requests\//i,
    /^python-urllib/i,
    /^go-http-client\//i,
    /^axios\//i,
    /^node-fetch\//i,
    /^undici\b/i,
]);

export function checkBotVelocityAndAgent(headers, profileCreatedAt, nowMs = Date.now()) {
    const ua = String(headers?.['user-agent'] || headers?.['User-Agent'] || '').trim();
    if (ua && HEADLESS_BOT_UA_PATTERNS.some((re) => re.test(ua))) {
        return {
            ok: false,
            status: 403,
            reason: 'headless_bot_ua',
            error: NON_LEAKING_OFFRAMP_MESSAGE,
        };
    }
    if (profileCreatedAt) {
        const createdMs = typeof profileCreatedAt === 'number'
            ? profileCreatedAt
            : Date.parse(String(profileCreatedAt));
        if (Number.isFinite(createdMs) && nowMs - createdMs >= 0 && nowMs - createdMs < 2000 && !ua) {
            return {
                ok: false,
                status: 403,
                reason: 'bot_signup_velocity',
                error: NON_LEAKING_OFFRAMP_MESSAGE,
            };
        }
    }
    return { ok: true };
}

/**
 * Zero-cost geo-country mismatch gate (2026-12-29):
 * Uses Vercel's edge `x-vercel-ip-country` header to block high-risk / non-allowed
 * countries (e.g. Indonesian bonus farms using +1 Canadian/US VoIP numbers) BEFORE
 * spending Twilio Lookup or Twilio Verify SMS credits.
 * Legitimate US/CA/EU/UK/APAC travelers stay unaffected because all SMS_ALLOWED_COUNTRIES pass.
 */
export function checkGeoCountryMismatch(headers, phoneCountry) {
    const rawIpCountry = headers?.['x-vercel-ip-country'] || headers?.['X-Vercel-IP-Country'] || '';
    const ipCountry = String(rawIpCountry).trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(ipCountry)) {
        return { ok: true, skipped: 'no_geo_header' };
    }
    if (!SMS_ALLOWED_COUNTRIES.includes(ipCountry)) {
        return {
            ok: false,
            status: 400,
            reason: 'geo_country_mismatch',
            ipCountry,
            phoneCountry: phoneCountry || null,
            error: GEO_MISMATCH_MESSAGE,
        };
    }
    return { ok: true, ipCountry, phoneCountry: phoneCountry || null };
}

export function isBlockedVoipLineType(lineType) {
    if (typeof lineType !== 'string') return false;
    const normalized = lineType.trim().toLowerCase().replace(/[\s-]+/g, '');
    return BLOCKED_TWILIO_VOIP_TYPES.includes(normalized);
}

export function isBlockedVoipCarrier(carrierName) {
    if (typeof carrierName !== 'string' || !carrierName.trim()) return false;
    return BLOCKED_VOIP_CARRIER_PATTERNS.some((re) => re.test(carrierName));
}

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
    // Another spelling of a real phone is not a second phone.
    if (parsed.number !== e164) return { ok: false, reason: 'invalid' };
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

/**
 * THE ONE ANSWER TO "WHAT NUMBER IS THIS?" (2026-12-25). What a person typed,
 * with the country they picked, as the single E.164 spelling of that phone.
 * send-otp and verify-otp both store and compare this and nothing else: rules
 * of thumb refused Italian mobiles in 391 to 393 (39 read as the country code)
 * and Hungary's 06 prefix, and let +4407911... and +447911..., one phone, count
 * as two, so one phone could verify two accounts. A number that is not valid
 * comes back unparsed for checkSmsDestination to refuse in words.
 */
export function resolvePhone(raw, dialCode = '+1') {
    const text = String(raw ?? '').trim().replace(/^00(?=[1-9])/, '+');
    const picked = COUNTRY_CODES.find((entry) => entry.code === dialCode) || (dialCode === 'other' ? null : COUNTRY_CODES[0]);
    const digits = text.replace(/\D/g, '');
    const attempts = text.startsWith('+')
        ? [[text]]
        : [
            // As people there write it, in each country the menu row covers...
            ...(picked?.regions || []).map((region) => [text, region]),
            // ...then with the country code typed but no plus.
            ...(!picked || digits.startsWith(picked.code.slice(1)) ? [[`+${digits}`]] : []),
        ];
    // A reading that is a mobile wins: 49 1512 3456789 is also a valid German landline.
    let valid = null;
    for (const [value, region] of attempts) {
        try {
            let parsed = parsePhoneNumberFromString(value, region);
            // To a fixed point: Luxembourg carrier prefixes come off one reading at a time.
            for (let again = parsed && parsePhoneNumberFromString(parsed.number); again && again.number !== parsed.number; again = parsePhoneNumberFromString(parsed.number)) parsed = again;
            if (!parsed?.isValid() || (region && `+${parsed.countryCallingCode}` !== picked.code)) continue;
            if (/MOBILE/.test(parsed.getType() || '')) return parsed.number;
            valid ||= parsed.number;
        } catch { /* not a number in this reading */ }
    }
    return valid || normalizePhone(raw, dialCode);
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
 * Check Twilio Lookup v2 Line Type Intelligence (cached in public.phone_line_type_cache)
 * to block virtual/app VoIP numbers (TextNow, Google Voice, Bandwidth, etc.) on phone verification.
 * Fails open on transient lookup/cache errors so real mobile carrier users are never locked out.
 */
export async function checkTwilioVoipLineType(supabase, phone, { creds = null, fetchImpl = globalThis.fetch } = {}) {
    if (typeof phone !== 'string' || !/^\+[1-9]\d{6,14}$/.test(phone)) {
        return { ok: true, skipped: 'invalid_e164' };
    }
    const phoneHash = createHash('sha256').update(phone).digest('hex');

    // 1. Check durable cache first (pay Twilio Lookup at most once per number).
    if (supabase?.from) {
        try {
            const { data: cached, error: cacheErr } = await supabase
                .from('phone_line_type_cache')
                .select('line_type, carrier_name, is_voip')
                .eq('phone_hash', phoneHash)
                .maybeSingle();
            if (!cacheErr && cached) {
                if (cached.is_voip || isBlockedVoipLineType(cached.line_type) || isBlockedVoipCarrier(cached.carrier_name)) {
                    return {
                        ok: false,
                        status: 400,
                        reason: 'voip_not_allowed',
                        error: VOIP_REFUSAL_MESSAGE,
                        lineType: cached.line_type || 'voip',
                        carrierName: cached.carrier_name || null,
                        cached: true,
                    };
                }
                return {
                    ok: true,
                    lineType: cached.line_type || null,
                    carrierName: cached.carrier_name || null,
                    cached: true,
                };
            }
        } catch (err) {
            console.warn('[smsSendGuard] phone_line_type_cache read failed (continuing):', err?.message || err);
        }
    }

    // 2. Call Twilio Lookup v2 when credentials are present.
    if (!creds?.accountSid || !creds?.authToken || typeof fetchImpl !== 'function') {
        return { ok: true, skipped: 'lookup_unconfigured' };
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 3500) : null;
    try {
        const url = `https://lookups.twilio.com/v2/PhoneNumbers/${encodeURIComponent(phone)}?Fields=line_type_intelligence`;
        const auth = Buffer.from(`${creds.accountSid}:${creds.authToken}`).toString('base64');
        const resp = await fetchImpl(url, {
            method: 'GET',
            headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
            ...(controller ? { signal: controller.signal } : {}),
        });
        if (!resp.ok) {
            console.warn(`[smsSendGuard] Twilio Lookup v2 returned HTTP ${resp.status}; failing open`);
            return { ok: true, skipped: `http_${resp.status}` };
        }
        const payload = await resp.json();
        const lti = payload?.line_type_intelligence || {};
        const lineType = typeof lti.type === 'string' ? lti.type : null;
        const carrierName = typeof lti.carrier_name === 'string' ? lti.carrier_name : null;
        const isVoip = isBlockedVoipLineType(lineType) || isBlockedVoipCarrier(carrierName);

        if (supabase?.from && (lineType || carrierName)) {
            try {
                await supabase.from('phone_line_type_cache').upsert(
                    {
                        phone_hash: phoneHash,
                        line_type: lineType || (isVoip ? 'voip' : 'unknown'),
                        carrier_name: carrierName,
                        is_voip: isVoip,
                        checked_at: new Date().toISOString(),
                    },
                    { onConflict: 'phone_hash' }
                );
            } catch (writeErr) {
                console.warn('[smsSendGuard] phone_line_type_cache write failed:', writeErr?.message || writeErr);
            }
        }

        if (isVoip) {
            return {
                ok: false,
                status: 400,
                reason: 'voip_not_allowed',
                error: VOIP_REFUSAL_MESSAGE,
                lineType: lineType || 'voip',
                carrierName,
                cached: false,
            };
        }

        // Canadian/NANP burner-block fallback: when Twilio LTI returns no lineType
        // (e.g. Canadian VoIP blocks like +1226774xxxx), block if >=2 other accounts
        // already verified numbers from the exact same 7-digit +1NPANXX prefix in 14d.
        if (!lineType && supabase?.from && /^\+1\d{10}$/.test(phone)) {
            const prefix = phone.slice(0, 8); // +1NPANXX
            const sinceIso = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000).toISOString();
            try {
                const { count: prefixCount, error: prefixErr } = await supabase
                    .from('profiles')
                    .select('id', { count: 'exact', head: true })
                    .eq('phone_verified', true)
                    .like('phone', `${prefix}%`)
                    .gte('created_at', sinceIso);
                if (!prefixErr && typeof prefixCount === 'number' && prefixCount >= 2) {
                    return {
                        ok: false,
                        status: 400,
                        reason: 'voip_prefix_burst',
                        error: VOIP_REFUSAL_MESSAGE,
                        lineType: 'voip_prefix_burst',
                        carrierName: carrierName || null,
                        cached: false,
                    };
                }
            } catch (prefixCheckErr) {
                console.warn('[smsSendGuard] NANP prefix burst check failed:', prefixCheckErr?.message || prefixCheckErr);
            }
        }

        return { ok: true, lineType, carrierName, cached: false };
    } catch (err) {
        console.warn('[smsSendGuard] Twilio Lookup v2 error (failing open):', err?.message || err);
        return { ok: true, skipped: 'lookup_error' };
    } finally {
        if (timer) clearTimeout(timer);
    }
}
