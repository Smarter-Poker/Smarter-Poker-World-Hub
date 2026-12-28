/**
 * /api/club-arena/rakeback - RETIRED 2026-12-28 (issue 1307).
 *
 * This route opened, closed and claimed rakeback with the service key, which the
 * maintenance freeze exempts, in separate steps. Rakeback is settled once a week
 * by fn_process_weekly_accounting and nobody claims it: fn_claim_rakeback itself
 * answers automatic_weekly_settlement. A claim here was a second payer.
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
    message: 'This Endpoint Is Retired. Rakeback Is Settled Automatically Every Week.',
  });
}
