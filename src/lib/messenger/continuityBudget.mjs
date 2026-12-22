// Messenger continuity: how often a composer saves, and how many saves and
// re-reads the server must therefore accept. One source for both sides.
//
// 2026-12-20 root cause ("Too many requests" + Retry above the composer):
//   1. /api/messenger/continuity used the generic 30-a-minute write cap, but
//      the composer saves the draft 600 ms after each pause in typing and the
//      reading position 400 ms after each scroll. The page was built to send
//      more saves than the server was set to accept.
//   2. Reads and saves on that address shared one counter (fixed in
//      src/lib/apiRateLimit.js), so every re-read used up save allowance.
//   3. The full-page messenger heard its own save receipt and re-read the
//      conversation after every save (fixed in continuityRelay.mjs).
//
// MSGR-AUTOSAVE-BUDGET-1: the caps below are computed from the save delays. Change a delay and the
// cap follows; __tests__/messenger-autosave-is-never-throttled.law.test.mjs
// fails if any client timer stops matching these numbers.

import { mostCallsInWindow } from '../requestPace/windowCeiling.mjs';

// The fastest any surface saves. Club Arena's app carries its own copy of the
// floating dock, which calls this server and still saves a draft 600 ms after
// each pause and the reading position 400 ms after each scroll. Both World
// Hub composers are slower (below), so the caps are computed from these two
// until Club Arena's copy is changed; lower them only together with it.
export const DRAFT_SAVE_DELAY_MS = 600;
export const POSITION_SAVE_DELAY_MS = 400;

// The full-page messenger and World Hub's floating dock (owner instruction,
// 2026-12-20):
//   - a draft is saved to the account 1.5 s after typing pauses, which cuts
//     database writes by more than half against 600 ms; the draft is on the
//     device from the first keystroke either way;
//   - the reading position is saved when the person leaves the conversation,
//     hides the tab or closes the page, never while they are still scrolling;
//   - save notices from other tabs are answered with one re-read per
//     conversation per PEER_REREAD_DELAY_MS, not one per notice.
export const FULL_PAGE_DRAFT_SAVE_DELAY_MS = 1500;
export const DOCK_DRAFT_SAVE_DELAY_MS = FULL_PAGE_DRAFT_SAVE_DELAY_MS;
export const PEER_REREAD_DELAY_MS = 750;
export const CONTINUITY_WINDOW_MS = 60_000;

// The most automatic saves one composer can produce in a window: a save can
// only fire after its delay has passed with no newer edit. A window is closed
// at both ends, so saves exactly one delay apart fit window / delay + 1 times
// (windowCeiling.mjs; this was Math.ceil until 2026-12-21, one short each).
export const AUTOSAVE_CEILING = mostCallsInWindow(DRAFT_SAVE_DELAY_MS, CONTINUITY_WINDOW_MS)
    + mostCallsInWindow(POSITION_SAVE_DELAY_MS, CONTINUITY_WINDOW_MS);

// Saves a person makes by hand in the same window: pin, save a message,
// cancel a reply, and the draft clear after a sent message when the send
// could not clear the draft itself (src/lib/messenger/sentDraft.mjs).
export const EXPLICIT_SAVE_ALLOWANCE = 30;

// Reads a person causes directly: opening conversations, returning to the tab,
// opening Saved Messages.
export const DIRECT_READ_ALLOWANCE = 120;

const SAVE_CAP = AUTOSAVE_CEILING + EXPLICIT_SAVE_ALLOWANCE;

export const CONTINUITY_LIMITS = Object.freeze({
    write: Object.freeze({ max: SAVE_CAP, windowMs: CONTINUITY_WINDOW_MS }),
    // Each accepted save is announced to the account's other open surfaces
    // (another tab, the dock), and each of those answers with one re-read.
    read: Object.freeze({ max: DIRECT_READ_ALLOWANCE + SAVE_CAP, windowMs: CONTINUITY_WINDOW_MS }),
});
