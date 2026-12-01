/**
 * PROMOTIONAL SIGNUP TOKEN & CAMPAIGN ATTRIBUTION (Dan 2026-11-23)
 *
 * Owner direction: "free chips should be granted at sign up through this
 * promotion only".
 *
 * How it works end-to-end without any forgeable query parameter:
 *   1. Email & SMS blasts embed an HMAC-SHA256 signed promotional token (`?pt=...`)
 *      in the signup link (plus `/go/promo`, a short SMS-friendly redirect route
 *      that mints a fresh signed token and redirects to `/auth/signup?...`).
 *   2. `/auth/signup` preserves `pt` in both `localStorage` (`sp_promo_signup_token`)
 *      and `auth.users.raw_user_meta_data.promo_signup_token` so email confirmation
 *      on a second tab or second device still carries it to `/hub/verify-phone`.
 *   3. `POST /api/sms/verify-otp` verifies the HMAC signature and expiration
 *      server-side before calling `public.fn_sp_grant_promo_signup_chips(user_id, device_id)`.
 *      Organic signups carry no valid `pt` token and therefore never receive the
 *      25 promotional chips.
 */
// Server only: browser code imports ./promoSignupStorage.mjs instead, because
// this Node `crypto` import costs a browser bundle crypto-browserify and
// stream-browserify (about 122 KB).
import crypto from 'crypto';

export {
    PROMO_SIGNUP_STORAGE_KEY,
    CLUB_ARENA_DEVICE_ID_KEY,
    PROMO_SIGNUP_CAMPAIGN_ID,
    DEFAULT_PROMO_TOKEN_TTL_DAYS,
    KINGS_CLUB_JOIN_PATH,
    isValidDeviceUuid,
    getOrCreateClubArenaDeviceId,
    cleanPromoTokenShape,
    rememberPromoSignupToken,
    readPendingPromoSignupToken,
    clearPendingPromoSignupToken,
} from './promoSignupStorage.mjs';
import {
    PROMO_SIGNUP_CAMPAIGN_ID,
    DEFAULT_PROMO_TOKEN_TTL_DAYS,
    KINGS_CLUB_JOIN_PATH,
} from './promoSignupStorage.mjs';

function promoTokenSecret(explicitSecret) {
    if (typeof explicitSecret === 'string' && explicitSecret.trim()) {
        return explicitSecret.trim();
    }
    return (
        process.env.PROMO_SIGNUP_SECRET ||
        process.env.NEWSLETTER_UNSUBSCRIBE_SECRET ||
        process.env.CRON_SECRET ||
        process.env.SUPABASE_SERVICE_ROLE_KEY ||
        ''
    ).trim();
}

function b64urlEncode(input) {
    return Buffer.from(input)
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
}

function b64urlDecode(input) {
    const normalized = String(input || '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
    return Buffer.from(normalized + pad, 'base64').toString('utf8');
}

/**
 * Mint an HMAC-SHA256 signed promotional signup token.
 */
export function signPromoSignupToken({
    campaign = PROMO_SIGNUP_CAMPAIGN_ID,
    ttlDays = DEFAULT_PROMO_TOKEN_TTL_DAYS,
    nowMs = Date.now(),
    secret,
} = {}) {
    const signingKey = promoTokenSecret(secret);
    if (!signingKey) return '';
    const safeCampaign = /^[a-z0-9_-]{3,48}$/i.test(String(campaign || ''))
        ? String(campaign)
        : PROMO_SIGNUP_CAMPAIGN_ID;
    const expSec = Math.floor(nowMs / 1000) + Math.max(1, Number(ttlDays) || DEFAULT_PROMO_TOKEN_TTL_DAYS) * 86400;
    const payload = b64urlEncode(JSON.stringify({ v: 1, c: safeCampaign, exp: expSec }));
    const sig = b64urlEncode(crypto.createHmac('sha256', signingKey).update(payload).digest());
    return `${payload}.${sig}`;
}

/**
 * Verify an HMAC-SHA256 signed promotional signup token in constant time.
 * Returns `{ valid: true, campaign, exp }` or `{ valid: false, reason }`.
 */
export function verifyPromoSignupToken(token, { nowMs = Date.now(), secret } = {}) {
    const raw = typeof token === 'string' ? token.trim() : '';
    if (!raw || raw.length > 512) return { valid: false, reason: 'missing' };

    const signingKey = promoTokenSecret(secret);
    if (!signingKey) return { valid: false, reason: 'unconfigured' };

    const dot = raw.indexOf('.');
    if (dot <= 0 || dot !== raw.lastIndexOf('.')) {
        return { valid: false, reason: 'malformed' };
    }

    const payloadPart = raw.slice(0, dot);
    const sigPart = raw.slice(dot + 1);
    if (!/^[A-Za-z0-9_-]+$/.test(payloadPart) || !/^[A-Za-z0-9_-]+$/.test(sigPart)) {
        return { valid: false, reason: 'malformed' };
    }

    const expectedSig = b64urlEncode(crypto.createHmac('sha256', signingKey).update(payloadPart).digest());
    const a = Buffer.from(sigPart, 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        return { valid: false, reason: 'bad_signature' };
    }

    let parsed;
    try {
        parsed = JSON.parse(b64urlDecode(payloadPart));
    } catch {
        return { valid: false, reason: 'bad_payload' };
    }

    if (!parsed || parsed.v !== 1 || typeof parsed.c !== 'string' || !/^[a-z0-9_-]{3,48}$/i.test(parsed.c)) {
        return { valid: false, reason: 'bad_payload' };
    }

    const expSec = Number(parsed.exp);
    if (!Number.isFinite(expSec) || expSec <= Math.floor(nowMs / 1000)) {
        return { valid: false, reason: 'expired' };
    }

    return { valid: true, campaign: parsed.c, exp: expSec };
}

/**
 * Build a promotional signup URL carrying `?redirect=%2Fhub%2Fclub-arena%2F%3Fjoin%3D25450&pt=<signed_token>`.
 * If `rawUrl` already points to `/auth/signup` or `/go/promo`, attaches a signed `pt` token when missing.
 */
export function buildPromoSignupUrl(rawUrl, { siteUrl = 'https://smarter.poker', secret, nowMs = Date.now() } = {}) {
    const token = signPromoSignupToken({ secret, nowMs });
    const base = String(siteUrl || 'https://smarter.poker').replace(/\/+$/, '');
    let parsed;
    try {
        parsed = new URL(rawUrl || `${base}/auth/signup`, base);
    } catch {
        parsed = new URL(`${base}/auth/signup`);
    }

    if (parsed.pathname === '/auth/signup') {
        if (!parsed.searchParams.get('redirect') && !parsed.searchParams.get('next')) {
            parsed.searchParams.set('redirect', KINGS_CLUB_JOIN_PATH);
        } else if (parsed.searchParams.get('next') && !parsed.searchParams.get('redirect')) {
            parsed.searchParams.set('redirect', parsed.searchParams.get('next'));
            parsed.searchParams.delete('next');
        }
        if (token && !parsed.searchParams.get('pt')) {
            parsed.searchParams.set('pt', token);
        }
    }
    return parsed.toString();
}
