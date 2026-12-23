/**
 * Shared Club Arena navigation helpers for World Hub surfaces.
 *
 * `/hub/club-arena` and `/hub/club-arena/:path*` are Next.js `afterFiles`
 * reverse-proxy rewrites to `https://ca-static.smarter.poker` (a separate Vite
 * SPA). Client-side Next.js `<Link>` or `router.push` / `Router.push` fetches a
 * `/_next/data/...` route manifest that does not exist for Club Arena and fails.
 * Every navigation from World Hub into `/hub/club-arena` must use a real `<a href>`
 * or `window.location.assign` / `window.location.replace`.
 */

export const CLUB_ARENA_PREFIX = '/hub/club-arena';

/**
 * Verified mounted top-level SPA routes inside Club Arena (`src/App.tsx`).
 * Singular `'club'` and singular `'tournament'` are NOT mounted in Club Arena
 * (`clubs/:clubId`, `tournaments`, `tournaments/:tournamentId`, `tournament-lobby`,
 * and `tournament-results` are) and must never appear here.
 */
export const IN_APP_CLUB_ARENA_TOP_ROUTES = Object.freeze(
    new Set([
        'achievements',
        'admin',
        'agent-dashboard',
        'agent-management',
        'agent-portal',
        'anti-cheat',
        'auth',
        'bankroll-challenge',
        'bonus-replay',
        'bonuses',
        'cashier',
        'challenges',
        'clubs',
        'clubs-list',
        'community',
        'credit-admin',
        'data',
        'dev',
        'disputes',
        'financial-incidents',
        'h',
        'hand-history',
        'hands',
        'help',
        'history',
        'i',
        'invite',
        'leaderboard',
        'Lobby',
        'lobby',
        'messages',
        'notifications',
        'play',
        'player-sessions',
        'players',
        'profile',
        'rakeback',
        'replay',
        'rewards',
        'search',
        'settings',
        'settlement-dashboard',
        'share',
        'sim',
        'stats',
        'table',
        'tournament-lobby',
        'tournament-results',
        'tournaments',
        'transactions',
        'unions',
        'waitlist',
        'wallet',
    ])
);

const SMARTER_POKER_ORIGIN_RE = /^https?:\/\/(?:www\.)?smarter\.poker(?=\/|$)/i;

function extractCandidatePath(href) {
    if (typeof href === 'string') {
        const trimmed = href.trim();
        if (!trimmed) return '';
        return trimmed.replace(SMARTER_POKER_ORIGIN_RE, '') || '/';
    }
    if (href && typeof href === 'object' && typeof href.pathname === 'string') {
        const trimmed = href.pathname.trim();
        if (!trimmed) return '';
        return trimmed.replace(SMARTER_POKER_ORIGIN_RE, '') || '/';
    }
    return '';
}

/**
 * True when `href` (string path, smarter.poker absolute URL, or Next.js UrlObject)
 * points at `/hub/club-arena` on a strict path/query/hash boundary
 * (never false-matching sibling prefixes such as `/hub/club-arena-guide`).
 */
export function isClubArenaHref(href) {
    const candidate = extractCandidatePath(href);
    if (!candidate) return false;
    return candidate === CLUB_ARENA_PREFIX || /^\/hub\/club-arena[/?#]/.test(candidate);
}

function serializeHref(target) {
    if (typeof target === 'string') return target.trim();
    if (!target || typeof target !== 'object' || typeof target.pathname !== 'string') return '';
    let out = target.pathname.trim();
    if (!out) return '';
    if (target.query && typeof target.query === 'object') {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(target.query)) {
            if (v === undefined || v === null) continue;
            if (Array.isArray(v)) {
                for (const item of v) {
                    if (item !== undefined && item !== null) params.append(k, String(item));
                }
            } else {
                params.set(k, String(v));
            }
        }
        const qs = params.toString();
        if (qs) out += (out.includes('?') ? '&' : '?') + qs;
    } else if (typeof target.search === 'string' && target.search) {
        out += target.search.startsWith('?') ? target.search : `?${target.search}`;
    }
    if (typeof target.hash === 'string' && target.hash) {
        out += target.hash.startsWith('#') ? target.hash : `#${target.hash}`;
    }
    return out;
}

/**
 * Navigate from a World Hub surface, automatically performing a full-document
 * navigation (`window.location.assign` / `replace`) for `/hub/club-arena*`
 * targets and delegating normal World Hub routes to Next.js `router`.
 */
export function navigateFromHub(
    target,
    {
        router = null,
        replace = false,
        windowObj = typeof window !== 'undefined' ? window : null,
    } = {}
) {
    const serialized = serializeHref(target);
    if (!serialized) return null;

    if (isClubArenaHref(target)) {
        const localOrSameOrigin = serialized.replace(SMARTER_POKER_ORIGIN_RE, '') || serialized;
        if (windowObj && windowObj.location) {
            if (replace && typeof windowObj.location.replace === 'function') {
                windowObj.location.replace(localOrSameOrigin);
            } else if (typeof windowObj.location.assign === 'function') {
                windowObj.location.assign(localOrSameOrigin);
            } else {
                windowObj.location.href = localOrSameOrigin;
            }
        }
        return 'hard';
    }

    if (router) {
        if (replace && typeof router.replace === 'function') {
            router.replace(target);
            return 'client';
        }
        if (typeof router.push === 'function') {
            router.push(target);
            return 'client';
        }
    }

    if (windowObj && windowObj.location) {
        if (replace && typeof windowObj.location.replace === 'function') {
            windowObj.location.replace(serialized);
        } else if (typeof windowObj.location.assign === 'function') {
            windowObj.location.assign(serialized);
        } else {
            windowObj.location.href = serialized;
        }
        return 'hard';
    }

    return null;
}

export default {
    CLUB_ARENA_PREFIX,
    IN_APP_CLUB_ARENA_TOP_ROUTES,
    isClubArenaHref,
    navigateFromHub,
};
