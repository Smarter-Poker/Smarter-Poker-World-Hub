/**
 * SHADOW-MODE ANTI-ABUSE FRAMEWORK, COMPOUND hw_fp + /24 SUBNET RULE,
 * DEVICE SIGHTING RECORDER, AND POST-OTP ACCOUNT RECOVERY HINTS (2026-12-31)
 *
 * Security & operational invariants:
 *   1. Heuristic / non-unique browser traits (such as `hw_fp`, which collides
 *      across identical iPhone models on iOS Safari in the same timezone) MUST
 *      NEVER be registered in `'enforce'` mode as standalone rules. Every
 *      heuristic or compound browser-signal rule starts in `'shadow'` mode.
 *   2. `ALLOWED_SMS_OTP_OUTCOMES` mirrors live Postgres constraint
 *      `sms_otp_send_log_outcome_check` so an outcome string that violates the
 *      check constraint can never be inserted into `public.sms_otp_send_log`.
 *   3. Client IP extraction strips non-public addresses (`'node'`, `127.0.0.1`,
 *      `::1`, RFC1918, CGNAT, link-local, empty) so `anti_cheat_device_sightings`
 *      and `/24` or `/48` subnet hashes only ever use real public client IPs.
 *   4. Post-OTP duplicate-phone owner hints (`PHONE_BOUND_TO_EXISTING_ACCOUNT`)
 *      are computed ONLY after OTP verification proves real-time possession of
 *      the phone number, never in `send-otp.js`.
 */
import { createHash } from 'node:crypto';

/**
 * Exact set of outcomes permitted by live Postgres check constraint
 * `public.sms_otp_send_log` -> `sms_otp_send_log_outcome_check`.
 */
export const ALLOWED_SMS_OTP_OUTCOMES = Object.freeze([
    'sent',
    'failed',
    'rate_limited',
    'voip_blocked',
    'abuse_denied',
    'disposable_email',
    'duplicate_canonical_email',
    'duplicate_email',
    'duplicate_phone',
    'bot_velocity',
    'headless_bot_ua',
    'bot_signup_velocity',
    'datacenter_vpn_asn',
    'geo_blocked',
    'geo_country_mismatch',
    'review_denied',
]);

const ALLOWED_SMS_OTP_OUTCOME_SET = new Set(ALLOWED_SMS_OTP_OUTCOMES);

export function isAllowedSmsOtpOutcome(outcome) {
    return typeof outcome === 'string' && ALLOWED_SMS_OTP_OUTCOME_SET.has(outcome);
}

export const UNIQUE_IDENTIFIER_KINDS = Object.freeze(new Set([
    'phone',
    'canonical_email',
    'persistent_device_id',
    'exact_ip',
    'two_hop_ring',
]));

export const NON_UNIQUE_BROWSER_TRAITS = Object.freeze(new Set([
    'hw_fp',
    'hw_fp_subnet24',
    'screen_resolution',
    'webgl_renderer',
    'timezone',
    'user_agent',
    'platform',
]));

/**
 * Hard invariant guard: throws whenever a non-unique or heuristic browser trait
 * (such as standalone `hw_fp`) is registered in `'enforce'` mode.
 */
export function assertStandaloneRuleUsesUniqueIdentifier(rule) {
    if (!rule || typeof rule !== 'object') {
        throw new Error('Anti-abuse rule definition must be an object');
    }
    const name = String(rule.name || '').trim();
    if (!name) {
        throw new Error('Anti-abuse rule definition requires a non-empty name');
    }
    const mode = String(rule.mode || '').trim();
    if (mode !== 'shadow' && mode !== 'enforce') {
        throw new Error(`Anti-abuse rule "${name}" must specify mode "shadow" or "enforce"`);
    }
    const kind = String(rule.identifierKind || '').trim();
    const identifiers = Array.isArray(rule.identifiers) ? rule.identifiers.map((x) => String(x || '').trim()).filter(Boolean) : [];
    const isHeuristic = rule.isUniqueIdentifier === false || rule.heuristic === true;
    const isStandaloneNonUnique =
        NON_UNIQUE_BROWSER_TRAITS.has(kind)
        || (identifiers.length === 1 && NON_UNIQUE_BROWSER_TRAITS.has(identifiers[0]))
        || (rule.standalone !== false && (!UNIQUE_IDENTIFIER_KINDS.has(kind) || isHeuristic));

    if (mode === 'enforce' && (isHeuristic || isStandaloneNonUnique || kind === 'hw_fp')) {
        throw new Error(
            `Invariant violation: non-unique browser trait rule "${name}" (${kind || 'heuristic'}) cannot run in "enforce" mode; heuristic rules must run in "shadow" mode`
        );
    }
    return true;
}

export function defineAntiAbuseRuleRegistry(rules) {
    if (!rules || typeof rules !== 'object') {
        throw new Error('Anti-abuse rule registry requires an object map');
    }
    const frozenEntries = {};
    for (const [key, rawRule] of Object.entries(rules)) {
        const normalized = Object.freeze({
            name: key,
            ...rawRule,
        });
        assertStandaloneRuleUsesUniqueIdentifier(normalized);
        frozenEntries[key] = normalized;
    }
    return Object.freeze(frozenEntries);
}

/**
 * Canonical rule mode registry. Every heuristic / non-unique rule starts in
 * `'shadow'` mode and is validated by `assertStandaloneRuleUsesUniqueIdentifier`.
 */
export const ANTI_ABUSE_RULE_MODES = defineAntiAbuseRuleRegistry({
    hw_fp_standalone: {
        mode: 'shadow',
        identifierKind: 'hw_fp',
        identifiers: ['hw_fp'],
        standalone: true,
        isUniqueIdentifier: false,
        heuristic: true,
    },
    hw_fp_subnet24: {
        mode: 'shadow',
        identifierKind: 'hw_fp_subnet24',
        identifiers: ['hw_fp', 'ip_subnet'],
        standalone: false,
        isUniqueIdentifier: false,
        heuristic: true,
    },
});

const HW_FP_HEX_RE = /^[0-9a-f]{64}$/;
const DEVICE_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidDeviceSightingUuid(raw) {
    return typeof raw === 'string' && DEVICE_UUID_RE.test(raw.trim());
}

function parseIpv4Octets(ip) {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip);
    if (!m) return null;
    const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
    if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
    return octets;
}

function isPublicIpv4Octets(octets) {
    if (!octets || octets.length !== 4) return false;
    const [a, b, c] = octets;
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 169 && b === 254) return false; // link-local
    if (a === 172 && b >= 16 && b <= 31) return false; // RFC1918
    if (a === 192 && b === 168) return false; // RFC1918
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT RFC6598
    if (a === 192 && b === 0 && (c === 0 || c === 2)) return false; // IETF / TEST-NET-1
    if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
    if (a === 198 && b === 51 && c === 100) return false; // TEST-NET-2
    if (a === 203 && b === 0 && c === 113) return false; // TEST-NET-3
    if (a >= 224) return false; // multicast / reserved
    return true;
}

function expandIpv6Groups(raw) {
    if (typeof raw !== 'string') return null;
    let addr = raw.trim().toLowerCase();
    const zoneIdx = addr.indexOf('%');
    if (zoneIdx >= 0) addr = addr.slice(0, zoneIdx);
    if (!addr || !addr.includes(':') || /[^0-9a-f:.]/.test(addr)) return null;

    // Handle embedded IPv4 suffix (e.g. ::ffff:76.38.140.6)
    if (addr.includes('.')) {
        const lastColon = addr.lastIndexOf(':');
        if (lastColon < 0) return null;
        const v4Octets = parseIpv4Octets(addr.slice(lastColon + 1));
        if (!v4Octets) return null;
        const hi = ((v4Octets[0] << 8) | v4Octets[1]).toString(16);
        const lo = ((v4Octets[2] << 8) | v4Octets[3]).toString(16);
        addr = `${addr.slice(0, lastColon)}:${hi}:${lo}`;
    }

    const doubleColonParts = addr.split('::');
    if (doubleColonParts.length > 2) return null;

    const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
    const right = doubleColonParts.length === 2 && doubleColonParts[1]
        ? doubleColonParts[1].split(':')
        : [];

    if (doubleColonParts.length === 1 && left.length !== 8) return null;
    if (doubleColonParts.length === 2 && left.length + right.length >= 8) return null;

    const missing = 8 - (left.length + right.length);
    const groups = [
        ...left,
        ...(doubleColonParts.length === 2 ? Array(missing).fill('0') : []),
        ...right,
    ];
    if (groups.length !== 8) return null;
    const normalized = [];
    for (const g of groups) {
        if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
        normalized.push(g.padStart(4, '0'));
    }
    return normalized;
}

function isPublicIpv6Groups(groups) {
    if (!groups || groups.length !== 8) return false;
    const allZero = groups.every((g) => g === '0000');
    if (allZero) return false; // ::
    const isLoopback = groups.slice(0, 7).every((g) => g === '0000') && groups[7] === '0001';
    if (isLoopback) return false; // ::1
    const first = parseInt(groups[0], 16);
    if ((first & 0xfe00) === 0xfc00) return false; // fc00::/7 ULA
    if ((first & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
    if ((first & 0xff00) === 0xff00) return false; // ff00::/8 multicast
    if (groups[0] === '2001' && groups[1] === '0db8') return false; // documentation
    return true;
}

function normalizeCandidatePublicIp(rawCandidate) {
    if (typeof rawCandidate !== 'string') return null;
    let token = rawCandidate.trim();
    if (!token) return null;
    // Strip surrounding quotes or brackets (e.g. "[2001:db8::1]:443" or IPv4:port)
    if (token.startsWith('"') && token.endsWith('"') && token.length > 2) {
        token = token.slice(1, -1).trim();
    }
    if (token.startsWith('[')) {
        const close = token.indexOf(']');
        if (close > 1) token = token.slice(1, close);
    } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(token)) {
        token = token.slice(0, token.lastIndexOf(':'));
    }
    const lower = token.toLowerCase();
    if (!lower || lower === 'node' || lower === 'unknown' || lower === 'localhost' || lower === 'null' || lower === 'undefined') {
        return null;
    }
    if (lower.startsWith('::ffff:')) {
        const mappedV4 = lower.slice(7);
        const octets = parseIpv4Octets(mappedV4);
        if (octets && isPublicIpv4Octets(octets)) {
            return octets.join('.');
        }
        return null;
    }
    const v4 = parseIpv4Octets(lower);
    if (v4) {
        return isPublicIpv4Octets(v4) ? v4.join('.') : null;
    }
    const v6 = expandIpv6Groups(lower);
    if (v6) {
        return isPublicIpv6Groups(v6) ? v6.join(':') : null;
    }
    return null;
}

/**
 * Extract the real public client IP from `x-real-ip` or the first public entry
 * in `x-forwarded-for` (falling back to `remoteAddress` only if public).
 * Never returns `'node'`, `127.0.0.1`, `::1`, private RFC1918 IPs, or empty strings.
 */
export function extractPublicClientIp(headers = {}, fallbackRemoteAddress = '') {
    const realIpHeader = headers?.['x-real-ip'] ?? headers?.['X-Real-IP'];
    if (typeof realIpHeader === 'string' && realIpHeader.trim()) {
        const parsedReal = normalizeCandidatePublicIp(realIpHeader);
        if (parsedReal) return parsedReal;
    }
    const fwdHeader = headers?.['x-forwarded-for'] ?? headers?.['X-Forwarded-For'];
    const fwdList = Array.isArray(fwdHeader) ? fwdHeader.join(',') : (typeof fwdHeader === 'string' ? fwdHeader : '');
    if (fwdList) {
        for (const part of fwdList.split(',')) {
            const parsedFwd = normalizeCandidatePublicIp(part);
            if (parsedFwd) return parsedFwd;
        }
    }
    if (typeof fallbackRemoteAddress === 'string' && fallbackRemoteAddress.trim()) {
        const parsedRemote = normalizeCandidatePublicIp(fallbackRemoteAddress);
        if (parsedRemote) return parsedRemote;
    }
    return null;
}

/**
 * Extract a canonical public IPv4 `/24` (`a.b.c.0/24`) or IPv6 `/48`
 * (`xxxx:xxxx:xxxx::/48`) subnet prefix from a raw IP string or request headers.
 */
export function extractIpSubnetPrefix(ipOrHeaders, fallbackRemoteAddress = '') {
    const ip = typeof ipOrHeaders === 'string'
        ? normalizeCandidatePublicIp(ipOrHeaders)
        : extractPublicClientIp(ipOrHeaders || {}, fallbackRemoteAddress);
    if (!ip) return null;
    const v4 = parseIpv4Octets(ip);
    if (v4 && isPublicIpv4Octets(v4)) {
        return `${v4[0]}.${v4[1]}.${v4[2]}.0/24`;
    }
    const v6 = expandIpv6Groups(ip);
    if (v6 && isPublicIpv6Groups(v6)) {
        return `${v6[0]}:${v6[1]}:${v6[2]}::/48`;
    }
    return null;
}

export function isValidPublicSubnetPrefix(subnetPrefix) {
    if (typeof subnetPrefix !== 'string') return false;
    const trimmed = subnetPrefix.trim().toLowerCase();
    if (!trimmed) return false;
    const v4Cidr = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.0\/24$/.exec(trimmed);
    if (v4Cidr) {
        const octets = [Number(v4Cidr[1]), Number(v4Cidr[2]), Number(v4Cidr[3]), 1];
        return !octets.some((n) => n < 0 || n > 255) && isPublicIpv4Octets(octets);
    }
    const v4Short = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(trimmed);
    if (v4Short) {
        const octets = [Number(v4Short[1]), Number(v4Short[2]), Number(v4Short[3]), 1];
        return !octets.some((n) => n < 0 || n > 255) && isPublicIpv4Octets(octets);
    }
    const v6Cidr = /^([0-9a-f]{1,4}):([0-9a-f]{1,4}):([0-9a-f]{1,4})::\/48$/.exec(trimmed);
    if (v6Cidr) {
        const groups = [
            v6Cidr[1].padStart(4, '0'),
            v6Cidr[2].padStart(4, '0'),
            v6Cidr[3].padStart(4, '0'),
            '0000', '0000', '0000', '0000', '0001',
        ];
        return isPublicIpv6Groups(groups);
    }
    return false;
}

/**
 * Extract a genuine browser User-Agent string, returning `null` for synthetic
 * runtime placeholders like `'node'`, `'undici'`, or empty headers.
 */
export function extractBrowserUserAgent(headers = {}) {
    const raw = headers?.['user-agent'] ?? headers?.['User-Agent'];
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    if (lower === 'node' || lower === 'undici' || lower === 'unknown' || lower === 'null') {
        return null;
    }
    return trimmed.slice(0, 512);
}

/**
 * Compute deterministic compound key:
 *   `SHA-256('hwfp-subnet24:' + hwFp + '|' + subnetPrefix)`
 * ONLY when BOTH a valid 64-hex `hwFp` and a valid public `subnetPrefix` are present.
 */
export function computeCompoundHwFpSubnetHash(hwFp, subnetPrefix) {
    if (typeof hwFp !== 'string') return null;
    const cleanHwFp = hwFp.trim().toLowerCase();
    if (!HW_FP_HEX_RE.test(cleanHwFp)) return null;
    if (!isValidPublicSubnetPrefix(subnetPrefix)) return null;
    const cleanPrefix = subnetPrefix.trim().toLowerCase();
    return createHash('sha256')
        .update(`hwfp-subnet24:${cleanHwFp}|${cleanPrefix}`)
        .digest('hex');
}

/**
 * Pure shadow-mode evaluator for `hw_fp_subnet24`. Never blocks (`blocked: false`)
 * while `ANTI_ABUSE_RULE_MODES.hw_fp_subnet24.mode === 'shadow'`.
 */
export function evaluateCompoundHwFpSubnetShadow({
    hwFp,
    headers = {},
    remoteAddress = '',
    seenCompoundHashes = null,
} = {}) {
    const rule = ANTI_ABUSE_RULE_MODES.hw_fp_subnet24;
    assertStandaloneRuleUsesUniqueIdentifier(rule);
    const subnetPrefix = extractIpSubnetPrefix(headers, remoteAddress);
    const compoundHash = computeCompoundHwFpSubnetHash(hwFp, subnetPrefix);
    const shadowCollision = Boolean(
        compoundHash
        && seenCompoundHashes
        && typeof seenCompoundHashes.has === 'function'
        && seenCompoundHashes.has(compoundHash)
    );
    return {
        ruleName: rule.name,
        mode: rule.mode,
        blocked: false,
        shadowCollision,
        compoundHash,
        subnetPrefix,
    };
}

/**
 * Best-effort shadow telemetry recorder:
 *   1. Validates `sms_otp_send_log` outcome against `ALLOWED_SMS_OTP_OUTCOMES`
 *      so an unallowed `'shadow_*'` outcome NEVER violates `sms_otp_send_log_outcome_check`.
 *   2. Non-blockingly stamps `hw_fp_subnet_hash` (and shadow evaluation metadata)
 *      onto `auth.users.raw_app_meta_data` via `supabase.auth.admin.updateUserById`
 *      so Postgres anti-abuse diagnostics have the compound hash without blocking OTP delivery.
 */
export async function recordShadowEvaluation(
    supabase,
    {
        userId,
        ruleName = 'hw_fp_subnet24',
        compoundHash = null,
        subnetPrefix = null,
        hwFp = null,
        metadata = null,
        prevAppMeta = null,
    } = {}
) {
    const cleanRule = String(ruleName || 'hw_fp_subnet24').trim();
    const candidateOutcome = `shadow_${cleanRule}`;
    let loggedToSendLog = false;
    let stampedAppMetadata = false;

    if (supabase?.from && userId && isAllowedSmsOtpOutcome(candidateOutcome)) {
        try {
            const { error } = await supabase.from('sms_otp_send_log').insert({
                purpose: 'phone_verify',
                user_id: userId,
                outcome: candidateOutcome,
                provider_error_code: null,
                twilio_sid: null,
            });
            if (!error) loggedToSendLog = true;
        } catch {
            /* best-effort shadow log */
        }
    }

    if (supabase?.auth?.admin && userId && compoundHash) {
        try {
            let baseMeta = prevAppMeta && typeof prevAppMeta === 'object' ? prevAppMeta : null;
            if (!baseMeta && typeof supabase.auth.admin.getUserById === 'function') {
                const { data: authRec } = await supabase.auth.admin.getUserById(userId);
                baseMeta = authRec?.user?.app_metadata || {};
            }
            const currentMeta = baseMeta || {};
            if (currentMeta.hw_fp_subnet_hash !== compoundHash) {
                const nextMeta = {
                    ...currentMeta,
                    ...(hwFp ? { hw_fp: hwFp } : {}),
                    hw_fp_subnet_hash: compoundHash,
                    hw_fp_shadow_rule: cleanRule,
                    ...(metadata && typeof metadata === 'object' ? { hw_fp_shadow_meta: metadata } : {}),
                };
                void subnetPrefix;
                const { error: updErr } = await supabase.auth.admin.updateUserById(userId, {
                    app_metadata: nextMeta,
                });
                if (!updErr) stampedAppMetadata = true;
            }
        } catch {
            /* non-blocking shadow metadata stamp */
        }
    }

    return {
        mode: 'shadow',
        blocked: false,
        ruleName: cleanRule,
        compoundHash,
        subnetPrefix,
        loggedToSendLog,
        stampedAppMetadata,
    };
}

/**
 * Best-effort upsert into `public.anti_cheat_device_sightings` on conflict
 * `(user_id, device_id, ip)` BEFORE phone verification mutates `profiles` or
 * invokes `fn_ca_signup_bonus`, so World Hub phone verifiers never stall on
 * `device_sighting_required`.
 */
export async function recordDeviceSightingBeforeVerification(
    supabase,
    { userId, deviceId, headers = {}, remoteAddress = '' } = {}
) {
    if (!supabase?.from || !userId) {
        return { recorded: false, reason: 'missing_client_or_user' };
    }
    if (!isValidDeviceSightingUuid(deviceId)) {
        return { recorded: false, reason: 'invalid_device_id' };
    }
    const cleanDeviceId = deviceId.trim().toLowerCase();
    const clientIp = extractPublicClientIp(headers, remoteAddress);
    if (!clientIp) {
        return { recorded: false, reason: 'non_public_or_missing_ip' };
    }
    const userAgent = extractBrowserUserAgent(headers);
    const nowIso = new Date().toISOString();

    try {
        let firstSeen = nowIso;
        let nextHits = 1;
        try {
            const { data: existing } = await supabase
                .from('anti_cheat_device_sightings')
                .select('first_seen, hits')
                .eq('user_id', userId)
                .eq('device_id', cleanDeviceId)
                .eq('ip', clientIp)
                .maybeSingle();
            if (existing?.first_seen) firstSeen = existing.first_seen;
            if (Number(existing?.hits) > 0) nextHits = Number(existing.hits) + 1;
        } catch {
            /* proceed with fresh upsert values */
        }

        const { error: upsertError } = await supabase
            .from('anti_cheat_device_sightings')
            .upsert(
                {
                    user_id: userId,
                    device_id: cleanDeviceId,
                    ip: clientIp,
                    user_agent: userAgent,
                    first_seen: firstSeen,
                    last_seen: nowIso,
                    hits: nextHits,
                },
                { onConflict: 'user_id,device_id,ip' }
            );
        if (upsertError) {
            console.warn('[verify-otp] anti_cheat_device_sightings upsert failed (non-blocking):', upsertError.message);
            return { recorded: false, reason: 'db_error' };
        }
        return { recorded: true, deviceId: cleanDeviceId, ip: clientIp };
    } catch (err) {
        console.warn('[verify-otp] anti_cheat_device_sightings upsert threw (non-blocking):', err?.message || err);
        return { recorded: false, reason: 'exception' };
    }
}

/**
 * Matches Postgres `encode(extensions.digest('signup-phone:' || substr(p.phone, 2), 'sha256'), 'hex')`
 * used in `public.arena_phone_bindings` and `public.ca_signup_promo_verified_phones`.
 */
export function computeSignupPhoneBindingHash(cleanPhone) {
    if (typeof cleanPhone !== 'string') return null;
    const digits = cleanPhone.trim().replace(/^\+/, '').replace(/\D/g, '');
    if (digits.length < 7) return null;
    return createHash('sha256').update(`signup-phone:${digits}`).digest('hex');
}

export function maskRecoveryEmail(rawEmail) {
    if (typeof rawEmail !== 'string') return null;
    const clean = rawEmail.trim().toLowerCase();
    const at = clean.indexOf('@');
    if (at <= 0 || at === clean.length - 1) return null;
    const local = clean.slice(0, at);
    const domain = clean.slice(at + 1);
    if (!domain.includes('.')) return null;
    if (local.length >= 3) {
        return `${local[0]}***${local[local.length - 1]}@${domain}`;
    }
    return `${local[0]}***@${domain}`;
}

export function formatRecoveryHandle(rawUsername) {
    if (typeof rawUsername !== 'string') return null;
    const clean = rawUsername.trim().replace(/^@+/, '');
    if (!clean) return null;
    return `@${clean}`;
}

export function extractLoginProviders(authUser) {
    if (!authUser || typeof authUser !== 'object') return [];
    const seen = new Set();
    const add = (p) => {
        const norm = String(p || '').trim().toLowerCase();
        if (norm && ['facebook', 'google', 'apple', 'email', 'phone'].includes(norm)) {
            seen.add(norm);
        }
    };
    if (Array.isArray(authUser.app_metadata?.providers)) {
        for (const p of authUser.app_metadata.providers) add(p);
    }
    if (authUser.app_metadata?.provider) {
        add(authUser.app_metadata.provider);
    }
    if (Array.isArray(authUser.identities)) {
        for (const ident of authUser.identities) add(ident?.provider);
    }
    if (seen.size === 0 && typeof authUser.email === 'string' && authUser.email.includes('@')) {
        seen.add('email');
    }
    // Order social OAuth providers ahead of email so 1-click social recovery is prominent.
    const priority = ['facebook', 'google', 'apple', 'email', 'phone'];
    return priority.filter((p) => seen.has(p));
}

/**
 * Post-OTP duplicate-phone owner check across `profiles` and
 * `ca_signup_promo_verified_phones`.
 * Fails closed (`{ dbError }`) when either cannot be read.
 */
export async function resolveExistingVerifiedPhoneOwner(supabase, { cleanPhone, authedUserId } = {}) {
    const { data: duplicateProfiles, error: dupError } = await supabase
        .from('profiles')
        .select('id, username')
        .eq('phone', cleanPhone)
        .eq('phone_verified', true)
        .neq('id', authedUserId)
        .limit(1);

    if (dupError) {
        return { dbError: dupError };
    }
    if (Array.isArray(duplicateProfiles) && duplicateProfiles.length > 0 && duplicateProfiles[0]?.id) {
        return {
            ownerId: duplicateProfiles[0].id,
            ownerUsername: duplicateProfiles[0].username || null,
            source: 'profiles',
        };
    }

    const phoneHash = computeSignupPhoneBindingHash(cleanPhone);
    if (!phoneHash) return { ownerId: null };

    // One table, the one this server may read. It holds every binding
    // arena_phone_bindings holds, and that table refuses the service role: until
    // 2027-01-02 it was asked first on every verification, was refused every
    // time, and the refusal was read as "nobody has this number".
    const table = 'ca_signup_promo_verified_phones';
    const { data: rows, error } = await supabase
        .from(table)
        .select('user_id')
        .eq('phone_hash', phoneHash)
        .neq('user_id', authedUserId)
        .limit(1);
    // Could not tell is not "no owner": fail closed, as the profiles check does.
    if (error || !Array.isArray(rows)) {
        return { dbError: error || new Error(`${table} gave no answer`) };
    }
    const candidateId = rows[0]?.user_id;
    if (!candidateId) return { ownerId: null };

    const { data: ownerProfile, error: ownerError } = await supabase
        .from('profiles')
        .select('id, username, phone, phone_verified')
        .eq('id', candidateId)
        .maybeSingle();
    if (ownerError) return { dbError: ownerError };
    if (ownerProfile?.id) {
        // The owner later verified a different number: this one is free again.
        if (ownerProfile.phone_verified === true && ownerProfile.phone && ownerProfile.phone !== cleanPhone) {
            return { ownerId: null };
        }
        return {
            ownerId: ownerProfile.id,
            ownerUsername: ownerProfile.username || null,
            source: table,
        };
    }
    if (typeof supabase.auth?.admin?.getUserById === 'function') {
        const { data: authRec } = await supabase.auth.admin.getUserById(candidateId);
        if (authRec?.user?.id) {
            return {
                ownerId: authRec.user.id,
                ownerUsername: authRec.user.user_metadata?.poker_alias || null,
                source: table,
            };
        }
    }

    return { ownerId: null };
}

export async function buildExistingAccountRecoveryHint(supabase, { ownerId, ownerUsername = null } = {}) {
    let username = ownerUsername;
    let authUser = null;

    if (!username && supabase?.from && ownerId) {
        try {
            const { data: prof } = await supabase
                .from('profiles')
                .select('username')
                .eq('id', ownerId)
                .maybeSingle();
            if (prof?.username) username = prof.username;
        } catch {
            /* non-blocking */
        }
    }

    if (typeof supabase?.auth?.admin?.getUserById === 'function' && ownerId) {
        try {
            const { data } = await supabase.auth.admin.getUserById(ownerId);
            authUser = data?.user || null;
        } catch {
            authUser = null;
        }
    }

    const fallbackAlias = authUser?.user_metadata?.poker_alias || authUser?.user_metadata?.username || null;
    const handle = formatRecoveryHandle(username || fallbackAlias);
    const maskedEmail = maskRecoveryEmail(authUser?.email || '');
    const providers = extractLoginProviders(authUser);

    return {
        handle,
        maskedEmail,
        providers,
    };
}
