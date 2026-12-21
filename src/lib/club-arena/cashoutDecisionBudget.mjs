// Cashout decisions: what the route accepts and how fast the operator's bulk
// cancel sends. One file for both sides, so the two numbers cannot drift.
//
// CASHOUT-BULK-CANCEL-IS-PACED-1 (2026-12-21). What an operator saw: selecting
// more than about twenty cashouts in the Stable Admin Cashier and confirming
// cancelled the first twenty; every request after that was refused, and the
// loop kept sending the rest into the refused minute.
//
// Cause: src/components/horses/CashierPanel.jsx sent one POST per selected
// cashout to /api/club-arena/approve-cashout, one straight after another with
// no pace, and the route accepts 20 a minute per operator. A page holds up to
// 50 rows.
//
// The cap is unchanged (20). The bulk cancel sends at most
// BULK_CANCEL_BUDGET in any window (plus a margin); the rest of the cap is
// for the same operator's single decisions in the Club Arena panel.

/** What /api/club-arena/approve-cashout accepts per operator. */
export const CASHOUT_DECISION_LIMIT = Object.freeze({ max: 20, windowMs: 60_000 });

/** Bulk cancel sends at most this many in one window. */
export const BULK_CANCEL_BUDGET = 12;

/** Kept for single decisions made elsewhere by the same operator. */
export const BULK_CANCEL_HEADROOM = CASHOUT_DECISION_LIMIT.max - BULK_CANCEL_BUDGET;

// Covers the gap between a request leaving the browser and the server
// counting it, so two sends a window apart here are never in one window there.
export const BULK_CANCEL_MARGIN_MS = 2_000;
