/**
 * chunkRecovery — shared stale-chunk detection and reload budgeting
 * ═══════════════════════════════════════════════════════════════════════════
 * After a Vercel deploy the previous build's JS chunks 404. A page that was
 * already open then dies the moment it touches a dynamic import.
 *
 * ChunkLoadRecovery listens on window 'error' and 'unhandledrejection' and
 * reloads. That works for an uncaught failure -- but a React error boundary
 * CATCHES the error, and a caught error never reaches those listeners. So the
 * one case where the user is staring at a dead screen ("... Temporarily
 * Unavailable") was precisely the case the recovery could not see.
 *
 * These helpers are the shared half. ChunkLoadRecovery uses them for the
 * window-level path; HubErrorBoundary and PageErrorBoundary use them from
 * componentDidCatch so a boundary-caught chunk error recovers the same way.
 * One reload budget, shared across all three, so they cannot loop against
 * each other.
 * ═══════════════════════════════════════════════════════════════════════════
 */

const RELOAD_COUNTER_KEY = 'chunk_reload_count';
const RELOAD_TIMESTAMP_KEY = 'chunk_reload_timestamp';
const TDZ_SESSION_KEY = 'sp_stale_bundle_tdz_reload_attempted';
const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;
const MAX_RELOADS = 2;
const RELOAD_WINDOW_MS = 60000;

export function isChunkError(error) {
    if (!error) return false;
    const msg = String(error.message || error).toLowerCase();
    return (
        msg.includes('loading chunk') ||
        msg.includes('chunkloaderror') ||
        msg.includes('loading css chunk') ||
        msg.includes('failed to fetch dynamically imported module') ||
        msg.includes('error loading dynamically imported module') ||
        msg.includes('importing a module script failed') ||
        error.name === 'ChunkLoadError'
    );
}

/**
 * True when an error matches the Temporal Dead Zone ReferenceError signature
 * produced by mixed/stale webpack chunk bundles after a production deploy
 * (Chrome/V8: "Cannot access 'X' before initialization",
 * Firefox: "can't access lexical declaration 'X' before initialization",
 * Safari: "Cannot access uninitialized variable").
 */
export function isStaleBundleTdzError(error) {
    if (!error) return false;
    const name = String(error.name || '');
    const msg = String(error.message || error);
    const isTdzMessage =
        /cannot access\s+['"`]?[^'"`\s]+['"`]?\s+before initialization/i.test(msg) ||
        /can't access lexical declaration\s+['"`]?[^'"`\s]+['"`]?\s+before initialization/i.test(msg) ||
        /cannot access uninitialized variable/i.test(msg);
    if (!isTdzMessage) return false;
    return !name || name === 'ReferenceError' || name === 'Error';
}

function getClientBuildSha() {
    try {
        // Direct member access so Next.js / webpack DefinePlugin statically inlines the SHA.
        const raw = process.env.BUILD_COMMIT_SHA || process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA || '';
        const trimmed = String(raw).trim();
        if (HEX_SHA_RE.test(trimmed)) return trimmed;
    } catch (_) { /* ignore */ }
    return null;
}

/**
 * Guarded once-per-session auto-reload for stale-bundle TDZ crashes.
 * Only reloads when:
 *   1. `error` matches `isStaleBundleTdzError(error)`,
 *   2. this session has not already attempted a TDZ reload,
 *   3. `/api/health` returns a live `commitSha` that differs from the tab's build SHA
 *      (proving the tab is stale rather than hitting a live code bug), and
 *   4. the shared `canAutoReload()` budget permits a reload.
 */
export async function tryStaleBundleTdzReload(
    error,
    {
        fetchImpl = typeof fetch === 'function' ? fetch : null,
        currentBuildSha = getClientBuildSha(),
        storage = typeof window !== 'undefined' ? window.sessionStorage : null,
        canReloadFn = canAutoReload,
        onBeforeReload = null,
        onReload = () => {
            if (typeof window !== 'undefined') {
                setTimeout(() => window.location.reload(), 1200);
            }
        },
    } = {},
) {
    if (!isStaleBundleTdzError(error)) return false;
    const localSha = String(currentBuildSha || '').trim();
    if (!HEX_SHA_RE.test(localSha) || typeof fetchImpl !== 'function') return false;

    try {
        if (storage && storage.getItem(TDZ_SESSION_KEY) === '1') return false;
    } catch (_) {
        return false;
    }

    try {
        const resp = await fetchImpl('/api/health', { cache: 'no-store' });
        if (!resp || !resp.ok) return false;
        const data = await resp.json().catch(() => null);
        const liveSha = String(data?.commitSha || data?.version || '').trim();
        if (!HEX_SHA_RE.test(liveSha)) return false;
        if (liveSha.toLowerCase() === localSha.toLowerCase()) return false;

        try {
            if (storage) storage.setItem(TDZ_SESSION_KEY, '1');
        } catch (_) {
            return false;
        }
        if (!canReloadFn()) return false;
        if (typeof onBeforeReload === 'function') onBeforeReload();
        onReload();
        return true;
    } catch (_) {
        return false;
    }
}

/**
 * Returns true and spends one unit of the reload budget, or false when the
 * budget is exhausted. Two reloads per 60s -- enough to pick up a fresh build,
 * not enough to loop forever on a genuinely broken deploy.
 */
export function canAutoReload() {
    if (typeof window === 'undefined') return false;

    try {
        const count = parseInt(localStorage.getItem(RELOAD_COUNTER_KEY) || '0', 10);
        const timestamp = parseInt(localStorage.getItem(RELOAD_TIMESTAMP_KEY) || '0', 10);
        const now = Date.now();

        if (now - timestamp > RELOAD_WINDOW_MS) {
            localStorage.setItem(RELOAD_COUNTER_KEY, '1');
            localStorage.setItem(RELOAD_TIMESTAMP_KEY, String(now));
            return true;
        }

        if (count < MAX_RELOADS) {
            localStorage.setItem(RELOAD_COUNTER_KEY, String(count + 1));
            return true;
        }

        return false;
    } catch (_) {
        return false; // localStorage unavailable (private browsing)
    }
}

export default { isChunkError, isStaleBundleTdzError, canAutoReload, tryStaleBundleTdzReload };
