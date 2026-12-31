/**
 * ═══════════════════════════════════════════════════════════════════════════
 * GLOBAL AUTH UTILITY — Bulletproof Authentication for Smarter.Poker
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * This utility provides consistent, AbortError-resistant auth methods for
 * all pages in the application. It uses localStorage for session retrieval
 * and native fetch for database queries to bypass Supabase JS client issues.
 * 
 * Usage:
 *   import { getAuthUser, fetchWithAuth, queryProfiles } from '@/lib/authUtils';
 *   
 *   // Get current user
 *   const user = getAuthUser();
 *   
 *   // Fetch data with auth
 *   const data = await fetchWithAuth('/rest/v1/profiles?id=eq.123');
 *   
 *   // Or use the typed query helpers
 *   const profile = await queryProfiles(userId);
 */

// First: this file reads the stored session as it loads.
import './auth/demoSessionNeverPlays.mjs';
import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/router';
import { resolveAnonKey, anonKeyWarning, SUPABASE_URL_FALLBACK } from './supabaseKeys';
import {
    boundedTrainingFetch,
    isBoundedTrainingApiUrl,
    trainingDeadlineIsActive,
    TRAINING_REQUEST_TIMEOUT_MS,
} from './training/boundedTrainingFetch';
import { createRefusalAwareFetch } from './refusedRequest.mjs';

// Supabase credentials — use env vars with hardcoded fallback for production stability
// Dan-fix/authutils-exports (B-AUTH-EXPORTS-1): these were declared without
// `export` even though 7+ call sites across the codebase do
// `import { SUPABASE_ANON_KEY } from '.../authUtils'`. Silent undefined import
// — the build-safety check correctly flags this. Adding `export` makes the
// actual symbol available without changing runtime behavior in files that
// already had fallbacks.
// [2026-07-25] .trim() is REQUIRED here, not cosmetic: the Vercel prod env
// values for NEXT_PUBLIC_SUPABASE_ANON_KEY (and several other vars) contain a
// literal trailing "\n" (visible via `vercel env pull`). supabase.ts already
// trims; this file did not — so any raw fetch() that puts SUPABASE_ANON_KEY in
// an `apikey`/Authorization header can throw "Invalid header value" or 401
// in production builds. Keep the trim in sync with src/lib/supabase.ts.
// [2026-08-16] The hardcoded fallback used to be the LEGACY anon JWT, and
// legacy keys were disabled on this project at 00:38:16 UTC that day. So the
// "fallback for production stability" had become a fallback to a guaranteed
// 401 -- and rotating the key in Supabase could not have fixed the app while
// source held a dead literal. Resolution now lives in one place; see
// src/lib/supabaseKeys.js for why a publishable key may be embedded and a
// secret key never may.
export const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL_FALLBACK).trim();

const _anon = resolveAnonKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
export const SUPABASE_ANON_KEY = _anon.key;
{
    const _warn = anonKeyWarning(_anon.source);
    if (_warn) console.warn(_warn);
}


/**
 * Get the current authenticated user from localStorage
 * Uses explicit 'smarter-poker-auth' key (primary) with fallback to legacy sb-* keys
 */
// Dan-fix/authutils-exports (B-AUTH-EXPORTS-2): getAuthUserId was exported
// from authUtils.ts but missing from the .js shim. webpack resolves .js first
// for extension-free imports, so safeSupabase.ts importing getAuthUserId from
// './authUtils' was silently getting undefined.
export function getAuthUserId() {
    const u = getAuthUser();
    return u?.id || u?.user_id || null;
}

export function getAuthUser() {
    if (typeof window === 'undefined') return null;

    try {
        // PRIMARY: Use explicit storage key (set in supabase.ts)
        const explicitAuth = localStorage.getItem('smarter-poker-auth');
        if (explicitAuth) {
            const tokenData = JSON.parse(explicitAuth);
            if (tokenData?.user) {
                return tokenData.user;
            }
        }

        // FALLBACK: Legacy sb-* keys (for backwards compatibility during migration)
        const sbKeys = Object.keys(localStorage || {}).filter(
            k => k.startsWith('sb-') && k.endsWith('-auth-token')
        );

        if (sbKeys.length > 0) {
            const tokenData = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}');
            return tokenData?.user || null;
        }

        // FALLBACK 2: sp-cached-header-user (for UI context when tokens are missing, immune to navigator.locks AbortError)
        const cachedUserStr = localStorage.getItem('sp-cached-header-user');
        if (cachedUserStr) {
            const cachedUser = JSON.parse(cachedUserStr);
            if (cachedUser?.id) {
                return cachedUser;
            }
        }
    } catch (e) {
        console.warn('[AuthUtils] Error reading auth:', e);
    }

    return null;
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * BULLETPROOF USER RETRIEVAL — 3-Level Fallback Chain
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * USE THIS INSTEAD OF supabase.auth.getUser() EVERYWHERE.
 * 
 * Level 1: supabase.auth.getUser() — network call (can fail with AbortError)
 * Level 2: supabase.auth.getSession() — localStorage via Supabase (can fail with navigator.locks)
 * Level 3: getAuthUser() — direct localStorage read (ALWAYS works, immune to AbortError)
 * 
 * Usage:
 *   import { getSafeUser } from '@/lib/authUtils';
 *   const user = await getSafeUser(supabase);
 *   if (!user) { // truly not logged in }
 */
export async function getSafeUser(supabaseClient) {
    // Level 1: Try supabase.auth.getUser() (network call)
    try {
        const { data: authData } = await supabaseClient.auth.getUser();
        const user = authData?.user;
        if (user) return user;
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    // Level 2: Try supabase.auth.getSession() (localStorage via Supabase)
    try {
        const { data: { session } } = await supabaseClient.auth.getSession();
        if (session?.user) return session.user;
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    // Level 3: Direct localStorage read (NEVER fails in browser)
    try {
        const localUser = getAuthUser();
        if (localUser?.id) return localUser;
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    return null; // Truly not logged in
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * RESILIENT AUTH GATE — Wait for auth before deciding to redirect
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * USE THIS for page-level auth guards. Unlike getAccessToken() which is a
 * one-shot localStorage read (races with Supabase SDK token refresh),
 * this function waits for the session to stabilize first.
 * 
 * Usage:
 *   const user = await ensureAuthReady(supabase);
 *   if (!user) router.push('/auth/login');
 */
export async function ensureAuthReady(supabaseClient) {
    // 1. Immediate localStorage check (instant, no network)
    const immediate = getAuthUser();
    if (immediate?.id) return immediate;

    // 2. Wait for Supabase SDK session resolution (handles refresh cycles)
    try {
        const { data: { session } } = await supabaseClient.auth.getSession();
        if (session?.user) return session.user;
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    // 3. Brief wait then retry localStorage (SDK may write async after getSession resolves)
    await new Promise(r => setTimeout(r, 300));
    const retried = getAuthUser();
    if (retried?.id) return retried;

    // 4. Last resort — full getSafeUser chain (includes getUser network call)
    const safeUser = await getSafeUser(supabaseClient);
    if (safeUser?.id) return safeUser;

    // 5. Session backup recovery — restores from backup if primary was corrupted
    try {
        const restored = restoreSessionBackup();
        if (restored) {
            const backupUser = getAuthUser();
            if (backupUser?.id) {
                console.debug('[authUtils] Session recovered from backup');
                return backupUser;
            }
        }
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    return null; // Truly not logged in
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * useRequireAuth() — Drop-in hook for protected pages
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Replaces the fragile pattern:
 *   const token = getAccessToken();
 *   if (!token) router.push('/auth/login');
 * 
 * With:
 *   const { user, checking } = useRequireAuth('/hub/commander/services');
 *   if (checking) return <SkeletonLoader />;
 * 
 * Features:
 *  - 5-layer auth resolution via ensureAuthReady()
 *  - sessionStorage fast-path for same-session page navigation
 *  - Cross-tab sync: auto-redirects to login if auth is cleared in another tab
 *  - Session backup on success: keeps backup fresh for recovery
 *  - Auth singleton: deduplicates concurrent ensureAuthReady() calls
 */

// Global singleton to deduplicate concurrent auth checks (#8)
let _authPromise = null;
function getAuthOnce(sb) {
    if (!_authPromise) {
        _authPromise = ensureAuthReady(sb).finally(() => { _authPromise = null; });
    }
    return _authPromise;
}

export function useRequireAuth(redirectPath) {
    const [user, setUser] = useState(null);
    const [checking, setChecking] = useState(true);
    const router = useRouter();
    // The latest path, not the first render's: a static page does not know its own
    // query until router.isReady, so ?step= and ?next= were lost at the sign-in page.
    const returnTo = useRef(null);
    returnTo.current = redirectPath || router.asPath;

    useEffect(() => {
        let cancelled = false;
        (async () => {
            // Fast-path: If auth was already confirmed this session, skip full check
            if (typeof window !== 'undefined' && sessionStorage.getItem('sp_auth_confirmed')) {
                const cached = getAuthUser();
                if (cached?.id) {
                    if (!cancelled) {
                        setUser(cached);
                        setChecking(false);
                    }
                    return;
                }
                // Cached flag exists but user is gone — clear and do full check
                sessionStorage.removeItem('sp_auth_confirmed');
            }

            // Full check with singleton deduplication (#8)
            const { supabase: sb } = await import('./supabase');
            let u = await getAuthOnce(sb);
            if (cancelled) return;
            // Audit-fix/auth-localstorage-fallback (2026-05-12): ensureAuthReady
            // has been observed returning null even when localStorage holds a
            // valid session — likely a race with the SDK's async hydration on
            // cold loads. Before redirecting to /auth/login (which destroys
            // any in-progress UI state via the PageErrorBoundary remount),
            // do one final sync localStorage read. If we find a user, treat
            // them as authenticated.
            if (!u) {
                try {
                    await new Promise(r => setTimeout(r, 200));
                    if (cancelled) return;
                    const lastChance = getAuthUser();
                    if (lastChance?.id) {
                        u = lastChance;
                        console.debug('[useRequireAuth] recovered via localStorage fallback');
                    }
                } catch (_) { /* fall through to redirect */ }
            }
            if (!u) {
                router.push('/auth/login?redirect=' + encodeURIComponent(returnTo.current));
            } else {
                setUser(u);
                // Set fast-path flag for subsequent page loads in this session
                if (typeof window !== 'undefined') {
                    sessionStorage.setItem('sp_auth_confirmed', '1');
                }
                // Keep session backup fresh on every successful auth (#7)
                try { backupSession(); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
            }
            setChecking(false);
        })();
        return () => { cancelled = true; };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Cross-tab auth sync: auto-redirect if auth is cleared in another tab (#1)
    useEffect(() => {
        if (typeof window === 'undefined') return;
        let cancelled = false;
        // Fix/auth-refresh-race-client: do NOT treat the disappearance of the
        // shared 'smarter-poker-auth' key as proof of a logout. The Supabase
        // SDK transiently REMOVES and then REWRITES that key while performing
        // a token refresh, and the `storage` event fires on every other tab
        // during that gap with `newValue === null`. Reacting to the removal
        // instantly turned a single refresh blip into a full cross-tab
        // logout: every open tab bounced to /auth/login?redirect=... while
        // the session was in fact perfectly valid a few hundred ms later.
        //
        // Instead we RE-VERIFY before acting: wait ~400ms for the SDK to
        // finish rewriting the key, re-read getAuthUser(), and if it is still
        // absent try restoreSessionBackup() (defined below in this same file)
        // and re-read once more. Only when the user is STILL gone after all
        // of that do we consider it a real cross-tab logout and redirect.
        // The `cancelled` flag lets the effect cleanup abort a pending
        // re-verify so an unmounted component never navigates.
        const handleStorage = async (e) => {
            if (e.key === 'smarter-poker-auth' && !e.newValue) {
                // Possible transient clear during SDK token refresh — re-verify
                await new Promise(r => setTimeout(r, 400));
                if (cancelled) return;

                let stillThere = getAuthUser();
                if (!stillThere?.id) {
                    try { restoreSessionBackup(); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
                    if (cancelled) return;
                    stillThere = getAuthUser();
                }

                if (stillThere?.id) {
                    // Refresh blip, not a logout — leave this tab alone
                    console.debug('[useRequireAuth] transient auth clear ignored (session still valid after re-verify)');
                    return;
                }

                // Auth really was cleared in another tab — redirect to login
                setUser(null);
                sessionStorage.removeItem('sp_auth_confirmed');
                const target = redirectPath || router.asPath;
                router.push('/auth/login?redirect=' + encodeURIComponent(target));
            }
        };
        window.addEventListener('storage', handleStorage);
        return () => {
            cancelled = true;
            window.removeEventListener('storage', handleStorage);
        };
    }, [redirectPath, router]);

    return { user, checking };
}

/**
 * Get the current session token for authenticated requests
 * Uses explicit 'smarter-poker-auth' key (primary) with fallback to legacy sb-* keys
 */
export function getSessionToken() {
    if (typeof window === 'undefined') return null;

    try {
        // PRIMARY: Use explicit storage key
        const explicitAuth = localStorage.getItem('smarter-poker-auth');
        if (explicitAuth) {
            const tokenData = JSON.parse(explicitAuth);
            if (tokenData?.access_token) {
                return tokenData.access_token;
            }
        }

        // FALLBACK: Legacy sb-* keys
        const sbKeys = Object.keys(localStorage || {}).filter(
            k => k.startsWith('sb-') && k.endsWith('-auth-token')
        );

        if (sbKeys.length > 0) {
            const tokenData = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}');
            return tokenData?.access_token || null;
        }
    } catch (e) {
        console.warn('[AuthUtils] Error reading token:', e);
    }

    return null;
}

/**
 * Get the access token for authenticated API calls.
 * Alias for getSessionToken — matches the .ts file export name
 * Both files must export this for dynamic import() consistency.
 */
export function getAccessToken() {
    return getSessionToken();
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * authedFetch — Drop-in replacement for fetch() that auto-injects Bearer token
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * USE THIS for internal /api/ route calls instead of raw fetch().
 * Automatically adds Authorization header from getAccessToken().
 * On 401, clears fast-path cache so next page load does full auth check.
 * 
 * Usage:
 *   import { authedFetch } from '@/lib/authUtils';
 *   const res = await authedFetch('/api/training/save-session', {
 *       method: 'POST',
 *       body: JSON.stringify({ gameId: 'foo', ... })
 *   });
 */
async function performAuthedFetch(url, requestOptions = {}) {
    // `anonymous: true` asks the same transport (deadline included) for a
    // deliberately signed-out read: used when a public Training page's stored
    // session could not be refreshed and the shared content should still load
    // (Dan, 2026-10-12: the training reference pages are open to everyone).
    const { anonymous = false, ...options } = requestOptions || {};
    const token = anonymous ? null : getAccessToken();
    const headers = {
        ...(options.headers || {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };
    // Auto-add Content-Type for JSON bodies if not already set
    if (options.body && typeof options.body === 'string' && !headers['Content-Type']) {
        headers['Content-Type'] = 'application/json';
    }
    const response = await fetch(url, { ...options, headers });

    // On 401, attempt silent token refresh and retry ONCE
    if (response.status === 401 && token) {
        try {
            const { supabase: sb } = await import('./supabase');
            const { data } = await sb.auth.refreshSession();
            if (data?.session?.access_token) {
                // Retry with fresh token
                const retryHeaders = {
                    ...(options.headers || {}),
                    Authorization: `Bearer ${data.session.access_token}`,
                };
                if (options.body && typeof options.body === 'string' && !retryHeaders['Content-Type']) {
                    retryHeaders['Content-Type'] = 'application/json';
                }
                const retryResponse = await fetch(url, { ...options, headers: retryHeaders });
                if (retryResponse.status !== 401) {
                    return retryResponse; // Refresh worked
                }
            }
        } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

        // Refresh didn't help — clear fast-path so next page does full auth
        try { sessionStorage.removeItem('sp_auth_confirmed'); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        console.warn(`[authedFetch] 401 on ${url} - token refresh failed`);
    }

    return response;
}

// REFUSED-REQUESTS-EXPLAIN-AND-RETRY-1: a 429 from any route outside the
// self-handled families (src/lib/refusedRequest.mjs) is answered here once for
// every caller. A read waits out the time the server named and is sent again
// (bounded); a write is never re-sent and comes back with a plain sentence in
// `error` instead of the limiter's raw text.
const refusalAwareAuthedFetch = createRefusalAwareFetch((url, options) => performAuthedFetch(url, options));

export async function authedFetch(url, options = {}) {
    if (!isBoundedTrainingApiUrl(url) || trainingDeadlineIsActive(options.signal)) {
        return refusalAwareAuthedFetch(url, options);
    }

    return boundedTrainingFetch(
        url,
        options,
        TRAINING_REQUEST_TIMEOUT_MS,
        (_input, boundedOptions) => performAuthedFetch(url, boundedOptions),
    );
}

/**
 * ═══════════════════════════════════════════════════════════════════════════
 * createAuthedFetcher — SWR-compatible fetcher with auto auth
 * ═══════════════════════════════════════════════════════════════════════════
 * 
 * Drop-in replacement for SWR's default fetcher. Auto-adds Bearer token.
 * 
 * Usage:
 *   import { createAuthedFetcher } from '@/lib/authUtils';
 *   const { data } = useSWR('/api/training/challenges', createAuthedFetcher());
 * 
 * Or for JSON parsing:
 *   const fetcher = createAuthedFetcher();
 *   const { data } = useSWR(key, fetcher);
 */
export function createAuthedFetcher() {
    return async (url) => {
        const res = await authedFetch(url);
        if (!res.ok) {
            const err = new Error(`HTTP ${res.status}`);
            err.status = res.status;
            throw err;
        }
        return res.json();
    };
}


/**
 * Fetch data from Supabase REST API with authentication
 * Bypasses supabase-js client to avoid AbortError
 */
export async function fetchWithAuth(endpoint, options = {}) {
    const sessionToken = getSessionToken();
    const authToken = sessionToken || SUPABASE_ANON_KEY;

    const url = endpoint.startsWith('http') ? endpoint : `${SUPABASE_URL}${endpoint}`;

    const response = await fetch(url, {
        ...options,
        headers: {
            'apikey': SUPABASE_ANON_KEY,
            'Authorization': `Bearer ${authToken}`,
            'Content-Type': 'application/json',
            'Prefer': options.prefer || 'return=representation',
            ...options.headers,
        },
    });

    if (!response.ok) {
        const error = await response.text();
        throw new Error(`HTTP ${response.status}: ${error}`);
    }

    return response.json();
}

/**
 * Query profiles table
 */
export async function queryProfiles(userId, select = '*') {
    const data = await fetchWithAuth(
        `/rest/v1/profiles?id=eq.${userId}&select=${encodeURIComponent(select)}`
    );
    return data[0] || null;
}

/**
 * Query user diamond balance from user_diamond_balance table
 */
export async function queryDiamondBalance(userId) {
    try {
        const data = await fetchWithAuth(
            `/rest/v1/user_diamond_balance?user_id=eq.${userId}&select=balance`
        );
        return data[0]?.balance || 0;
    } catch (e) {
        console.warn('[AuthUtils] Diamond balance fetch error:', e);
        return 0;
    }
}

/**
 * Query social posts with pagination
 */
export async function querySocialPosts(offset = 0, limit = 10) {
    const params = new URLSearchParams({
        select: 'id,content,content_type,media_urls,like_count,comment_count,share_count,created_at,author_id,link_url,link_title,link_description,link_image,link_site_name',
        or: '(visibility.eq.public,visibility.is.null)',
        order: 'created_at.desc',
        offset: offset.toString(),
        limit: limit.toString()
    });

    return fetchWithAuth(`/rest/v1/social_posts?${params}`);
}

/**
 * Query any table with flexible parameters
 */
export async function queryTable(table, params = {}) {
    const queryParams = new URLSearchParams();

    for (const [key, value] of Object.entries(params || {})) {
        queryParams.append(key, value.toString());
    }

    return fetchWithAuth(`/rest/v1/${table}?${queryParams}`);
}

/**
 * Insert data into a table
 */
export async function insertIntoTable(table, data) {
    return fetchWithAuth(`/rest/v1/${table}`, {
        method: 'POST',
        body: JSON.stringify(data),
        prefer: 'return=representation'
    });
}

/**
 * Update data in a table
 */
export async function updateTable(table, match, data) {
    const matchParams = new URLSearchParams();
    for (const [key, value] of Object.entries(match || {})) {
        matchParams.append(key, `eq.${value}`);
    }

    return fetchWithAuth(`/rest/v1/${table}?${matchParams}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
        prefer: 'return=representation'
    });
}

/**
 * React hook for getting current user with auto-refresh
 * Listens for cross-tab storage changes for session sync
 */
export function useAuthUser() {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const authUser = getAuthUser();
        setUser(authUser);
        setLoading(false);

        // Listen for storage changes (cross-tab auth sync)
        const handleStorage = (e) => {
            // Listen for both explicit key and legacy keys
            if (e.key === 'smarter-poker-auth' ||
                (e.key?.startsWith('sb-') && e.key?.endsWith('-auth-token'))) {
                setUser(getAuthUser());
            }
        };

        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, []);

    return { user, loading };
}

// (imports moved to top of file)


// ═══════════════════════════════════════════════════════════════════════════
// 🛡️ SESSION BACKUP / RESTORE — Last line of defense against accidental logout
// ═══════════════════════════════════════════════════════════════════════════
const AUTH_STORAGE_KEY = 'smarter-poker-auth';
const AUTH_BACKUP_KEY = 'smarter-poker-auth-backup';
const BACKUP_TTL_MS = 30 * 60 * 1000; // 30 minutes

/**
 * Backup the current session to a separate localStorage key.
 */
export function backupSession() {
    if (typeof window === 'undefined') return;
    try {
        const current = localStorage.getItem(AUTH_STORAGE_KEY);
        if (current) {
            localStorage.setItem(AUTH_BACKUP_KEY, JSON.stringify({
                session: current,
                timestamp: Date.now(),
            }));
        }
    } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
}

/**
 * Attempt to restore the session from backup.
 * Returns true if restoration succeeded, false otherwise.
 */
export function restoreSessionBackup() {
    if (typeof window === 'undefined') return false;
    try {
        const backup = localStorage.getItem(AUTH_BACKUP_KEY);
        if (!backup) return false;

        const { session, timestamp } = JSON.parse(backup);
        if (Date.now() - timestamp > BACKUP_TTL_MS) {
            localStorage.removeItem(AUTH_BACKUP_KEY);
            return false;
        }

        if (session && !localStorage.getItem(AUTH_STORAGE_KEY)) {
            localStorage.setItem(AUTH_STORAGE_KEY, session);
            console.debug('[authUtils] 🛡️ Session restored from backup');
            return true;
        }
        return false;
    } catch (e) {
        return false;
    }
}

/**
 * Check if a session backup exists and is still valid.
 */
export function hasSessionBackup() {
    if (typeof window === 'undefined') return false;
    try {
        const backup = localStorage.getItem(AUTH_BACKUP_KEY);
        if (!backup) return false;
        const { timestamp } = JSON.parse(backup);
        return (Date.now() - timestamp) < BACKUP_TTL_MS;
    } catch (e) { return false; }
}

/**
 * Clear all auth data from localStorage.
 * HARDENED: Creates a backup before clearing so we can recover from accidental logouts.
 * Use force=true for sovereign (user-initiated) logout to skip backup.
 */
export function clearAuth(force = false) {
    if (typeof window === 'undefined') return;
    // Whose state this is, read before the session below is removed.
    // src/lib/accountState.mjs publishes itself on globalThis (it is loaded on
    // every page by the request-cache provider and is not imported here).
    const accountState = globalThis.__spAccountState || null;
    let accountOwnerBefore = null;
    try { accountOwnerBefore = accountState ? (accountState.accountOwner() || accountState.sessionUserId()) : null; } catch (_) { accountOwnerBefore = null; }

    try {
        if (!force) {
            backupSession();
        } else {
            localStorage.removeItem(AUTH_BACKUP_KEY);
        }

        localStorage.removeItem(AUTH_STORAGE_KEY);
        // Clear fast-path flag so useRequireAuth does full check after logout
        try { sessionStorage.removeItem('sp_auth_confirmed'); } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        const sbKeys = Object.keys(localStorage || {}).filter(
            k => k.startsWith('sb-') && k.endsWith('-auth-token')
        );
        sbKeys.forEach(k => localStorage.removeItem(k));
    } catch (e) {
        console.warn('[authUtils] Error clearing auth:', e);
    }
    // A user-initiated sign-out also puts the account's own state away, so
    // the next person on this device is not shown it (src/lib/accountState.mjs).
    if (force && accountState && accountOwnerBefore) {
        try { accountState.clearAccountStorage({ ownerId: accountOwnerBefore }); } catch (_) { /* never block sign-out */ }
        try { void accountState.clearAccountCaches({}); } catch (_) { /* never block sign-out */ }
    }
}

export default {
    getAuthUser,
    getSafeUser,
    ensureAuthReady,
    useRequireAuth,
    getSessionToken,
    getAccessToken,
    authedFetch,
    createAuthedFetcher,
    fetchWithAuth,
    queryProfiles,
    queryDiamondBalance,
    querySocialPosts,
    queryTable,
    insertIntoTable,
    updateTable,
    useAuthUser,
    backupSession,
    restoreSessionBackup,
    hasSessionBackup,
    clearAuth,
    isAuthenticated,
    getFreshAccessToken,
    getAuthToken,
    SUPABASE_URL,
    SUPABASE_ANON_KEY
};

/**
 * isAuthenticated — returns true if a user is logged in.
 */
export function isAuthenticated() {
    return getAuthUser() !== null;
}

/**
 * getAuthToken — alias for getAccessToken(). Legacy name.
 */
export function getAuthToken() {
    return getAccessToken();
}

// ═══════════════════════════════════════════════════════════════════════════
// getFreshAccessToken — fresh token for long-lived flows
// ═══════════════════════════════════════════════════════════════════════════
//
// ── 2026-09-01: THIS FUNCTION NO LONGER REFRESHES BY HAND. ────────────────
//
// It used to POST directly to
//     ${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token
// with the stored refresh_token, then write the response back into the shared
// 'smarter-poker-auth' key as a hand-assembled six-field session object.
//
// PR #1198 removed exactly this code from the sibling module
// src/lib/authUtils.ts, but missed this copy. It was the worst of the five
// concurrent refreshers in the estate, for two independent reasons:
//
//   1. IT BYPASSED THE WEB LOCK. The Supabase SDK serialises refreshes across
//      tabs and across the Hub/Club-Arena split with navigator.locks. A raw
//      fetch() acquires nothing. Supabase refresh tokens ROTATE — the stored
//      value dies the instant any refresh succeeds — so this POST regularly
//      presented a token another refresher had already spent, producing
//      `Invalid Refresh Token: Refresh Token Not Found`.
//
//   2. IT PERSISTED A PARTIAL SESSION. It reconstructed the session from six
//      hand-picked fields and clobbered whatever the SDK had written. Anything
//      the SDK expected but that shape omitted was silently dropped, and a
//      truncated/absent refresh_token in the shared key is the likely source
//      of `crypto: refresh token length is not valid`.
//
// next.config.js aliases authUtils.js -> authUtils.ts, so under webpack this
// module is shadowed. That alias is not a safety guarantee: it has already
// been observed hiding the opposite problem (see the ensureAuthReady note in
// authUtils.ts, where the .ts stub shadowed the working .js implementation),
// and anything resolving outside webpack — node, jest, ts-node, an explicit
// `./authUtils.js` import — lands here.
//
// ALL REFRESHING NOW GOES THROUGH THE SDK. `supabase.auth.getSession()`
// refreshes when the token is near expiry, does it under the Web Lock, and
// persists the FULL session itself. Do not hand-roll this again — a second
// refresher sharing one rotating token is a race, not a fallback.
//
// Strategy (identical to authUtils.ts):
//   1. Decode the current JWT's exp claim. If exp > now + 60s buffer,
//      return the existing token (no refresh, no network call at all).
//   2. Otherwise ask the SDK for the session and hand back its access_token.
//   3. Return null if the SDK cannot produce one — caller decides what to do.
let _inFlightRefresh = null;
export async function getFreshAccessToken() {
    if (typeof window === 'undefined') return null;
    const current = getAccessToken();
    if (!current) return null;

    // Decode JWT exp claim — 60-second safety buffer so we don't hand out a
    // token that is about to expire mid-request.
    try {
        const parts = current.split('.');
        if (parts.length === 3) {
            const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
            const exp = payload.exp;
            if (exp && exp * 1000 > Date.now() + 60_000) return current; // Still valid
        }
    } catch (_) { /* ignore decode errors */ }

    // BUG-HUNT-10: coalesce concurrent callers. The SDK's Web Lock serialises
    // across tabs — this collapses the in-tab burst before it reaches the lock.
    if (_inFlightRefresh) return _inFlightRefresh;
    _inFlightRefresh = (async () => {
        try {
            // getSession() refreshes when near expiry, under the Web Lock, and
            // writes the complete session back to storage itself. This is the
            // ONLY sanctioned refresh path in this module.
            const { supabase: sb } = await import('./supabase');
            const { data } = await sb.auth.getSession();
            return data?.session?.access_token ?? null;
        } catch (_) {
            console.warn('[authUtils] getFreshAccessToken failed:', _?.message || _);
            return null;
        }
    })().finally(() => { _inFlightRefresh = null; });
    return _inFlightRefresh;
}

// ═══════════════════════════════════════════════════════════════════════════
// 🚀 MODULE BOOTSTRAP — Pre-seed sp_auth_confirmed fast-path flag
// ═══════════════════════════════════════════════════════════════════════════
// Problem: useRequireAuth() checks sessionStorage('sp_auth_confirmed') as a
// fast-path to skip the slow ensureAuthReady() async chain. But this flag
// is only SET after the FIRST successful useRequireAuth call completes.
// 
// Result: A user who just logged in and navigates directly to any auth-gated
// Commander page (services, profile, rewards, etc.) triggers a full async
// auth check including supabase.auth.getSession() — which can race, throw
// AbortError, or simply take >200ms — and the user sees a redirect to login
// even though their session is valid in localStorage.
//
// Fix: At module load time (browser only), synchronously check if a valid
// session exists in localStorage. If yes, pre-seed the flag so useRequireAuth
// uses the instant fast-path for the entire session without an async round-trip.
// ═══════════════════════════════════════════════════════════════════════════
if (typeof window !== 'undefined') {
    try {
        const _bootstrapSession = localStorage.getItem('smarter-poker-auth');
        if (_bootstrapSession) {
            const _parsed = JSON.parse(_bootstrapSession);
            if (_parsed?.access_token && _parsed?.user?.id) {
                sessionStorage.setItem('sp_auth_confirmed', '1');
            }
        }
    } catch (_) {
        // Non-fatal: if localStorage is blocked or parse fails, useRequireAuth
        // falls back to the normal async chain — no user-visible impact.
    }
}

/**
 * Send the browser to the second-factor challenge and bring it back to the
 * page it was on. Mirrors redirectToMfaChallenge in authUtils.ts (2026-12-08):
 * imports of '../lib/authUtils' resolve to this file, so the /admin console's
 * useOperatorFetch finds the redirect here. One URL, written the same way in
 * both files. Returns true when a redirect was started.
 */
export function redirectToMfaChallenge() {
    if (typeof window === 'undefined') return false;
    const next = encodeURIComponent(window.location.pathname + window.location.search);
    window.location.assign(`/auth/mfa?stepup=1&next=${next}`);
    return true;
}
