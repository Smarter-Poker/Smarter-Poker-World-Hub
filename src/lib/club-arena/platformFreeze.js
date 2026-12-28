/**
 * ═══════════════════════════════════════════════════════════════════════════
 *  platformFreeze — refuse money while the platform is frozen
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * Dan, CLAUDE.md 13: "THE ENTIRE PLATFORM NEEDS TO FREEZE FOR THE 5 MINUTES,
 * NO BUY INS, NO CHIP MOVEMENTS ... EVERYTHING JUST FREEZES, THEN PICKS BACK
 * UP EXACTLY AS IT WAS."
 *
 * WHY A ROUTE HAS TO ASK, WHEN THE DATABASE ALREADY GUARDS
 *
 * `zz_freeze_guard` sits on the seven money/seat tables and refuses writes
 * while `engine_maintenance_break` is open. That is the real authority, and it
 * is why the freeze survives the engine being dead for two of its five
 * minutes.
 *
 * But every route under pages/api/club-arena runs with the SERVICE KEY, and
 * the service role is EXEMPT from those triggers. So for these routes there is
 * no backstop at all: whatever they do during the break, the database will let
 * them. That is the entire reason CHECK 18 exists.
 *
 * FAILS CLOSED, DELIBERATELY.
 *
 * If the freeze cannot be read, this refuses the request. The usual instinct -
 * fail open so a blip does not break the feature - is wrong here precisely
 * BECAUSE there is no second line of defence: failing open moves chips during
 * a freeze, which is the thing being prevented. Failing closed delays a
 * cashout approval by at most the five-minute break, and every caller of this
 * is retryable and not time-critical. A player watching a countdown is not
 * harmed by being asked to try again when it ends; a ledger written during a
 * freeze that everyone was told was total is a much worse outcome.
 *
 * Engine bookkeeping for a hand that ALREADY completed is a different case and
 * must not use this - it carries `// freeze-exempt: <why>` instead, which
 * CHECK 18 accepts. See record-rake.js.
 */

/**
 * What a person sees. Title Case, no em dashes (Dan 2026-08-20), and the same
 * sentence as PLATFORM_FROZEN_MESSAGE in Club Arena.
 *
 * It is the `error` field, because `error` is what every screen shows. The word
 * a program checks is `code`. Until 2026-12-28 `error` held that word, and an
 * owner who touched the Spin switch during the break was shown "platform_frozen".
 */
export const FROZEN_MESSAGE =
  'The Platform Is On A Short Maintenance Break. Nothing Is Lost. Please Try Again In A Few Minutes.';

/**
 * Answer 503 and return true when the platform is frozen (or unreadable).
 * Returns false when it is safe to proceed.
 *
 *   if (await refuseWhileFrozen(supabase, res)) return;
 */
export async function refuseWhileFrozen(supabase, res, { route } = {}) {
  let frozen = null;
  try {
    const { data, error } = await supabase.rpc('fn_platform_frozen');
    if (error) throw error;
    // fn_platform_frozen is `SELECT EXISTS (...)`, so it is always a real
    // boolean and this cannot fire today. It is here because the promise this
    // helper makes is "fails closed", and `data === true` alone would quietly
    // PROCEED on anything unexpected - a null, a string, a shape change in the
    // client. A guard whose safety depends on the happy path staying happy is
    // not a guard.
    if (typeof data !== 'boolean') {
      throw new Error(`fn_platform_frozen returned ${JSON.stringify(data)}, expected a boolean`);
    }
    frozen = data;
  } catch (err) {
    // Unreadable. See "FAILS CLOSED" above: with no trigger backstop for the
    // service key, guessing "not frozen" is the one guess that can do damage.
    console.error(
      `[platformFreeze] could not read fn_platform_frozen${route ? ` for ${route}` : ''} - ` +
        `refusing rather than assuming the platform is running.`,
      err?.message || err
    );
    res.status(503).json({
      success: false,
      error: FROZEN_MESSAGE,
      code: 'freeze_unknown',
      message: FROZEN_MESSAGE,
      retryable: true,
    });
    return true;
  }

  if (frozen) {
    res.status(503).json({
      success: false,
      error: FROZEN_MESSAGE,
      code: 'platform_frozen',
      message: FROZEN_MESSAGE,
      retryable: true,
    });
    return true;
  }
  return false;
}

export default refuseWhileFrozen;
