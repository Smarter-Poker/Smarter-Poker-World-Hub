/**
 * resolveAvatarDisplay - Shared avatar resolution for poker/Club Arena displays
 *
 * Given a user's avatar URL (from profiles), returns the best display URL:
 * - Already table-optimized (/avatars/table/*) -> preserved directly (incl. custom portraits)
 * - Library avatars (/avatars/free|vip/*.(png|webp)) -> mapped to table-optimized .webp
 * - Custom external/storage URLs -> used directly
 * - Unset or legacy letter-monogram SVG -> Shadow Ninja default (owner direction, 2026-12-11)
 */

export const DEFAULT_POKER_AVATAR = '/avatars/table/free_ninja.webp';
export const DEFAULT_POKER_AVATAR_PERSISTED = '/avatars/table/free_ninja@2x.webp';

const MAX_AVATAR_URL_LENGTH = 2048;
const SAFE_RELATIVE_AVATAR_RE = /^\/avatars\/(?:free|vip|table)\/[A-Za-z0-9._@-]+\.(?:webp|png|jpg|jpeg)$/i;
const UNSAFE_URL_CHARS_RE = /[\u0000-\u001F\u007F\s'"()<>\\]/;
const IPV4_LITERAL_RE = /^\d+(?:\.\d+)*$/;
const PRIVATE_OR_LOCAL_HOST_RE = /(?:^|\.)(?:localhost|local|internal|arpa|home\.arpa)$/i;

/**
 * Strict server-side sanitizer for profile avatar URLs persisted under
 * service_role (where DB trigger fn_validate_home_url_fields bypasses checks).
 * Accepts only known relative /avatars/(free|vip|table)/* image assets or
 * public https:// URLs on DNS hostnames (no credentials, IP literals,
 * localhost/internal hosts, control/whitespace/CSS-breaking characters, or
 * unsafe schemes). Never throws on non-string inputs.
 */
export function sanitizeProfileAvatarUrl(raw) {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > MAX_AVATAR_URL_LENGTH) return null;
    if (UNSAFE_URL_CHARS_RE.test(trimmed)) return null;
    if (SAFE_RELATIVE_AVATAR_RE.test(trimmed) && !trimmed.includes('..')) {
        return trimmed;
    }
    if (!trimmed.startsWith('https://')) return null;
    let parsed;
    try {
        parsed = new URL(trimmed);
    } catch {
        return null;
    }
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = (parsed.hostname || '').toLowerCase().replace(/\.+$/, '');
    if (!host || !host.includes('.')) return null;
    if (host.startsWith('[') || host.includes(':')) return null;
    if (IPV4_LITERAL_RE.test(host)) return null;
    if (PRIVATE_OR_LOCAL_HOST_RE.test(host)) return null;
    return trimmed;
}

/**
 * Resolve the initial profile avatar_url at birth, preferring server-verified
 * authUser.user_metadata over caller-supplied body fields, strictly sanitized
 * through sanitizeProfileAvatarUrl, and falling back to Shadow Ninja.
 */
export function resolveBirthAvatarUrl({ authUser, bodyAvatarUrl, bodyMetadata } = {}) {
    const verifiedMeta =
        authUser && typeof authUser.user_metadata === 'object' && authUser.user_metadata !== null
            ? authUser.user_metadata
            : null;
    const clientMeta =
        bodyMetadata && typeof bodyMetadata === 'object' && !Array.isArray(bodyMetadata)
            ? bodyMetadata
            : null;
    const candidates = [
        verifiedMeta?.avatar_url,
        verifiedMeta?.picture,
        bodyAvatarUrl,
        clientMeta?.avatar_url,
        clientMeta?.picture,
    ];
    for (const candidate of candidates) {
        const safe = sanitizeProfileAvatarUrl(candidate);
        if (safe) return safe;
    }
    return DEFAULT_POKER_AVATAR_PERSISTED;
}

/**
 * Loop-safe `onError` handler for player avatar `<img>` elements: swaps any
 * broken image once to Shadow Ninja instead of leaving a broken icon or letter.
 */
export function handleAvatarImageError(event) {
    const img = event?.currentTarget || event?.target;
    if (!img || typeof img !== 'object') return;
    if (img.dataset?.avatarFallbackApplied === '1') {
        img.onerror = null;
        return;
    }
    if (img.dataset) img.dataset.avatarFallbackApplied = '1';
    if (img.getAttribute?.('src') !== DEFAULT_POKER_AVATAR) {
        img.src = DEFAULT_POKER_AVATAR;
    }
}

/**
 * Returns true for legacy generated letter/monogram data:image/svg+xml avatars
 * (e.g. generateAvatarSvg / generateDefaultAvatar), while preserving intentional
 * non-alphanumeric poker-symbol quick avatars (e.g. spade/heart/club/diamond).
 */
export function isLegacyLetterAvatarSvg(url) {
    if (typeof url !== 'string') return false;
    const trimmed = url.trim();
    if (!/^data:image\/svg\+xml\b/i.test(trimmed)) return false;
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return true;
    const header = trimmed.slice(0, commaIdx);
    let body = trimmed.slice(commaIdx + 1);
    if (/;base64$/i.test(header)) {
        try {
            body = typeof atob === 'function'
                ? atob(body)
                : Buffer.from(body, 'base64').toString('utf8');
        } catch {
            return true;
        }
    } else {
        try {
            body = decodeURIComponent(body);
        } catch {
            // Keep raw payload when not percent-encoded
        }
    }
    if (/<linearGradient\b/i.test(body) && /letter-spacing=["']1["']/i.test(body)) {
        return true;
    }
    const textMatch = /<text\b[^>]*>([\s\S]*?)<\/text>/i.exec(body);
    if (textMatch) {
        const glyph = textMatch[1].replace(/<[^>]*>/g, '').trim();
        if (!glyph || /^[A-Za-z0-9?]{1,3}$/.test(glyph)) {
            return true;
        }
    }
    return false;
}

/**
 * Resolve avatar URL with Shadow Ninja fallback chain:
 * 1. Legacy letter-monogram SVG or empty -> Shadow Ninja
 * 2. Already /avatars/table/* -> keep untouched (never double-prefix free_/vip_)
 * 3. Custom avatar (external URL or non-letter data URI) -> use directly
 * 4. Library avatar path (/avatars/free|vip/*) -> map to table-optimized version
 * 5. Fallback -> Shadow Ninja
 *
 * @param {string|null} avatarUrl - The avatar URL from profiles table
 * @param {string|number} _seed - Retained for call-site compatibility
 * @returns {string} Resolved avatar URL
 */
export function resolveAvatarDisplay(avatarUrl, _seed = '') {
    const trimmed = typeof avatarUrl === 'string' ? avatarUrl.trim() : '';
    if (!trimmed || isLegacyLetterAvatarSvg(trimmed)) {
        return DEFAULT_POKER_AVATAR;
    }
    // Custom avatar (Supabase/external URL or non-letter data URI)
    if (trimmed.startsWith('http') || trimmed.startsWith('data:')) {
        return trimmed;
    }
    // Already table-optimized (including custom_* portraits and @2x variants)
    if (trimmed.startsWith('/avatars/table/')) {
        return trimmed;
    }
    // Library avatar path -> table-optimized version
    if (trimmed.startsWith('/avatars/')) {
        const filename = trimmed.split('/').pop().replace(/\.(png|webp)$/, '');
        const tier = trimmed.includes('/vip/') ? 'vip' : 'free';
        return `/avatars/table/${tier}_${filename}.webp`;
    }
    return DEFAULT_POKER_AVATAR;
}

export default resolveAvatarDisplay;
