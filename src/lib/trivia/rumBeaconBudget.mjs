// Trivia speed beacons (POST /api/trivia/rum-beacon): how many one browser tab
// may send, and how many the server must therefore accept from one network
// address. One source for the sender and the route.
//
// 2026-12-21 root cause: the route used the generic write cap (30 a minute).
// A beacon carries no session token, so it is counted per network address
// only, and one page visit can send more than one beacon (the page's own
// collector, then one for each console the page mounts while it loads). A
// card room on one Wi-Fi address, or one person moving between Trivia pages,
// passed 30 in ordinary use and the samples were refused.
//
// TRIVIA-RUM-BEACON-BUDGET-1: the sender itself stops at
// RUM_BEACON_TAB_MAX_PER_WINDOW in any window (a beacon over that is not sent;
// the page is unaffected), so the cap below is a real ceiling for the tabs it
// budgets and not a guess.
// __tests__/trivia-beacon-cap-and-load-shift.law.test.mjs holds both sides.
//
// This file imports nothing, so every Trivia page can load it with the
// collector. src/lib/trivia/requestBudget.mjs re-exports it for the route.

export const RUM_BEACON_WINDOW_MS = 60_000;

// The most beacons one tab sends in a window. A visit to a play page sends up
// to three, so four page visits a minute are reported in full.
export const RUM_BEACON_TAB_MAX_PER_WINDOW = 12;

// Tabs behind one network address that may all be at the tab ceiling in the
// same window (a card room, an office, a mobile carrier's shared address).
export const RUM_BEACON_SHARED_ADDRESS_TABS = 20;

export const RUM_BEACON_LIMIT = Object.freeze({
    max: RUM_BEACON_TAB_MAX_PER_WINDOW * RUM_BEACON_SHARED_ADDRESS_TABS,
    windowMs: RUM_BEACON_WINDOW_MS,
});

// Where a tab remembers when it sent its beacons (sessionStorage: one tab,
// kept across a reload, gone when the tab closes). Timestamps only.
export const RUM_BEACON_SENT_TIMES_KEY = 'sp-trivia-rum-beacon-sent-times-v1';

/**
 * Decide whether a tab that sent beacons at `sentTimes` may send one at `now`.
 * Returns the times still inside the window, with `now` added when allowed.
 */
export function claimRumBeaconSlot(sentTimes, now) {
    const at = Number(now);
    const recent = (Array.isArray(sentTimes) ? sentTimes : [])
        .map(Number)
        .filter((t) => Number.isFinite(t) && t <= at && at - t < RUM_BEACON_WINDOW_MS)
        .slice(-RUM_BEACON_TAB_MAX_PER_WINDOW);
    if (!Number.isFinite(at) || recent.length >= RUM_BEACON_TAB_MAX_PER_WINDOW) {
        return { allowed: false, sentTimes: recent };
    }
    return { allowed: true, sentTimes: [...recent, at] };
}
