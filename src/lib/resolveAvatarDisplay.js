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
