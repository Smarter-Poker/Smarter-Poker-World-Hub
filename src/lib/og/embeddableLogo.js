/**
 * The one place an Open Graph card fetches a logo to draw into its picture.
 *
 * Three cards (series, venue, club invite) each carried a copy of this fetch.
 * Two of them took the address from the query string (`?logo=`), accepted any
 * https host, followed redirects and drew whatever picture came back into a
 * first-party smarter.poker card. That made the card route an anonymous fetch
 * relay and let anyone put their own picture inside one of our cards.
 *
 * The address must now be on the platform's image host list, the same list
 * the Content-Security-Policy img-src directive and the page components use
 * (src/lib/security/imageHosts.js), so a card can show only a picture a page
 * could show. A redirect is followed once, and only to a host on that list.
 * Anything else is "no logo": the card draws its monogram, as it already did
 * when the fetch failed.
 *
 * Edge-safe: fetch, URL and AbortSignal only. No Node modules.
 */
import { matchesAllowedHost } from '../security/imageHosts.js';

export const LOGO_MAX_BYTES = 2_000_000;
export const DEFAULT_LOGO_TYPES = /^image\/(png|jpe?g|gif|webp)\b/i;
const LOGO_TIMEOUT_MS = 3000;

/** https, default port, no credentials, and a host a page is allowed to show. */
export function isAllowedLogoUrl(value) {
    if (typeof value !== 'string' || !/^https:\/\//i.test(value)) return false;
    let parsed;
    try {
        parsed = new URL(value);
    } catch {
        return false;
    }
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.port) return false;
    return matchesAllowedHost(parsed.toString());
}

async function fetchAllowed(url, fetchImpl) {
    const signal = AbortSignal.timeout(LOGO_TIMEOUT_MS);
    const first = await fetchImpl(url, { signal, redirect: 'manual' });
    if (first.status < 300 || first.status >= 400) return first;
    const location = first.headers.get('location');
    if (!location) return null;
    let next;
    try {
        next = new URL(location, url).toString();
    } catch {
        return null;
    }
    if (!isAllowedLogoUrl(next)) return null;
    // One hop only: a second redirect is an error, which is "no logo".
    return fetchImpl(next, { signal, redirect: 'error' });
}

/**
 * @param {string} stored
 * @param {{ types?: RegExp, fetchImpl?: typeof fetch, origin?: string, maxBytes?: number }} [options]
 *   origin: where a stored site address ("/hub/...") lives. Only for an address
 *   we stored ourselves; a card that takes its address from the query leaves it out.
 * @returns {Promise<string|null>} a data: URL for the card, or null
 */
export async function embeddableLogo(stored, {
    types = DEFAULT_LOGO_TYPES, fetchImpl = fetch, origin = '', maxBytes = LOGO_MAX_BYTES,
} = {}) {
    const url = origin && typeof stored === 'string' && /^\/[^/\\]/.test(stored) ? origin + stored : stored;
    if (!isAllowedLogoUrl(url)) return null;
    try {
        const res = await fetchAllowed(url, fetchImpl);
        if (!res) return null;
        const type = res.headers.get('content-type') || '';
        if (!res.ok || !types.test(type)) return null;
        const buf = await res.arrayBuffer();
        if (!buf.byteLength || buf.byteLength > maxBytes) return null;
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) {
            bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        }
        return `data:${type.split(';')[0].trim()};base64,${btoa(bin)}`;
    } catch {
        return null;
    }
}
