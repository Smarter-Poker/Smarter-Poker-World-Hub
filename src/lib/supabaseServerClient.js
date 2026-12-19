/**
 * Server Supabase client (a thin override of the vendored commander-shared module).
 *
 * 2026-12-11 (security wave 2): the vendored createClient used to resolve a
 * missing key as `SUPABASE_SERVICE_ROLE_KEY || NEXT_PUBLIC_SUPABASE_ANON_KEY`,
 * so every route that passes `process.env.SUPABASE_SERVICE_ROLE_KEY` (often at
 * module scope) silently ran as the public anon role when the server key was
 * missing. Here a caller that names a key gets exactly that key. No key means
 * the server key (src/lib/server/serviceRoleKey.js: SUPABASE_SECRET_KEY first,
 * then the legacy name) or, when there is none, a client that refuses every
 * use with ServiceRoleKeyMissingError (code SERVICE_ROLE_KEY_MISSING, 503).
 * The refusal happens on first use, not at construction, because dozens of
 * routes build their client at import and `next build` runs with no secrets.
 */
import { createClient as sharedCreateClient } from '@smarter-poker/commander-shared/lib/supabaseServerClient';
import { serviceRoleKeyOrNull, ServiceRoleKeyMissingError } from './server/serviceRoleKey.js';
import { withSupabaseFetchTimeout } from './supabaseFetchTimeout.mjs';

export * from '@smarter-poker/commander-shared/lib/supabaseServerClient';
export {
    DEFAULT_SUPABASE_FETCH_TIMEOUT_MS,
    MIDDLEWARE_SUPABASE_FETCH_TIMEOUT_MS,
    MAX_SUPABASE_FETCH_TIMEOUT_MS,
    MIN_SUPABASE_FETCH_TIMEOUT_MS,
    resolveSupabaseFetchTimeoutMs,
    withSupabaseFetchTimeout,
} from './supabaseFetchTimeout.mjs';

/** A client whose every property refuses: the server key is missing. */
function refusingClient(label) {
    return new Proxy({}, {
        get(_target, prop) {
            // Promise detection and inspection must not throw.
            if (prop === 'then' || typeof prop === 'symbol' || prop === 'toJSON') return undefined;
            throw new ServiceRoleKeyMissingError(label);
        },
    });
}

function withBoundedFetchOptions(options) {
    const { timeoutMs, ...restOptions } = options || {};
    const timedFetch = withSupabaseFetchTimeout(restOptions.global?.fetch, timeoutMs);
    return {
        ...restOptions,
        global: {
            ...(restOptions.global || {}),
            fetch: timedFetch,
        },
    };
}

export function createClient(url, key, options) {
    const boundedOptions = withBoundedFetchOptions(options);
    if (key) return sharedCreateClient(url, key, boundedOptions);
    const serverKey = serviceRoleKeyOrNull('supabaseServerClient');
    if (!serverKey) return refusingClient('supabaseServerClient');
    return sharedCreateClient(url, serverKey, boundedOptions);
}
