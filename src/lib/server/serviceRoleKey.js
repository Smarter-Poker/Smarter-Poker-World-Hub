/**
 * THE SERVER KEY, OR A LOUD 503 (2026-12-11, security wave 2).
 *
 * About 240 server files built their database client with
 *   process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
 * With the server key missing, every one of them quietly ran as the public
 * anon role instead: reads came back empty or row-filtered, writes were
 * refused, and routes answered "not found", "0" or "invalid" instead of a
 * server fault. Nothing paged, because nothing looked down.
 *
 * Every server reader now asks this module. It resolves the key the same way
 * src/lib/supabaseSecretKey.js does (this app's own SUPABASE_SECRET_KEY first,
 * then the legacy SUPABASE_SERVICE_ROLE_KEY) and NEVER returns the anon key.
 * With no key it:
 *   - logs one `[SERVICE_ROLE_KEY_MISSING]` error line per process naming the
 *     variable and the caller (the operational alert; /api/health reports the
 *     same fault as `serverKey: missing` and answers 503, which the health
 *     watchers already page on). It cannot write to the operational inbox:
 *     that write itself needs the missing key.
 *   - throws ServiceRoleKeyMissingError (statusCode 503). API routes catch it
 *     with sendServiceKeyMissing(res, err) and answer 503 with a clear code.
 *
 * The key is read at CALL time, never at module load: `next build` and the CI
 * test runs have no secrets, and importing a route must not throw there.
 *
 * Browser code keeps its own publishable key (src/lib/supabase.js and friends);
 * nothing here is for the browser. Pinned by
 * __tests__/no-server-code-falls-back-to-the-anon-key.law.test.mjs.
 */
import secretKeyModule from '../supabaseSecretKey.js';

const { resolveSupabaseSecretKey } = secretKeyModule;

export const SERVICE_ROLE_KEY_MISSING = 'SERVICE_ROLE_KEY_MISSING';

export class ServiceRoleKeyMissingError extends Error {
    constructor(label = 'server') {
        super(`[${label}] SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY is not configured. Refusing to fall back to the anon key.`);
        this.name = 'ServiceRoleKeyMissingError';
        this.code = SERVICE_ROLE_KEY_MISSING;
        this.statusCode = 503;
    }
}

let alerted = false;

function raiseAlert(label) {
    // One line per process, so a missing key cannot flood the logs, but the
    // first request that needs it always leaves the reason behind.
    if (alerted) return;
    alerted = true;
    console.error(`[SERVICE_ROLE_KEY_MISSING] ${label}: the server Supabase key is not set in this environment. `
        + 'Server routes answer 503 until SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY) is configured; '
        + 'they never fall back to the public anon key.');
}

/** The server key, or a thrown ServiceRoleKeyMissingError. Never the anon key. */
export function requireServiceRoleKey(label = 'server', env = process.env) {
    const { key } = resolveSupabaseSecretKey(env);
    if (!key) {
        raiseAlert(label);
        throw new ServiceRoleKeyMissingError(label);
    }
    return key;
}

/**
 * The server key, or null after the same alert. Only for call sites that
 * already treat "no key" as a failure of their own (a 503 page, a thrown
 * error, an empty sitemap section that is logged). Never the anon key.
 */
export function serviceRoleKeyOrNull(label = 'server', env = process.env) {
    const { key } = resolveSupabaseSecretKey(env);
    if (!key) {
        raiseAlert(label);
        return null;
    }
    return key;
}

/** True for the error requireServiceRoleKey throws. */
export function isServiceKeyMissing(err) {
    return Boolean(err) && err.code === SERVICE_ROLE_KEY_MISSING;
}

/**
 * In an API route's catch: answer 503 for a missing server key and return
 * true, or return false and let the route handle any other error as before.
 */
export function sendServiceKeyMissing(res, err) {
    if (!isServiceKeyMissing(err)) return false;
    if (res && !res.headersSent && typeof res.status === 'function') {
        if (typeof res.setHeader === 'function') {
            res.setHeader('Retry-After', '60');
            res.setHeader('Cache-Control', 'no-store');
        }
        res.status(503).json({
            success: false,
            error: 'Service Temporarily Unavailable',
            code: SERVICE_ROLE_KEY_MISSING,
        });
    }
    return true;
}
