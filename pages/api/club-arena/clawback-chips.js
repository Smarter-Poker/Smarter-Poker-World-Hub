/**
 * /api/club-arena/clawback-chips - RETIRED 2026-12-28 (issue 1307).
 *
 * The function behind it, fn_clawback_chips_atomic, was retired on 2026-10-02 and
 * moves nothing, but this route still wrote CLAWED BACK into the notes of a
 * settled chip record first and tried to take it out again afterwards. An agent
 * takes chips back with fn_agent_wallet_claim_back, called by Club Arena.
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
    message: 'This Endpoint Is Retired. Take Chips Back From The Agent Wallet In Club Arena.',
  });
}
