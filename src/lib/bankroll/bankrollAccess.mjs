// What the Bankroll Manager gives away and what needs Bankroll Pro (2026-11-28).
//
// The written rule is the bankroll entry of src/config/vip-feature-matrix.js:
//
//   free: 'Basic session logging', 'Win/loss tracking', 'Simple profit graph'
//   vip:  'Advanced analytics dashboard', 'Leak detection engine',
//         'PDF session reports', 'Toke Tracker Pro tools',
//         'Geofence intelligence', 'Player notes (unlimited)'
//
// Until this file the page gated LOGGING itself (handleLogClick called
// guardAction()), so the one thing the matrix lists first as free asked a free
// player for VIP or a 25-diamond day pass. The page now asks this module, and
// __tests__/bankroll-access-follows-the-feature-matrix.test.mjs holds every
// matrix line to the code.
//
// Bankroll Pro is the `bankroll_pro` feature key: VIP, a 24-hour pass for 25
// diamonds, or the Daily All-Access Pass. Its behaviour is unchanged here.
//
// Capabilities the matrix does not name (trips, series, staking, tax reports,
// receipts, CSV export, the tournament calendar) keep the gate they had.

export const BANKROLL_PRO_FEATURE_KEY = 'bankroll_pro';
export const BANKROLL_PRO_PASS_DIAMONDS = 25;
export const BANKROLL_PRO_PASS_HOURS = 24;

/** Logging a new entry (Log +, ?view=log-session, a category's Add). Free. */
export const LOGGING_NEEDS_PRO = false;

/**
 * Bankroll sections a free player opens without the gate. Every other id in
 * the page's SIDEBAR_SECTIONS asks guardAction() first.
 * - dashboard: win/loss tracking and the simple profit graph.
 * - adjust-bankroll: part of keeping the session ledger.
 * - recently-deleted: restoring a session the player deleted; deleting is
 *   free, so its undo is part of basic session logging.
 * - toke-tracker: opens /hub/toke-tracker, which has never been gated. The
 *   matrix makes only its Pro tools Pro (the dealer-document scanner, gated on
 *   the server by /api/bankroll/scan-dealer-document).
 */
export const FREE_BANKROLL_SECTIONS = Object.freeze([
  'dashboard',
  'adjust-bankroll',
  'recently-deleted',
  'toke-tracker',
  'players',
]);

/** True when opening this Bankroll section asks for Bankroll Pro first. */
export function bankrollSectionNeedsPro(sectionId) {
  return !FREE_BANKROLL_SECTIONS.includes(sectionId);
}

/**
 * Each written matrix line and the code that carries it. `pro` is what the
 * matrix says. `sections` are SIDEBAR_SECTIONS ids, `routes` are API files
 * (under pages/api) that check bankroll_pro on the server, `logging` is the
 * Log entry action.
 *
 * `ungatedInCode` names a Pro line whose code is NOT gated today. The matrix
 * header says nothing is enforced until the owner approves the gate map, so
 * this change frees what the matrix makes free and does not take away from
 * free players something they already have; those lines are listed so the
 * gap is visible and cannot widen unnoticed.
 */
export const BANKROLL_MATRIX_CAPABILITIES = Object.freeze({
  'Basic session logging': { pro: false, logging: true, sections: ['adjust-bankroll', 'recently-deleted'] },
  'Win/loss tracking': { pro: false, sections: ['dashboard'] },
  'Simple profit graph': { pro: false, sections: ['dashboard'] },
  'Advanced analytics dashboard': { pro: true, sections: ['reports', 'projection'], routes: ['bankroll/projection.js'] },
  'Leak detection engine': { pro: true, sections: ['leaks', 'hand-review'] },
  'PDF session reports': { pro: true, routes: ['bankroll/export-pdf.js'] },
  'Toke Tracker Pro tools': { pro: true, routes: ['bankroll/scan-dealer-document.js'] },
  'Geofence intelligence': { pro: true, ungatedInCode: 'Venue arrival alerts start on the page for every signed-in player who already granted location.' },
  // No section or route is gated for notes: a player always reads their own, and the
  // database refuses the 26th new one for a non-member (Club Arena migration 20261223151946).
  'Player notes (25)': { pro: false, sections: ['players'] },
  'Player notes (unlimited)': { pro: true },
});

/** Short, true pricing sentence for any copy that describes the Bankroll Manager. */
export const BANKROLL_PRICING_SENTENCE =
  'Session logging, win/loss tracking and the profit graph are free. Trips, staking, receipt scanning, tax reports, exports, leak analysis and the other Pro tools are included with VIP or a 24-hour pass for 25 diamonds.';
