/**
 * Which survey is a partner paying for, when its message does not say?
 *
 * Without this a paid survey stayed under "The Partner Has Not Reported This
 * Task Yet", and a screen-out could not find the listed Diamonds it pays half
 * of. The player's own starts at that partner answer it:
 *   a payment: the newest open start listed at exactly the amount paid, else the
 *     only open one
 *   a screen-out: the newest start of the last day, which is the survey the
 *     player was in
 * '' when they do not. Nothing is paid or refused because of it.
 */
const LOOK_BACK_MS = 7 * 86_400_000;
const SCREENOUT_MS = 86_400_000;
const CLOSES = new Set(['credit', 'completion', 'screened_out', 'payout']);

export async function surveyStartFor(supabase, { userId, provider, kind, transactionId, diamonds }, { now = Date.now() } = {}) {
  if (!userId || typeof supabase?.from !== 'function') return '';
  try {
    const { data, error } = await supabase
      .from('offerwall_user_activity')
      .select('offer_id, event, transaction_id, listed_diamonds, created_at')
      .eq('user_id', userId)
      .eq('provider', provider)
      .gte('created_at', new Date(now - LOOK_BACK_MS).toISOString())
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw new Error(error.message);
    const bare = (row) => String(row.offer_id || '').replace(new RegExp(`^${provider}:`, 'i'), '');
    // A repeat of a message that was already matched gets the same answer.
    const same = data.find((row) => CLOSES.has(row.event) && row.transaction_id === String(transactionId));
    if (same) return bare(same);
    const closed = new Set(data.filter((row) => CLOSES.has(row.event)).map(bare));
    const open = new Map();
    for (const row of data) {
      const id = bare(row);
      if (!id || id === 'wall' || closed.has(id) || (row.event !== 'start' && row.event !== 'click')) continue;
      const known = open.get(id) || { id, at: Date.parse(row.created_at), listed: 0 };
      known.listed ||= Math.trunc(Number(row.listed_diamonds) || 0);
      open.set(id, known);
    }
    const starts = [...open.values()];
    if (kind === 'screenout') return starts.find((item) => now - item.at < SCREENOUT_MS)?.id || '';
    return starts.find((item) => item.listed > 0 && item.listed === Math.trunc(Number(diamonds) || 0))?.id
      || (starts.length === 1 ? starts[0].id : '');
  } catch (error) {
    console.error('[offerwall] a survey payment was not matched', provider, error?.message || error);
    return '';
  }
}
