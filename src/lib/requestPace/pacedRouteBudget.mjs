// Paced routes: how often a page may call a route after typing or after a
// live update, and how many calls the route must therefore accept. One source
// for both sides (pattern: src/lib/messenger/continuityBudget.mjs).
//
// 2026-12-21 root cause, found by scripts/ci/timed-callers-scan.mjs
// (TIMED-CALLERS-USE-A-BUDGETED-ROUTE-1): these pages restart a short timer on
// every keystroke or every live update and call the route when it fires. A
// timer of D milliseconds can fire 60000 / D times a minute when the edits
// arrive just over D apart, which is ordinary slow typing or a busy club
// floor. The routes carried the generic caps (120 reads, 30 writes a minute),
// which nobody had compared with D:
//   - a 300 ms search timer can ask 200 times a minute against 120;
//   - a 400 to 600 ms save or check timer can ask 100 to 150 times against 30.
//
// The fix has two halves that read the same number, minGapMs:
//   - the page waits its own delay as before, and never calls the same route
//     twice within minGapMs (pacedTimeout below);
//   - the route's cap is the most calls that spacing allows in a minute, plus
//     a stated allowance for calls a person makes directly.
// No cap is higher than the generic cap it replaces. Change minGapMs and the
// cap follows; __tests__/timed-callers-use-a-budgeted-route.law.test.mjs fails
// if a page stops using the pace or a route stops using the cap.

import { HEADER_STATS_HIDDEN_GAP_MS, HEADER_STATS_VISIBLE_GAP_MS } from '../headerStats.js';
import { mostCallsInWindow } from './windowCeiling.mjs';
import { sharedRoomLimit, SIGNED_OUT_ROOM_PEOPLE } from './sharedAddressRoom.mjs';

export { SIGNED_OUT_ROOM_PEOPLE, sharedRoomLimit, countedCaller } from './sharedAddressRoom.mjs';

export const PACE_WINDOW_MS = 60_000;

/** The most calls that fit in one window when two calls are at least gapMs apart. */
export const pacedCeiling = (gapMs) => mostCallsInWindow(gapMs, PACE_WINDOW_MS);

// `room`: how many signed-out people behind one network address the route is
// sized for (see sharedAddressRoom.mjs). A route with a room applies its cap
// through countedCaller(): a proven account gets `limit`, everyone else is
// counted by address against `roomLimit` (limit x room).
function paced(name, { minGapMs, direct, room }) {
    const ceiling = pacedCeiling(minGapMs);
    const limit = Object.freeze({ max: ceiling + direct, windowMs: PACE_WINDOW_MS });
    return Object.freeze({
        name,
        minGapMs,
        ceiling,
        direct,
        limit,
        ...(room ? { room, roomLimit: sharedRoomLimit(limit, room) } : {}),
    });
}

// ── type-ahead reads (were LIMITS.read, 120 a minute) ──────────────────────
// `direct` covers what the same person asks of the same route without typing:
// opening the picker, loading saved or nearby items, a second tab.

/** People type-ahead shares this route with explicit message searches. */
export const MESSENGER_SEARCH = paced('messenger-search', { minGapMs: 600, direct: 19 });

/** GIF picker search in the messenger, the Club Arena messenger and comments. */
export const GIF_SEARCH = paced('gif-search', { minGapMs: 600, direct: 19 });

/**
 * Venue search boxes (bankroll, profile home casino, check-in, Poker Near Me
 * search). The route also serves venue lists and single venues to the same
 * pages, so more of the 120 is kept for those.
 */
export const VENUE_SEARCH = paced('venue-search', { minGapMs: 1000, direct: 59, room: SIGNED_OUT_ROOM_PEOPLE }); // signed out: Poker Near Me

/** Username availability while typing in the profile completion gate. */
export const USERNAME_CHECK = paced('username-check', { minGapMs: 600, direct: 19 });

/** Poker alias availability while typing during sign-up. */
export const SIGNUP_ALIAS_CHECK = paced('signup-alias-check', { minGapMs: 600, direct: 19, room: SIGNED_OUT_ROOM_PEOPLE }); // signed out: sign-up page

/** Club page address availability while typing (create and manage). */
export const PAGE_SLUG_CHECK = paced('page-slug-check', { minGapMs: 600, direct: 19 });

/** The venue integrity queue re-read while an operator types a search. */
export const VENUE_INTEGRITY_QUEUE = paced('venue-integrity-queue', { minGapMs: 600, direct: 19 });

// ── re-reads after a live update (were LIMITS.read, 120 a minute) ──────────

/** Notice board summary re-read after a live update to the board. */
export const NOTICE_BOARD_REFRESH = paced('notice-board-refresh', { minGapMs: 1000, direct: 59 });

/** Public club floor re-read after a live update (club page, floor panel, embed). */
export const CLUB_FLOOR_REFRESH = paced('club-floor-refresh', { minGapMs: 600, direct: 19, room: SIGNED_OUT_ROOM_PEOPLE }); // signed out: public club page and embed

/**
 * Header stats (HEADER-STATS-PACE-1, src/lib/headerStats.js): the unread
 * badges of every open tab, the messenger's profile re-read and Club Arena's
 * Messages badge all share this counter.
 *
 * 2026-12-21 root cause, found by the crowd rehearsal
 * (__tests__/crowd-rehearsal-busy-evening.law.test.mjs): a message that arrives
 * and is read asks every open tab for fresh counts twice (its notification row,
 * then the "refresh_unread" broadcast), and each tab allowed itself one read
 * per 300 ms, hidden or not. Two people chatting with a few tabs open passed
 * 120 a minute. An event-driven read now waits until its tab's gap has passed
 * since its last read; after a quiet spell it is as quick as before. A hidden
 * tab only keeps the app-icon badge current and re-reads at once on return.
 * The gaps live in headerStats.js because pages/_app.js already loads it and
 * has a ceiling on modules and bytes.
 *
 * One person is sized as one visible
 * tab at its gap, plus, in `direct`: two hidden tabs at theirs, one Club Arena
 * tab, and the reads a person causes (opening a page, returning to a tab,
 * saving a profile). The total is still the generic 120.
 */
export const HEADER_STATS_HIDDEN_TABS = 2;
/** COUNT_DEBOUNCE_MS in Club Arena's src/stores/useHeaderDataStore.ts:247, its fastest Messages badge read. */
export const ARENA_BADGE_READ_GAP_MS = 1_200;
export const HEADER_STATS_BY_HAND = 14;
export const HEADER_STATS_REFRESH = paced('header-stats-refresh', {
    minGapMs: HEADER_STATS_VISIBLE_GAP_MS,
    direct: HEADER_STATS_HIDDEN_TABS * mostCallsInWindow(HEADER_STATS_HIDDEN_GAP_MS, PACE_WINDOW_MS)
        + mostCallsInWindow(ARENA_BADGE_READ_GAP_MS, PACE_WINDOW_MS)
        + HEADER_STATS_BY_HAND,
});

// ── saves and checks after typing (were LIMITS.write, 30 a minute) ─────────
// `direct` covers a save or check made by hand in the same minute.

/** Tournament alert preferences, saved after each change to the form. */
export const TOURNAMENT_ALERTS_SAVE = paced('tournament-alerts-save', { minGapMs: 2500, direct: 5 });

/** Training table preferences (deck, felt, text size), saved after each change. */
export const TRAINING_PREFERENCES_SAVE = paced('training-preferences-save', { minGapMs: 2500, direct: 5 });

/** Training tool records: the tournament planner and Academy study notes. */
export const TOOL_RECORDS_SAVE = paced('tool-records-save', { minGapMs: 2500, direct: 5 });

/** Promo code check during sign-up. Wrong guesses are counted on their own in the database (promoGuessLimits.mjs). */
export const PROMO_CODE_CHECK = paced('promo-code-check', { minGapMs: 2500, direct: 5, room: SIGNED_OUT_ROOM_PEOPLE }); // signed out: sign-up page

export const PACED_ROUTE_BUDGETS = Object.freeze([
    MESSENGER_SEARCH, GIF_SEARCH, VENUE_SEARCH, USERNAME_CHECK, SIGNUP_ALIAS_CHECK, PAGE_SLUG_CHECK, VENUE_INTEGRITY_QUEUE,
    NOTICE_BOARD_REFRESH, CLUB_FLOOR_REFRESH, HEADER_STATS_REFRESH,
    TOURNAMENT_ALERTS_SAVE, TRAINING_PREFERENCES_SAVE, TOOL_RECORDS_SAVE, PROMO_CODE_CHECK,
]);

// ── the page side ──────────────────────────────────────────────────────────
// When each paced route was last called from this page load. Kept per budget,
// not per component, because every component that calls the route is counted
// against the same cap.
const lastSentAt = new Map();
const SHARED_PACE_PREFIX = 'sp_paced_route_last_v1:';

function readSharedLastSent(name) {
    try {
        if (typeof globalThis.localStorage === 'undefined') return undefined;
        const raw = globalThis.localStorage.getItem(`${SHARED_PACE_PREFIX}${name}`);
        if (raw === null || raw === '') return undefined;
        const val = Number(raw);
        return Number.isFinite(val) ? val : undefined;
    } catch {
        return undefined;
    }
}

function writeSharedLastSent(name, ts) {
    try {
        if (typeof globalThis.localStorage === 'undefined') return;
        const prev = readSharedLastSent(name);
        if (prev === undefined || ts > prev) {
            globalThis.localStorage.setItem(`${SHARED_PACE_PREFIX}${name}`, String(ts));
        }
    } catch {
        /* ignore private-mode / SSR storage restrictions */
    }
}

/** How long to wait before calling: the page's own delay, or longer if the route was just called (in this tab or another). */
export function paceDelay(budget, ownDelayMs = 0, now = Date.now()) {
    const localLast = lastSentAt.get(budget.name);
    const sharedLast = readSharedLastSent(budget.name);
    const last = localLast === undefined ? sharedLast : sharedLast === undefined ? localLast : Math.max(localLast, sharedLast);
    const own = Math.max(0, Number(ownDelayMs) || 0);
    if (last === undefined) return own;
    return Math.max(own, last + budget.minGapMs - now);
}

/** Record that the route is being called now (shared across tabs via localStorage). */
export function notePacedSend(budget, now = Date.now()) {
    lastSentAt.set(budget.name, now);
    writeSharedLastSent(budget.name, now);
}

/**
 * A drop-in for `setTimeout(callback, ownDelayMs)` in a debounce: same return
 * value (clear it with clearTimeout), same delay when the route has been
 * quiet, and never two calls to one paced route within its minGapMs.
 */
export function pacedTimeout(budget, callback, ownDelayMs = 0, clock = {}) {
    const now = clock.now || Date.now;
    const set = clock.setTimeout || setTimeout;
    return set(() => {
        notePacedSend(budget, now());
        return callback();
    }, paceDelay(budget, ownDelayMs, now()));
}

/** For tests: forget every recorded call. */
export function resetPaceForTests() {
    lastSentAt.clear();
    try {
        if (typeof globalThis.localStorage !== 'undefined') {
            for (const budget of PACED_ROUTE_BUDGETS) {
                globalThis.localStorage.removeItem(`${SHARED_PACE_PREFIX}${budget.name}`);
            }
        }
    } catch {
        /* ignore */
    }
}
