/**
 * Release of held partner rewards.
 *
 * A reward of HOLD_THRESHOLD_DIAMONDS or more is written as 'held' with a
 * release date. Its release is a scheduled part of the product: the player's
 * own feed load credits it, and the daily Micro Task sync credits everyone's.
 * fn_offerwall_release_due_holds credits each row once, under a row lock.
 */
import { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS, holdDaysFor } from './holdPolicy.mjs';
import { taskTitle, tellPlayerPaid } from './postbackInbox.mjs';
import { reportSettlement } from './settlementAlert.mjs';
import { payFeaturedDayBonus } from './featuredOfferOfTheDay.mjs';

export { HOLD_DAYS, HOLD_THRESHOLD_DIAMONDS, holdDaysFor };

/** Credit every due reward of one player, or of everyone. Never throws. */
export async function releaseDueHolds(supabase, { userId = null } = {}, { report = reportSettlement, notify } = {}) {
  const answer = { ok: true, released: [], failed: 0 };
  let players;
  try {
    let query = supabase
      .from('offerwall_ledger')
      .select('user_id')
      .eq('status', 'held')
      .lte('release_at', new Date().toISOString());
    // Fraud holds stay until an owner releases or rejects them. The database
    // release function skips the same rows.
    if (userId) query = query.eq('user_id', userId);
    const { data, error } = await query.order('release_at', { ascending: true }).limit(1000);
    if (error) throw error;
    players = [...new Set((data || []).map((row) => row.user_id))];
  } catch (error) {
    console.error('[offerwall] held rewards could not be read', error?.message || error);
    return { ...answer, ok: false };
  }

  // One transaction a player, so one player's failure keeps nobody else waiting.
  for (const player of players) {
    const subject = { provider: 'held-reward', transactionId: player, kind: 'release', userId: player };
    let data = null;
    let error = null;
    try {
      ({ data, error } = await supabase.rpc('fn_offerwall_release_due_holds', { p_user_id: player }));
    } catch (thrown) {
      error = thrown;
    }
    if (error || !data?.ok) {
      answer.failed += 1;
      await report(subject, { ok: false, status: 'db_error', error: error?.message || data?.status || 'no answer' });
      continue;
    }
    await report(subject, { ok: true, status: 'credited' });
    for (const row of data.released || []) {
      answer.released.push({ userId: player, ...row });
      const title = await taskTitle(supabase, { provider: row.provider, offerId: row.offer_id });
      await tellPlayerPaid(supabase, {
        userId: player, title, diamonds: row.diamonds, provider: row.provider, transactionId: row.transaction_id,
      }, notify);
      try {
        await payFeaturedDayBonus(supabase, {
          userId: player,
          offerKey: `${String(row.provider || '').toLowerCase()}:${row.offer_id || ''}`,
        });
      } catch (error) {
        console.error('[offerwall] featured day bonus not paid after hold release', error?.message || error);
      }
    }
  }
  return { ...answer, ok: answer.failed === 0 };
}
