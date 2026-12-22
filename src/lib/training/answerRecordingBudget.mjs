// Training answers: how fast the Arena is built to send them, and how many the
// server must therefore accept. One source for the pages and the routes.
//
// TRAINING-REQUEST-CAPS-1 (2026-12-20) root cause ("Too many requests" on a
// Training answer, verdict never appears):
//   1. Every decision is one POST to /api/training/record-question and the
//      verdict waits for it. The route used the generic 30-a-minute write cap.
//      Speed Grind deals the next hand 450 ms after a correct answer and
//      Multi-Table runs up to four trainers against that one counter, so the
//      Arena was built to send several times what the server would accept.
//   2. A refused answer was sent again 250 ms and 500 ms later. The limiter's
//      window is 60 seconds and it counts refused requests, so both were
//      certain to be refused and each used up more allowance.
//   3. Every answer that did save re-sent the whole queue of unsent answers
//      (up to 25 more requests), and a refused one stayed queued to be sent
//      again after the next answer.
//
// The caps below are computed from the pacing constants. The pages import the
// same constants for their timers and table counts, so a pace change moves the
// cap with it; __tests__/training-assistant-request-caps.law.test.mjs fails if
// either side stops using them.

import { mostCallsInWindow } from '../requestPace/windowCeiling.mjs';

export const ANSWER_WINDOW_MS = 60_000;

// Speed Grind: the next hand is dealt this long after a correct answer
// (UniversalDynamicTable.jsx uses this constant for its timer).
export const SPEED_GRIND_ADVANCE_DELAY_MS = 450;

// The quickest a person reads a dealt spot and presses an action. Answers
// faster than this are not refused outright: they use the headroom below and,
// past it, wait for the server's Retry-After and are still recorded.
export const FASTEST_DECISION_MS = 500;

// Multi-Table runs at most this many trainers at once, all on one sign-in and
// so on one counter (pages/hub/training/multi-table.js uses this constant).
export const MAX_SIMULTANEOUS_TABLES = 4;

// One table: an answer, the Speed Grind pause, the next decision.
export const ANSWERS_PER_TABLE_CEILING = mostCallsInWindow(
    SPEED_GRIND_ADVANCE_DELAY_MS + FASTEST_DECISION_MS, ANSWER_WINDOW_MS,
);
// One person: however many tables are open, decisions are made one at a time.
export const ANSWERS_PER_PERSON_CEILING = mostCallsInWindow(FASTEST_DECISION_MS, ANSWER_WINDOW_MS);

export const LIVE_ANSWER_CEILING = Math.min(
    ANSWERS_PER_TABLE_CEILING * MAX_SIMULTANEOUS_TABLES,
    ANSWERS_PER_PERSON_CEILING,
);

// Unsent answers kept on the device and sent again later (useGTOTrainer.js).
export const RECORD_OUTBOX_MAX_ENTRIES = 25;
// After a re-send run that left answers unsent, the next automatic run waits
// this long, and a run stops after this many answers the server could not take.
export const OUTBOX_RETRY_BACKOFF_MS = 20_000;
export const OUTBOX_MAX_FAILURES_PER_RUN = 3;

// The most re-sends one window can hold: the whole queue accepted once, plus
// the failed tries of every run that fits in the window.
export const OUTBOX_FLUSH_CEILING = RECORD_OUTBOX_MAX_ENTRIES
    + mostCallsInWindow(OUTBOX_RETRY_BACKOFF_MS, ANSWER_WINDOW_MS) * OUTBOX_MAX_FAILURES_PER_RUN;

export const ANSWER_RECORDING_LIMIT = Object.freeze({
    max: LIVE_ANSWER_CEILING + OUTBOX_FLUSH_CEILING,
    windowMs: ANSWER_WINDOW_MS,
});

// Full-hand mode asks for the next street at most once per recorded answer
// (the route requires that answer's signed receipt), so it can never need
// more than the live answer ceiling.
export const NEXT_STREET_LIMIT = Object.freeze({
    max: LIVE_ANSWER_CEILING,
    windowMs: ANSWER_WINDOW_MS,
});

// The next hand (GET /api/training/get-question): one question per answer, plus
// opening, restarting or changing level at each open table. The route used the
// generic 120 reads, one short of the answers alone: a player at full pace was
// refused a hand (found by the crowd rehearsal, 2026-12-21,
// TRAINING-REQUEST-CAPS-3).
export const QUESTION_OPENS_PER_TABLE = 5;
export const QUESTION_DELIVERY_LIMIT = Object.freeze({
    max: LIVE_ANSWER_CEILING + MAX_SIMULTANEOUS_TABLES * QUESTION_OPENS_PER_TABLE,
    windowMs: ANSWER_WINDOW_MS,
});

// A server error (5xx) or a dropped connection is tried again after these
// short waits. A refusal (429) never is: it waits for Retry-After instead.
export const SERVER_ERROR_RETRY_DELAYS_MS = Object.freeze([250, 500]);
// How many server-ordered waits one answer will sit out before the person is
// told it could not be saved. One wait reaches a fresh window.
export const MAX_THROTTLE_WAITS_PER_ANSWER = 1;
