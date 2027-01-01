/**
 * POST /api/club-arena/buyin — RETIRED (zero-drift phase 5 ruling, 2026-08-31).
 *
 * This endpoint converted diamonds → club chips through orb1_buyin_transaction,
 * which has been a deprecated HARD-FAIL stub since 2026-04-29 ("Walkthrough
 * Round 2: this RPC was a phantom that silently returned success"). Every call
 * here has errored for months; the endpoint only existed to swallow traffic.
 *
 * THE RULING: there is exactly one sanctioned flow for each thing this
 * endpoint pretended to do —
 *   • sitting at a table:        atomic_table_buyin (called by the client flow)
 *   • diamond → chip conversion: fn_micro_task_convert_diamonds for a player,
 *     fn_mint_chips_from_diamonds for the owner of a club in no union. The
 *     function this notice named before was never called and is dropped
 *     (Club Arena 20270101090559).
 *
 * This handler is now an honest 410 so any stale client learns the real
 * destination instead of a mystery 500. It performs no money operations.
 *
 * freeze-exempt: this route is retired and moves nothing. CHECK 18 reads it as
 * a money route because the paragraph above NAMES the sanctioned flows
 * (atomic_table_buyin and the two conversions) so a reader knows where to go instead.
 * Those names are signposts in prose, not calls: the handler below has no
 * database client, no RPC and no query. Deleting the signposts to quiet the
 * check would make the retirement notice less useful, which is the opposite of
 * why it exists, so the exemption is declared here where a reviewer sees it.
 */
export default async function handler(req, res) {
  res.setHeader('Allow', 'POST');
  return res.status(410).json({
    success: false,
    error: 'gone',
    message:
      'This endpoint is retired. Table sits go through the club flow (atomic_table_buyin); ' +
      'diamond-to-chip conversion goes through the cashier flow (fn_micro_task_convert_diamonds).',
  });
}
