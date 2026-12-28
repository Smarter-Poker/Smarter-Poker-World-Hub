/**
 * /api/club-arena/settle-period - RETIRED 2026-12-28 (issue 1307).
 *
 * This route opened and closed a club's settlement week by hand, and on a close
 * moved chips between the clubs of a union, with the service key, which the
 * maintenance freeze exempts. The database settles every week itself
 * (fn_process_weekly_accounting and its schedule), and paying commissions from
 * here had already been retired. A hand close was a second settler of one week.
 *
 * No first-party client calls it: traced on 2026-12-28 across the Club Arena
 * client and engine, the World Hub and the Open Claw schedule.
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
    message: 'This Endpoint Is Retired. Every Club Week Is Settled Automatically.',
  });
}
