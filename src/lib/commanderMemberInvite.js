/**
 * CLUB COMMANDER MEMBER INVITE CLIENT HELPER
 * ═══════════════════════════════════════════════════════════════════════════
 * Carries a Club Commander member invitation token across signup / sign-in /
 * email verification / phone verification so newly created or signed-in
 * Smarter.Poker accounts are automatically linked to their club member
 * record and follow the club.
 *
 * Pure browser/universal module: zero Node builtins (must stay safe for
 * client bundles under __tests__/client-bundles-never-import-node-crypto).
 */
import { isSafeRedirectPath } from './security/safeRedirect.mjs';

export const COMMANDER_MEMBER_INVITE_STORAGE_KEY = 'sp_commander_member_invite';
export const COMMANDER_INVITE_TOKEN_RE = /^[A-Za-z0-9_-]{24,128}$/;

const CLUB_INVITE_PREFIX = '/club-invite/';
const PROFILE_EDIT_PATH = '/hub/profile-edit';
const CLUB_ARENA_PREFIX = '/hub/club-arena/';
const SOCIAL_PAGES_PATH = '/hub/social-pages';
const HOME_GAMES_PREFIX = '/hub/home-games/';
const VENUES_PREFIX = '/hub/venues/';
const DOT_SEGMENT_RE = /(^|\/)(\.|%2e){2}(\/|\?|#|$)/i;

/**
 * Validates the raw URL token format issued for commander_member_invites.
 */
export function isCommanderInviteToken(value) {
    return typeof value === 'string' && COMMANDER_INVITE_TOKEN_RE.test(value.trim());
}

export function normalizeCommanderInviteToken(value) {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return COMMANDER_INVITE_TOKEN_RE.test(trimmed) ? trimmed : null;
}

/**
 * Strict open-redirect guard for post-auth invite / onboarding destinations.
 * Allows ONLY relative single-slash same-origin paths starting with:
 *   - /club-invite/
 *   - /hub/profile-edit (exact, or followed by /, ?, or #)
 *   - /hub/club-arena/
 * Rejects protocol-relative URLs, backslashes, control characters, dot
 * traversal segments (plain or percent-encoded), and arbitrary off-prefix paths.
 */
export function safePostAuthInvitePath(raw) {
    if (typeof raw !== 'string') return null;
    if (!isSafeRedirectPath(raw)) return null;
    if (DOT_SEGMENT_RE.test(raw)) return null;

    if (raw.startsWith(CLUB_INVITE_PREFIX)) {
        return raw;
    }
    if (
        raw === PROFILE_EDIT_PATH
        || raw.startsWith(`${PROFILE_EDIT_PATH}?`)
        || raw.startsWith(`${PROFILE_EDIT_PATH}#`)
        || raw.startsWith(`${PROFILE_EDIT_PATH}/`)
    ) {
        return raw;
    }
    if (raw.startsWith(CLUB_ARENA_PREFIX)) {
        return raw;
    }
    return null;
}

/**
 * Strict open-redirect guard for club / home-game / venue destinations returned
 * by POST /api/commander-invite/claim (`club_url` and `clubs_url`).
 */
export function safeCommanderClubPath(raw) {
    if (typeof raw !== 'string') return null;
    if (!isSafeRedirectPath(raw)) return null;
    if (DOT_SEGMENT_RE.test(raw)) return null;

    if (
        raw === SOCIAL_PAGES_PATH
        || raw.startsWith(`${SOCIAL_PAGES_PATH}/`)
        || raw.startsWith(`${SOCIAL_PAGES_PATH}?`)
        || raw.startsWith(`${SOCIAL_PAGES_PATH}#`)
    ) {
        return raw;
    }
    if (raw.startsWith(HOME_GAMES_PREFIX) || raw.startsWith(VENUES_PREFIX)) {
        return raw;
    }
    return null;
}

function getStorages(options = {}) {
    if (typeof window === 'undefined' && !options.localStorage && !options.sessionStorage) {
        return { ls: null, ss: null };
    }
    let ls = options.localStorage ?? null;
    let ss = options.sessionStorage ?? null;
    if (!ls && typeof window !== 'undefined') {
        try { ls = window.localStorage || null; } catch { ls = null; }
    }
    if (!ss && typeof window !== 'undefined') {
        try { ss = window.sessionStorage || null; } catch { ss = null; }
    }
    return { ls, ss };
}

/**
 * Persists a validated commander member invite token in both localStorage
 * and sessionStorage so it survives OAuth redirects, email confirmation tabs,
 * and SPA transitions.
 */
export function savePendingCommanderInvite(token, options = {}) {
    const normalized = normalizeCommanderInviteToken(token);
    if (!normalized) return null;
    const { ls, ss } = getStorages(options);
    try { ls?.setItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY, normalized); } catch { /* private browsing */ }
    try { ss?.setItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY, normalized); } catch { /* private browsing */ }
    return normalized;
}

/**
 * Reads any pending commander member invite token from sessionStorage or
 * localStorage. Returns null if absent or malformed.
 */
export function readPendingCommanderInvite(options = {}) {
    const { ls, ss } = getStorages(options);
    let raw = null;
    try { raw = ss?.getItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY) || null; } catch { /* ignore */ }
    if (!raw) {
        try { raw = ls?.getItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY) || null; } catch { /* ignore */ }
    }
    return normalizeCommanderInviteToken(raw);
}

/** Alias for readPendingCommanderInvite. */
export const getPendingCommanderInvite = readPendingCommanderInvite;

/**
 * Clears any pending commander member invite token from both storages.
 */
export function clearPendingCommanderInvite(options = {}) {
    const { ls, ss } = getStorages(options);
    try { ls?.removeItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY); } catch { /* ignore */ }
    try { ss?.removeItem(COMMANDER_MEMBER_INVITE_STORAGE_KEY); } catch { /* ignore */ }
}

/**
 * Statuses that are final for a token and should clear browser storage.
 * HTTP 403 with `requiresMfa === true` is NOT terminal: the token stays saved
 * in storage so it claims immediately after the user finishes MFA.
 */
function isTerminalClaimStatus(status, data = null) {
    if (status === 403 && data?.requiresMfa === true) {
        return false;
    }
    return (
        (status >= 200 && status < 300)
        || status === 400
        || status === 403
        || status === 404
        || status === 409
        || status === 410
    );
}

/**
 * Claims any pending commander member invite for the signed-in user.
 * Calls POST /api/commander-invite/claim with Authorization: Bearer <accessToken>
 * and credentials: 'include' (so MFA cookies travel with the request), clears
 * stored token on success or terminal 403/404/409/410 responses (preserving
 * storage on 403 requiresMfa), and returns the parsed result (or null when
 * nothing is pending or the request fails). Never throws.
 */
export async function claimPendingCommanderInvite(accessToken, options = {}) {
    const token = normalizeCommanderInviteToken(options.token) || readPendingCommanderInvite(options);
    const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
    const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0 ? options.timeoutMs : 5000;

    if (!accessToken || !token || !fetchImpl) return null;

    let timer = null;
    let controller = null;
    try {
        if (typeof AbortController === 'function') {
            controller = new AbortController();
        }
        const requestPromise = fetchImpl('/api/commander-invite/claim', {
            method: 'POST',
            credentials: 'include',
            keepalive: true,
            ...(controller ? { signal: controller.signal } : {}),
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({ token }),
        });

        const response = await Promise.race([
            requestPromise,
            new Promise((resolve) => {
                timer = setTimeout(() => {
                    try { controller?.abort(); } catch { /* ignore */ }
                    resolve(null);
                }, timeoutMs);
            }),
        ]);

        if (!response) return null;

        const body = await response.json().catch(() => null);
        if (isTerminalClaimStatus(response.status, body)) {
            clearPendingCommanderInvite(options);
        }

        if (response.ok && body && typeof body === 'object') {
            return {
                ...body,
                httpStatus: response.status,
                requiresMfa: false,
                code: body.code || null,
            };
        }
        return {
            ok: false,
            httpStatus: response.status,
            ...(body && typeof body === 'object' ? body : {}),
            requiresMfa: Boolean(body?.requiresMfa),
            code: body?.code || null,
        };
    } catch {
        return null;
    } finally {
        if (timer) clearTimeout(timer);
    }
}
