/**
 * /api/club-arena/settlement-history - RETIRED 2026-12-28 (issue 1307).
 *
 * Its automatic close asked settle-period to settle every club that had switched
 * the option on, and closed the week by a bare update if that failed. No club has
 * the option on and nothing scheduled it. The database settles every week itself
 * (fn_process_weekly_accounting); Club Arena reads the weekly statements directly.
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
    message: 'This Endpoint Is Retired. Weekly Statements Are In Club Arena.',
  });
}
