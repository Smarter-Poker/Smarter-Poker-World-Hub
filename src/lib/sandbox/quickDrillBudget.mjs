// Quick Spot Drill: how fast the drill is built to send answers, and how many
// the server must therefore accept. One source for the drill and its routes.
//
// QUICK-DRILL-REQUEST-BUDGET-1 (2026-12-21) root cause ("Answer not recorded"
// or a result that silently never reaches the leak panels):
//   1. Every answered or timed-out spot is one POST to
//      /api/sandbox/coach-result and, in a verified leak review, one POST to
//      /api/assistant/leaks/drill-answer that the verdict waits for. Both
//      routes used the generic 30-a-minute write cap.
//   2. The drill has no pause of its own between spots: a pick (keys 1 to 4)
//      shows the verdict at once and Enter deals the next spot at once
//      (QuickSpotDrill.jsx handlePick / handleNext). The only floor is the
//      person. A spot every two seconds is ordinary and reaches 30 inside the
//      minute; after that every answer was refused until the window ended.
//   3. A refused answer was not sent again. The result was dropped with a
//      console line, and a verified answer told the person to tap again,
//      which was refused again inside the same minute.
//
// The fix has the two halves every row of
// docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md has: the drill sends
// through quickDrillTransport.mjs, which never starts two sends to one route
// closer together than QUICK_DRILL_MIN_SEND_GAP_MS, and each route's cap is
// computed from that gap. A refused answer waits for the time the server
// names and is sent once more.

import { FASTEST_DECISION_MS } from '../training/answerRecordingBudget.mjs';
import { mostCallsInWindow } from '../requestPace/windowCeiling.mjs';

export const QUICK_DRILL_WINDOW_MS = 60_000;

// The quickest a person reads a dealt spot and presses an action: the same
// figure Training uses for its answers. The drill never sends two answers to
// one route closer together than this; a faster answer is held for the
// remainder, never dropped.
export const QUICK_DRILL_MIN_SEND_GAP_MS = FASTEST_DECISION_MS;

// The most one drill can send to one route in a window, by construction.
// A limiter window is closed at both ends, so sends one gap apart fit window / gap + 1 times (windowCeiling.mjs).
export const QUICK_DRILL_SENDS_PER_WINDOW = mostCallsInWindow(QUICK_DRILL_MIN_SEND_GAP_MS, QUICK_DRILL_WINDOW_MS);

// How many server-ordered waits one answer sits out before the drill gives the
// refusal back to the page. One wait reaches a fresh window.
export const QUICK_DRILL_MAX_WAITS_PER_ANSWER = 1;

// POST /api/sandbox/coach-result. Its own scope, so the sandbox's other writes
// (saved hands, shares) keep their own counters.
export const QUICK_DRILL_RESULT_LIMIT = Object.freeze({
    max: QUICK_DRILL_SENDS_PER_WINDOW,
    windowMs: QUICK_DRILL_WINDOW_MS,
    scope: 'quick-drill-result',
});

// POST /api/assistant/leaks/drill-answer.
export const QUICK_DRILL_ANSWER_LIMIT = Object.freeze({
    max: QUICK_DRILL_SENDS_PER_WINDOW,
    windowMs: QUICK_DRILL_WINDOW_MS,
    scope: 'quick-drill-answer',
});
