// The most calls a limiter window can hold when two calls are at least
// `gapMs` apart. One source for every budget file.
//
// LOAD-MODEL-MANY-PLAYERS-1 (2026-12-21) root cause: a limiter window
// (src/lib/apiRateLimit.js) starts on a request and is closed at both ends: a
// request that arrives exactly `windowMs` after the first is still counted in
// that window. A timer of 600 ms therefore puts 101 calls in a 60 s window
// (at 0, 600, ... 60000), not 100. Seven budget files computed their ceilings
// as Math.ceil(windowMs / gapMs), which is one short whenever the gap divides
// the window exactly, and every delay in use does (400, 500, 600, 2000, 5000,
// 10000, 20000, 30000 ms). A page running every one of its timers and
// allowances at full pace was refused one to eight calls a minute.
// __tests__/many-players-at-full-pace-are-never-refused.law.test.mjs drives
// each route at exactly that pace and fails if a ceiling is short again.
//
// This file imports nothing, so any page can load it.

export function mostCallsInWindow(gapMs, windowMs = 60_000) {
    const gap = Number(gapMs);
    const span = Number(windowMs);
    if (!Number.isFinite(gap) || gap <= 0 || !Number.isFinite(span) || span <= 0) {
        throw new Error('mostCallsInWindow needs a positive gap and window');
    }
    return Math.floor(span / gap) + 1;
}
