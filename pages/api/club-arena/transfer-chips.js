/**
 * POST /api/club-arena/transfer-chips - RETIRED 2026-12-08 (security review F4.5).
 *
 * This route moved chips between any two active members of a club. It checked
 * only that both were members and that the sender was not seated, then moved
 * the balance as the service role. The club cashier allows a player wallet
 * send only for an owner, co-owner or agent, only to that sender's downline,
 * and only with an exact-intent retry key held in the database. This route
 * had none of those rules, kept its retry protection in one server's memory,
 * and wrote a second history row beside the one the database function wrote.
 *
 * No first-party client calls it: traced on 2026-12-08 across the Club Arena
 * client and engine, the World Hub pages and components, and Club Commander.
 * The Club Arena cashier talks to the database cashier functions directly.
 *
 * The implementation is deleted rather than left behind an early return, as
 * with purchase-chips.js: a disabled route with a working transfer still in
 * the body is one deleted line away from being live again. The route is kept
 * so a stale caller gets an explicit answer instead of a 404 it may retry.
 *
 * freeze-exempt: this route is retired and moves nothing. It has no database
 * client, no RPC and no query.
 *
 * Do NOT reinstate. Chip sends between members belong to the club cashier.
 */
export default async function handler(req, res) {
  res.setHeader('Allow', 'POST');
  res.setHeader('Cache-Control', 'no-store');
  return res.status(410).json({
    success: false,
    error: 'gone',
    message: 'This Endpoint Is Retired. Chip Sends Go Through The Club Cashier.',
  });
}
