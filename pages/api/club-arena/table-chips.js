/**
 * POST /api/club-arena/table-chips - RETIRED 2026-12-08 (security review F4.6).
 *
 * This route locked and unlocked club chips when a player sat at or left a
 * table. The database functions behind it were retired on 2026-10-02 and only
 * answer "retired", so no chips moved, but the unlock branch never read that
 * answer: it still wrote a cashier history row of type table_unlock with a
 * caller-chosen amount, wrote an audit entry, and answered success. A member
 * could plant false cash-out lines in a club's transaction history.
 *
 * No first-party client calls it: traced on 2026-12-08 across the Club Arena
 * client and engine, the World Hub pages and components, and Club Commander.
 * Table buy-ins and cash-outs are settled by the poker engine and the
 * database, not by this route.
 *
 * The implementation is deleted rather than left behind an early return. The
 * route is kept so a stale caller gets an explicit answer instead of a 404.
 *
 * freeze-exempt: this route is retired and moves nothing. It has no database
 * client, no RPC and no query.
 *
 * Do NOT reinstate.
 */
export default async function handler(req, res) {
  res.setHeader('Allow', 'POST');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    success: false,
    error: 'gone',
    message: 'This Endpoint Is Retired. Table Chips Are Settled By The Poker Engine.',
  });
}
