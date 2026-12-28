/**
 * /api/club-arena/leave-club - RETIRED 2026-12-28 (issue 1307).
 *
 * This route emptied a leaving player's wallet into the club treasury in
 * separate steps with the service key, which the maintenance freeze exempts, so
 * chips could move during the break and a failure between two steps lost them.
 * Leaving a club is fn_member_leave_to_treasury, called by Club Arena as the
 * player: one transaction, and the database freeze applies to it.
 *
 * No first-party client calls it: traced on 2026-12-28 across the Club Arena
 * client and engine and the World Hub. The database holds no row it ever wrote.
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
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    success: false,
    error: 'gone',
    message: 'This Endpoint Is Retired. Leave A Club From The Clubs Page In Club Arena.',
  });
}
