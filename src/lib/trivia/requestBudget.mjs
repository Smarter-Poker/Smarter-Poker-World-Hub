// Trivia request budgets: how often each Trivia page calls a route, and how
// many calls the server must therefore accept. One source for both sides.
//
// 2026-12-20 root cause ("Too many requests" during ordinary play): four
// Trivia surfaces were built to call a route more often than the route's cap
// allowed. Each cap was a generic number (30 writes, 60 answers, 120 reads a
// minute) chosen without the page's own pacing, and each page was paced
// without the cap. See rows 204 to 207 of
// docs/trivia/ROOT-CAUSE-AND-HARDENING-LEDGER.md.
//
// TRIVIA-REQUEST-BUDGET-1: every number below is computed from the pacing
// constant the page itself uses. Change a pace and the cap follows;
// __tests__/trivia-play-is-never-throttled.law.test.mjs fails if a page stops
// using these constants or a computed ceiling passes its cap.

import { DEFAULT_POLL_JITTER_RATIO } from './realtimeJitter.mjs';
import { currentRules } from './rules/index.mjs';
import { mostCallsInWindow } from '../requestPace/windowCeiling.mjs';

export const TRIVIA_BUDGET_WINDOW_MS = 60_000;

// ── 1. Review list (wrong answers → POST /api/trivia/study-srs) ────────────
// Wrong answers wait in one queue per account and leave together. The route
// already takes up to SRS_MISS_BATCH_MAX ids in one `seed_misses` call
// (MAX_SEED_MISSES in pages/api/trivia/study-srs.js; the law test holds the
// two numbers equal).
export const SRS_MISS_FLUSH_DELAY_MS = 5_000;
export const SRS_MISS_BATCH_MAX = 100;
// Wait after a refused or failed send before the same ids are offered again,
// unless the server names a longer wait in Retry-After.
export const SRS_MISS_RETRY_DELAY_MS = 30_000;
// One send per flush delay, plus the one made when the page is left.
export const SRS_MISS_LEAVE_POSTS_PER_WINDOW = 1;
export const SRS_MISS_POSTS_PER_WINDOW = mostCallsInWindow(SRS_MISS_FLUSH_DELAY_MS, TRIVIA_BUDGET_WINDOW_MS)
    + SRS_MISS_LEAVE_POSTS_PER_WINDOW;

// ── 1b. Study page graded cards (the same POST /api/trivia/study-srs) ──────
// TRIVIA-REQUEST-BUDGET-2 (2026-12-21). Every graded card on the Study page
// (a Drill answer, Got It) is one `review` call, and the route counted them
// against the generic 30-writes-a-minute cap together with the miss batches
// above. A drill answered every two seconds reaches 30 on its own, the page
// ignored the refusal, and the account's copy fell behind the device's.
// Graded cards now leave through one queue (studyReviewSender.mjs): one at a
// time, starts at least STUDY_REVIEW_MIN_INTERVAL_MS apart, and a refusal
// waits for the server's Retry-After. Whatever is still waiting when the page
// is hidden or closed leaves in one `merge_local` call.
export const STUDY_REVIEW_MIN_INTERVAL_MS = 1_500;
// How many times one graded card is sent before the queue lets it go (the
// device still holds it and the next visit's merge carries it up).
export const STUDY_REVIEW_MAX_SENDS = 3;
// The leave call carries the whole queue, so the queue is one merge batch
// (MAX_MERGE_LOCAL in the route; the law test holds the numbers equal).
export const STUDY_REVIEW_QUEUE_MAX = 100;
// Starts that far apart: the most that fit in any one window.
export const STUDY_REVIEW_TIMED_POSTS_PER_WINDOW = mostCallsInWindow(STUDY_REVIEW_MIN_INTERVAL_MS, TRIVIA_BUDGET_WINDOW_MS);
// Leave calls: each needs a newly graded card first.
export const STUDY_REVIEW_LEAVE_POST_ALLOWANCE = 5;
// Calls a person causes directly on the same counter: Bookmark, Reset A
// Mastered Card, and the merge made when the Study page opens (one call per
// 100 cards on the device).
export const STUDY_DIRECT_POST_ALLOWANCE = 20;

// The cap for every POST to /api/trivia/study-srs: the three senders above.
export const STUDY_SRS_POST_LIMIT = Object.freeze({
    max: SRS_MISS_POSTS_PER_WINDOW
        + STUDY_REVIEW_TIMED_POSTS_PER_WINDOW
        + STUDY_REVIEW_LEAVE_POST_ALLOWANCE
        + STUDY_DIRECT_POST_ALLOWANCE,
    windowMs: TRIVIA_BUDGET_WINDOW_MS,
});

// ── 2. Solo graded answers (POST /api/trivia/session-answer) ───────────────
// Time Attack is the fastest solo mode: after a verdict the next question is
// shown TIME_ATTACK_REVEAL_MS later and accepts a tap TIME_ATTACK_TAP_GUARD_MS
// after that. Every other solo mode reveals for 800 ms or longer.
export const TIME_ATTACK_GAME_SECONDS = 30;
export const TIME_ATTACK_REVEAL_MS = 400;
export const TIME_ATTACK_TAP_GUARD_MS = 220;
export const TIME_ATTACK_ANSWER_CYCLE_MS = TIME_ATTACK_REVEAL_MS + TIME_ATTACK_TAP_GUARD_MS;

// The most answers the page can send in a window if games are replayed with
// no pause at all: one per answer cycle, plus the one answer each game may
// still send while its clock is running out.
export const SOLO_ANSWER_PACE_CEILING = mostCallsInWindow(TIME_ATTACK_ANSWER_CYCLE_MS, TRIVIA_BUDGET_WINDOW_MS)
    + mostCallsInWindow(TIME_ATTACK_GAME_SECONDS * 1000, TRIVIA_BUDGET_WINDOW_MS);

// "Tap The Same Answer Again" after a failed call: each tap is one more call
// for an answer already counted above.
export const SOLO_ANSWER_RETAP_ALLOWANCE = 20;

export const SOLO_ANSWER_LIMIT = Object.freeze({
    max: SOLO_ANSWER_PACE_CEILING + SOLO_ANSWER_RETAP_ALLOWANCE,
    windowMs: TRIVIA_BUDGET_WINDOW_MS,
});

// ── 3. Nightly round play (POST /api/trivia/nightly/play) ──────────────────
// The round page sends, for each question: `question` (opens it and starts
// its shot clock), `answer`, then `view` (the server's session after the
// answer).
export const NIGHTLY_PLAY_POSTS_PER_QUESTION = 3;
// Questions in a round, from the current `tournament.nightly` rules version.
export const NIGHTLY_QUESTIONS_PER_ROUND = currentRules('tournament.nightly').rules.match.questions;
// Around the questions: `view` then `open` to start or resume, and `finish`.
export const NIGHTLY_PLAY_POSTS_PER_ROUND_EDGE = 3;
export const NIGHTLY_PLAY_POSTS_PER_ROUND = NIGHTLY_PLAY_POSTS_PER_ROUND_EDGE
    + NIGHTLY_PLAY_POSTS_PER_QUESTION * NIGHTLY_QUESTIONS_PER_ROUND;
// A fast player ends one round and starts the next inside the same minute.
// Two whole rounds are budgeted, so the cap does not lean on the break
// between rounds and still holds if a round grows to twice its questions.
export const NIGHTLY_ROUNDS_PER_WINDOW = 2;
// The page repeats a failed `answer` after each of these waits (network
// drop, 502/503/504, a retryable conflict), with the same operation id.
export const NIGHTLY_ANSWER_RETRY_DELAYS_MS = Object.freeze([650, 1300]);
// One round's worth of those repeats.
export const NIGHTLY_PLAY_RECOVERY_ALLOWANCE = NIGHTLY_ANSWER_RETRY_DELAYS_MS.length * NIGHTLY_QUESTIONS_PER_ROUND;

export const NIGHTLY_PLAY_LIMIT = Object.freeze({
    max: NIGHTLY_ROUNDS_PER_WINDOW * NIGHTLY_PLAY_POSTS_PER_ROUND + NIGHTLY_PLAY_RECOVERY_ALLOWANCE,
    windowMs: TRIVIA_BUDGET_WINDOW_MS,
});

// ── 4. Nightly live reloads (GET /api/trivia/nightly/bracket and friends) ──
// The page reloads on a timer and again when the server announces a change.
// Both go through one gate, so two reloads are never closer together than
// the shortest gap the timer alone can produce.
export const NIGHTLY_FASTEST_POLL_MS = 3_000;
export const NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS = Math.round(NIGHTLY_FASTEST_POLL_MS * (1 - DEFAULT_POLL_JITTER_RATIO));
export const NIGHTLY_LIVE_RELOADS_PER_WINDOW = mostCallsInWindow(NIGHTLY_LIVE_RELOAD_MIN_INTERVAL_MS, TRIVIA_BUDGET_WINDOW_MS);
// One reload reads the bracket page on screen and up to two rounds of
// featured matches (semi-final and final).
export const NIGHTLY_BRACKET_GETS_PER_RELOAD = 3;
export const NIGHTLY_BRACKET_AUTOMATIC_CEILING = NIGHTLY_LIVE_RELOADS_PER_WINDOW * NIGHTLY_BRACKET_GETS_PER_RELOAD;
// Bracket reads a person causes directly in the same window: opening the
// tab, changing round or page, Find Me (one read per page of a full field).
export const NIGHTLY_BRACKET_DIRECT_READ_ALLOWANCE = 30;

// ── 5. Speed beacons (POST /api/trivia/rum-beacon) ─────────────────────────
// The collector stops at RUM_BEACON_TAB_MAX_PER_WINDOW beacons a tab in any
// window, and the route accepts that many from RUM_BEACON_SHARED_ADDRESS_TABS
// tabs behind one network address. The numbers live in a file with no
// imports, because every Trivia page loads the collector.
export {
    RUM_BEACON_WINDOW_MS,
    RUM_BEACON_TAB_MAX_PER_WINDOW,
    RUM_BEACON_SHARED_ADDRESS_TABS,
    RUM_BEACON_LIMIT,
} from './rumBeaconBudget.mjs';

/**
 * One gate for every automatic reload of a live page. `claim()` answers
 * whether a reload may start now and, when it may, records that it did.
 * `request(run)` starts `run` now when allowed; otherwise it keeps the latest
 * `run` and starts it once, at the first allowed moment. Reloads that go
 * through one gate are therefore at least `minIntervalMs` apart, however many
 * timers and pushes ask for them.
 */
export function createReloadGate({
    minIntervalMs,
    now = () => Date.now(),
    setTimer = (fn, ms) => setTimeout(fn, ms),
    clearTimer = (id) => clearTimeout(id),
} = {}) {
    const interval = Number(minIntervalMs);
    if (!Number.isFinite(interval) || interval <= 0) throw new Error('minIntervalMs is required');
    let lastStartedAt = null;
    let pendingRun = null;
    let pendingTimer = null;

    const msUntilAllowed = () => (lastStartedAt === null ? 0 : Math.max(0, lastStartedAt + interval - now()));
    const claim = () => {
        if (msUntilAllowed() > 0) return false;
        lastStartedAt = now();
        return true;
    };
    const arm = () => {
        pendingTimer = setTimer(() => {
            pendingTimer = null;
            if (!pendingRun) return;
            // Another caller (the timer poll) may have taken this slot.
            if (!claim()) { arm(); return; }
            const run = pendingRun;
            pendingRun = null;
            run();
        }, Math.max(1, msUntilAllowed()));
    };
    const request = (run) => {
        if (typeof run !== 'function') return;
        if (pendingRun === null && claim()) { run(); return; }
        pendingRun = run;
        if (pendingTimer === null) arm();
    };
    const cancel = () => {
        if (pendingTimer !== null) clearTimer(pendingTimer);
        pendingTimer = null;
        pendingRun = null;
    };
    return { claim, request, cancel, msUntilAllowed, hasPending: () => pendingRun !== null };
}
