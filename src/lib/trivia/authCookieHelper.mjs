/**
 * Auth-header & Supabase auth-cookie detection for CDN-cacheable Trivia GET routes.
 *
 * Checking `Boolean(req.headers?.cookie)` busts Vercel/CDN edge caching whenever
 * any non-auth cookie (`_ga`, theme, consent) is present. This helper returns
 * `true` ONLY when an `Authorization` header or a Supabase session cookie is
 * actually present on the request.
 */

const SUPABASE_AUTH_COOKIE_RE = /(?:^|;\s*)(?:sb-[^=;\s]+-auth-token(?:\.\d+)?|supabase-auth-token|sb-access-token|sb-refresh-token)=/i;

export function hasAuthCredentialHeader(req) {
    const headers = req?.headers;
    if (!headers || typeof headers !== 'object') return false;

    const authHeader = headers.authorization ?? headers.Authorization;
    if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
        return true;
    }

    const rawCookie = headers.cookie ?? headers.Cookie;
    if (typeof rawCookie === 'string' && SUPABASE_AUTH_COOKIE_RE.test(rawCookie)) {
        return true;
    }

    return false;
}
