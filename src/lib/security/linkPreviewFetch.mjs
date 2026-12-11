/**
 * The only way the link-preview routes fetch a caller-supplied URL.
 *
 * WHY (security review F6.6, 2026-12-08). /api/link-preview is anonymous and
 * fetched whatever URL it was given after a check on the TEXT of the host:
 * literal private IPv4 strings and a few names. It never resolved DNS, did not
 * cover IPv6 or IPv4-mapped spellings, let fetch follow redirects on its own
 * and read the whole body. A public name that resolved or redirected to an
 * internal address passed, and the title, description and image of whatever
 * answered went back to the caller.
 *
 * What is enforced here, on the first URL and again on EVERY redirect hop:
 *   - http or https only, no credentials in the URL, default ports only;
 *   - the host is resolved and every address it answers with is judged by
 *     assertFetchableUrl (private, loopback, link-local, CGNAT, metadata,
 *     multicast, IPv6 unique-local, IPv4-mapped and NAT64 spellings);
 *   - at most PREVIEW_MAX_HOPS requests, one deadline across all of them and
 *     the body, and a byte cap on the body;
 *   - only an HTML answer is read.
 *
 * Residual, stated as in fetchableUrl.js: between the lookup here and the
 * fetch's own resolution an attacker-controlled record could change answer
 * (DNS rebinding). The window is one request and the payoff is a page's
 * title, description and image, but it is not zero.
 */
import dns from 'node:dns/promises';
import { assertFetchableUrl } from './fetchableUrl.js';

export const PREVIEW_MAX_URL_LENGTH = 2048;
export const PREVIEW_MAX_HOPS = 3;
export const PREVIEW_MAX_BYTES = 1024 * 1024;
export const PREVIEW_TIMEOUT_MS = 6000;

const NAME_SUFFIXES_REFUSED = ['.localhost', '.local', '.internal', '.lan', '.home', '.corp', '.intranet'];

function fail(code, message) {
    const err = new Error(message);
    err.code = code;
    return err;
}

/** The parsed URL when its SHAPE is acceptable, otherwise null. No network. */
export function previewUrlShape(raw) {
    if (typeof raw !== 'string' && !(raw instanceof URL)) return null;
    const text = String(raw);
    if (!text || text.length > PREVIEW_MAX_URL_LENGTH) return null;
    let parsed;
    try {
        parsed = new URL(text);
    } catch {
        return null;
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    // URL drops a scheme's default port, so any port left is a non-standard one.
    if (parsed.port) return null;
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (!host) return null;
    if (NAME_SUFFIXES_REFUSED.some((suffix) => host === suffix.slice(1) || host.endsWith(suffix))) return null;
    return parsed;
}

/** The parsed URL when it may be fetched (shape and resolved addresses), otherwise null. */
export async function assertPreviewUrl(raw, { lookup = dns.lookup } = {}) {
    const parsed = previewUrlShape(raw);
    if (!parsed) return null;
    let allowed = false;
    try {
        allowed = await assertFetchableUrl(parsed, { lookup });
    } catch {
        allowed = false; // could not tell is never allowed
    }
    return allowed === true ? parsed : null;
}

async function readCapped(response, maxBytes) {
    const declared = Number(response.headers?.get?.('content-length'));
    if (Number.isFinite(declared) && declared > maxBytes) throw fail('BODY_TOO_LARGE', 'Response is too large');
    if (response.body?.getReader) {
        const reader = response.body.getReader();
        const chunks = [];
        let length = 0;
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            length += value.byteLength;
            if (length > maxBytes) {
                await reader.cancel().catch(() => {});
                throw fail('BODY_TOO_LARGE', 'Response is too large');
            }
            chunks.push(value);
        }
        const bytes = new Uint8Array(length);
        let offset = 0;
        for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
        return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    }
    const text = await response.text();
    if (new TextEncoder().encode(text).byteLength > maxBytes) throw fail('BODY_TOO_LARGE', 'Response is too large');
    return text;
}

/**
 * Fetch a public page for its preview metadata.
 * Resolves { ok, status, text, finalUrl }. Throws an Error with `code`
 * BLOCKED_URL, BLOCKED_REDIRECT, BAD_REDIRECT, TOO_MANY_REDIRECTS,
 * BODY_TOO_LARGE or NOT_HTML; an abort surfaces as the fetch's own error.
 */
export async function fetchPreviewPage(rawUrl, {
    headers = {},
    lookup = dns.lookup,
    fetchImpl = globalThis.fetch,
    timeoutMs = PREVIEW_TIMEOUT_MS,
    maxBytes = PREVIEW_MAX_BYTES,
    maxHops = PREVIEW_MAX_HOPS,
} = {}) {
    let current = await assertPreviewUrl(rawUrl, { lookup });
    if (!current) throw fail('BLOCKED_URL', 'This URL is not allowed');

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        for (let hop = 0; hop < maxHops; hop++) {
            const response = await fetchImpl(current.toString(), { headers, redirect: 'manual', signal: ctrl.signal });
            const status = response.status;
            const location = response.headers?.get?.('location');
            if (status >= 300 && status <= 399 && location) {
                try { await response.body?.cancel?.(); } catch { /* already drained */ }
                let next;
                try {
                    next = new URL(location, current);
                } catch {
                    throw fail('BAD_REDIRECT', 'Redirect target could not be parsed');
                }
                const checked = await assertPreviewUrl(next, { lookup });
                if (!checked) throw fail('BLOCKED_REDIRECT', 'Redirect pointed at an address that is not allowed');
                current = checked;
                continue;
            }
            if (status < 200 || status > 299) {
                try { await response.body?.cancel?.(); } catch { /* already drained */ }
                return { ok: false, status, text: '', finalUrl: current.toString() };
            }
            const type = String(response.headers?.get?.('content-type') || '').toLowerCase();
            if (type && !/^(text\/html|application\/xhtml\+xml)\b/.test(type)) {
                try { await response.body?.cancel?.(); } catch { /* already drained */ }
                throw fail('NOT_HTML', 'Response is not an HTML page');
            }
            const text = await readCapped(response, maxBytes);
            return { ok: true, status, text, finalUrl: current.toString() };
        }
        throw fail('TOO_MANY_REDIRECTS', 'Too many redirects');
    } finally {
        clearTimeout(timer);
    }
}
