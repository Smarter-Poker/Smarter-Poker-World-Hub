/**
 * STRICT SAME-ORIGIN REDIRECT GUARD (2026-12-12, Security Wave 3).
 *
 * Single canonical validator for every user-supplied `next`, `redirect`,
 * `returnTo`, and `callbackUrl` destination across auth flows and invites.
 *
 * Rejects every known open-redirect bypass vector:
 *   - non-strings, empty strings, oversized paths (>2048 chars)
 *   - missing leading `/` (`evil.com`, `hub`, `https://evil.com`, `javascript:alert(1)`, `data:text/html,...`)
 *   - protocol-relative URLs (`//evil.com`, `///evil.com`)
 *   - backslashes (`/\evil.com`, `/\/evil.com`, `/foo\bar`) which browsers normalize to `/`
 *   - ASCII control characters, whitespace, DEL, C1 controls, and Unicode line separators
 *     (browsers strip `\t`/`\r`/`\n` while parsing URLs, turning `/\t/evil.com` into `//evil.com`)
 *   - percent-encoded leading slashes/backslashes (`/%2f/evil.com`, `/%5cevil.com`) and
 *     percent-encoded NUL/CR/LF (`%00`, `%0a`, `%0d`)
 *   - anything that fails to resolve on the sentinel origin via WHATWG `new URL`
 *     or produces a `//` pathname or userinfo credentials.
 */

const SENTINEL_ORIGIN = 'https://same.origin.invalid';
const MAX_REDIRECT_LENGTH = 2048;
const FORBIDDEN_CHARS_RE = /[\u0000-\u0020\u007f-\u009f\u2028\u2029\\]/;
const ENCODED_LEADING_SLASH_RE = /^\/(?:%2f|%5c)/i;
const ENCODED_CONTROL_RE = /%0[0ad]/i;

/**
 * Returns true if and only if `raw` is a safe same-origin relative path.
 */
export function isSafeRedirectPath(raw) {
  if (typeof raw !== 'string') return false;
  if (raw.length === 0 || raw.length > MAX_REDIRECT_LENGTH) return false;
  if (!raw.startsWith('/') || raw.startsWith('//')) return false;
  if (FORBIDDEN_CHARS_RE.test(raw)) return false;
  if (ENCODED_LEADING_SLASH_RE.test(raw)) return false;
  if (ENCODED_CONTROL_RE.test(raw)) return false;
  try {
    const parsed = new URL(raw, SENTINEL_ORIGIN);
    if (parsed.origin !== SENTINEL_ORIGIN) return false;
    if (parsed.protocol !== 'https:') return false;
    if (parsed.hostname !== 'same.origin.invalid') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.pathname.startsWith('//')) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns `raw` if it is a safe same-origin relative path, otherwise `fallback`.
 */
export function safeRedirectPath(raw, fallback = '/hub') {
  return isSafeRedirectPath(raw) ? raw : fallback;
}
