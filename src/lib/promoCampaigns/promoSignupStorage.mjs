/**
 * PROMOTIONAL SIGNUP TOKEN: THE BROWSER HALF (2026-11-28)
 *
 * The storage and device-id helpers that /auth/signup, /auth/callback and
 * /hub/verify-phone call in the browser. They used to live in
 * promoSignupToken.mjs next to the HMAC signer, which imports Node's `crypto`.
 * Webpack resolves that import for the browser to next/dist/compiled/
 * crypto-browserify (about 98 KB) plus stream-browserify (about 24 KB), and
 * because World roots prefetch the sign-in and sign-up pages, nearly every
 * World root downloaded both before it settled.
 *
 * This module imports nothing. The device id comes from Web Crypto
 * (crypto.randomUUID, or crypto.getRandomValues where randomUUID is missing),
 * which every supported browser and Node 19+ provide. Signing and verifying
 * stay server-side in promoSignupToken.mjs, which re-exports everything here
 * so server callers are unchanged. Pinned by
 * __tests__/client-bundles-never-import-node-crypto.law.test.mjs.
 */
export const PROMO_SIGNUP_STORAGE_KEY = 'sp_promo_signup_token';
export const CLUB_ARENA_DEVICE_ID_KEY = 'ca_device_id';
export const PROMO_SIGNUP_CAMPAIGN_ID = 'sp_promo_20261123';
export const DEFAULT_PROMO_TOKEN_TTL_DAYS = 90;
export const KINGS_CLUB_JOIN_PATH = '/hub/club-arena/?join=25450';

const TOKEN_SHAPE_RE = /^[A-Za-z0-9_-]{8,256}\.[A-Za-z0-9_-]{16,128}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let memoryDeviceId = null;

export function isValidDeviceUuid(raw) {
    return typeof raw === 'string' && UUID_RE.test(raw.trim().toLowerCase());
}

function generateDeviceUuid() {
    const webCrypto = globalThis.crypto;
    if (webCrypto && typeof webCrypto.randomUUID === 'function') {
        return webCrypto.randomUUID().toLowerCase();
    }
    if (!webCrypto || typeof webCrypto.getRandomValues !== 'function') {
        throw new Error('Web Crypto is unavailable: cannot create a device id');
    }
    const bytes = webCrypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Return or create the persistent `ca_device_id` UUID shared with Club Arena's
 * `src/lib/deviceSighting.ts` on the same `https://smarter.poker` origin so
 * `fn_ca_signup_promo_claim_identity` enforces 1 promo grant per physical install.
 */
export function getOrCreateClubArenaDeviceId(storage = typeof window !== 'undefined' ? window.localStorage : null) {
    try {
        const stored = storage ? storage.getItem(CLUB_ARENA_DEVICE_ID_KEY) : null;
        if (stored && UUID_RE.test(stored.trim().toLowerCase())) {
            return stored.trim().toLowerCase();
        }
        const legacy = storage ? (storage.getItem('sp-device-id') || storage.getItem('sp_device_id')) : null;
        if (legacy && UUID_RE.test(legacy.trim().toLowerCase())) {
            const promoted = legacy.trim().toLowerCase();
            if (storage) storage.setItem(CLUB_ARENA_DEVICE_ID_KEY, promoted);
            memoryDeviceId = promoted;
            return promoted;
        }
        const id = memoryDeviceId || generateDeviceUuid();
        if (storage) storage.setItem(CLUB_ARENA_DEVICE_ID_KEY, id);
        memoryDeviceId = id;
        return id;
    } catch {
        if (!memoryDeviceId) memoryDeviceId = generateDeviceUuid();
        return memoryDeviceId;
    }
}

export function cleanPromoTokenShape(raw) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    return TOKEN_SHAPE_RE.test(value) ? value : null;
}

export function rememberPromoSignupToken(raw, storage = typeof window !== 'undefined' ? window.localStorage : null) {
    const token = cleanPromoTokenShape(raw);
    if (!token || !storage) return null;
    try {
        storage.setItem(PROMO_SIGNUP_STORAGE_KEY, token);
    } catch {
        /* private browsing: query string / user_metadata still carries it */
    }
    return token;
}

export function readPendingPromoSignupToken(storage = typeof window !== 'undefined' ? window.localStorage : null) {
    if (!storage) return null;
    try {
        return cleanPromoTokenShape(storage.getItem(PROMO_SIGNUP_STORAGE_KEY));
    } catch {
        return null;
    }
}

export function clearPendingPromoSignupToken(storage = typeof window !== 'undefined' ? window.localStorage : null) {
    if (!storage) return;
    try {
        storage.removeItem(PROMO_SIGNUP_STORAGE_KEY);
    } catch {
        /* ignore */
    }
}
