// What the admin refusal views show. Pure functions over rows the two admin
// routes read; no database, no node: imports.
//   - pages/api/admin/refusal-trail.js: one account's refusals, last 14 days
//     (RATELIMIT-REFUSALS-NAME-THE-PLAYER-1);
//   - pages/api/admin/rate-limit-health.js: per route over the last 7 days,
//     its caps, refusals, counters that came within 80% of a cap, and who the
//     cap is sized for where a budget file states it (RATELIMIT-NEAR-MISS-1).
import {
    CLUB_FLOOR_REFRESH, GIF_SEARCH, HEADER_STATS_REFRESH, NOTICE_BOARD_REFRESH, PAGE_SLUG_CHECK,
    PROMO_CODE_CHECK, SIGNUP_ALIAS_CHECK, TOOL_RECORDS_SAVE, TOURNAMENT_ALERTS_SAVE,
    TRAINING_PREFERENCES_SAVE, USERNAME_CHECK, VENUE_INTEGRITY_QUEUE, VENUE_SEARCH,
} from './requestPace/pacedRouteBudget.mjs';

export const REFUSAL_TRAIL_DAYS = 14;
export const HEALTH_DAYS = 7;
export const TRAIL_MAX_ROWS = 2000;
export const HEALTH_MAX_ROWS = 5000;
const ACCOUNT_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The account id an admin asked about, lower case, or null. */
export function trailAccount(raw) {
    const value = Array.isArray(raw) ? raw[0] : raw;
    return typeof value === 'string' && ACCOUNT_SHAPE.test(value.trim()) ? value.trim().toLowerCase() : null;
}

/** The first instant (ISO) of a look-back of `days` whole UTC days ending today. `now` is passed in. */
export function lookBackStart(now, days) {
    const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    day.setUTCDate(day.getUTCDate() - (days - 1));
    return day.toISOString();
}

/**
 * One account's trail: every hour row newest first, and per route its total,
 * caps, first and last refusal. Rows: { hour, route, cap, refusals, last_refused_at }.
 */
export function summarizeRefusalTrail(account, rows) {
    const hours = (Array.isArray(rows) ? rows : [])
        .filter(r => r && typeof r.route === 'string')
        .map(r => ({ hour: r.hour, route: r.route, cap: r.cap, refusals: Number(r.refusals) || 0, last_refused_at: r.last_refused_at }))
        .sort((a, b) => String(b.hour).localeCompare(String(a.hour)) || b.refusals - a.refusals);
    const byRoute = new Map();
    for (const r of hours) {
        const entry = byRoute.get(r.route) || { route: r.route, refusals: 0, caps: [], first_hour: r.hour, last_refused_at: r.last_refused_at };
        entry.refusals += r.refusals;
        if (!entry.caps.includes(r.cap)) entry.caps.push(r.cap);
        if (String(r.hour) < String(entry.first_hour)) entry.first_hour = r.hour;
        if (String(r.last_refused_at) > String(entry.last_refused_at)) entry.last_refused_at = r.last_refused_at;
        byRoute.set(r.route, entry);
    }
    const routes = [...byRoute.values()].sort((a, b) => b.refusals - a.refusals || a.route.localeCompare(b.route));
    return { account, days: REFUSAL_TRAIL_DAYS, total: routes.reduce((n, r) => n + r.refusals, 0), routes, hours };
}

// Routes whose cap is computed in src/lib/requestPace/pacedRouteBudget.mjs, by
// the path the refusal record stores (ids removed). Each entry is checked
// against the route file by __tests__/refusals-name-the-player.law.test.mjs,
// so a route that stops using its budget fails the test instead of being
// described wrongly here.
export const BUDGETED_ROUTES = Object.freeze({
    '/api/messenger/gif-search': GIF_SEARCH,
    '/api/poker/venues': VENUE_SEARCH,
    '/api/profile/check-username': USERNAME_CHECK,
    '/api/profile/signup-alias': SIGNUP_ALIAS_CHECK,
    '/api/social/pages/check-slug': PAGE_SLUG_CHECK,
    '/api/admin/venue-integrity': VENUE_INTEGRITY_QUEUE,
    '/api/messenger/notice-board': NOTICE_BOARD_REFRESH,
    '/api/public/venue/:id': CLUB_FLOOR_REFRESH,
    '/api/user/get-header-stats': HEADER_STATS_REFRESH,
    '/api/poker/tournament-alerts': TOURNAMENT_ALERTS_SAVE,
    '/api/training/preferences': TRAINING_PREFERENCES_SAVE,
    '/api/training/tool-records': TOOL_RECORDS_SAVE,
    '/api/promo/validate-promo-code': PROMO_CODE_CHECK,
});

/** Who a route's cap is sized for, in words, or null when no budget states it. */
export function sizedFor(route) {
    const budget = BUDGETED_ROUTES[route];
    if (!budget) return null;
    const pace = `one person calling at most once every ${budget.minGapMs / 1000} s (${budget.ceiling} a minute) plus ${budget.direct} direct calls: ${budget.limit.max} a minute`;
    return budget.room
        ? `${pace}; signed out, ${budget.room} people on one network: ${budget.roomLimit.max} a minute (${budget.name})`
        : `${pace} (${budget.name})`;
}

/**
 * Per route over the look-back: caps, refusals, near misses, whether it came
 * close without refusing, and who the cap is sized for. Worst first.
 * refusals: { route, cap, refusals }; nearMisses: { route, cap, near_misses }.
 */
export function buildRateLimitHealth({ refusals = [], nearMisses = [], days = HEALTH_DAYS } = {}) {
    const byRoute = new Map();
    const touch = (route) => {
        if (!byRoute.has(route)) byRoute.set(route, { route, caps: [], refusals: 0, near_misses: 0 });
        return byRoute.get(route);
    };
    const addCap = (entry, cap) => { if (cap && !entry.caps.includes(cap)) entry.caps.push(cap); };
    for (const r of Array.isArray(refusals) ? refusals : []) {
        if (!r || typeof r.route !== 'string') continue;
        const entry = touch(r.route); addCap(entry, r.cap); entry.refusals += Number(r.refusals) || 0;
    }
    for (const r of Array.isArray(nearMisses) ? nearMisses : []) {
        if (!r || typeof r.route !== 'string') continue;
        const entry = touch(r.route); addCap(entry, r.cap); entry.near_misses += Number(r.near_misses) || 0;
    }
    const routes = [...byRoute.values()].map(entry => ({
        ...entry,
        came_close_without_refusing: entry.near_misses > 0 && entry.refusals === 0,
        sized_for: sizedFor(entry.route),
    })).sort((a, b) => b.refusals - a.refusals || b.near_misses - a.near_misses || a.route.localeCompare(b.route));
    return {
        days,
        refusals: routes.reduce((n, r) => n + r.refusals, 0),
        near_misses: routes.reduce((n, r) => n + r.near_misses, 0),
        came_close: routes.filter(r => r.came_close_without_refusing).map(r => r.route),
        routes,
    };
}
