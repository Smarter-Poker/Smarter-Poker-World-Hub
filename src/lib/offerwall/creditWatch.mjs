/**
 * Tells the Earn Diamonds page what the player was paid since it last looked.
 *
 * It reads the player's own diamond_transactions rows (row level security
 * returns nobody else's). It does not wait for a database change event: neither
 * diamond_transactions nor offerwall_ledger is published to Realtime, so an
 * event never comes.
 */
import { wasPaid } from './unifiedEarnFeed.mjs';

export const CREDIT_TYPES = Object.freeze([
  'offerwall_reward',
  'offerwall_screenout',
  'player_profile_survey',
  'micro_task_streak_3',
  'micro_task_streak_7',
  'micro_task_streak_day',
]);

export const CREDIT_WATCH_MS = 30_000;
const READ_LIMIT = 50;

/**
 * @param {{ from: Function }} supabase signed-in browser client
 * @param {{ userId: string, since?: string }} input since: created_at of the
 *   newest payment already shown, or '' on this device's first look
 * @returns {Promise<{ since: string, amount: number, isScreenout: boolean } | null>}
 *   null when the read failed, so the caller keeps its place and asks again
 */
export async function readNewCredits(supabase, { userId, since = '' }) {
  let query = supabase
    .from('diamond_transactions')
    .select('amount, transaction_type, created_at')
    .eq('user_id', userId)
    // in-list: bounded by the five fixed CREDIT_TYPES
    .in('transaction_type', CREDIT_TYPES)
    .gt('amount', 0);
  if (since) query = query.gt('created_at', since);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(since ? READ_LIMIT : 1);
  if (error || !Array.isArray(data)) return null;
  const newest = data[0]?.created_at || since || new Date(0).toISOString();
  // The first look on a device only marks the place. Old payments are not news.
  if (!since || data.length === 0) return { since: newest, amount: 0, isScreenout: false };
  return {
    since: newest,
    amount: data.reduce((sum, row) => sum + Math.floor(Number(row.amount) || 0), 0),
    isScreenout: data.every((row) => row.transaction_type === 'offerwall_screenout'),
  };
}

const SAME_PAYMENT_MS = 60_000;

/**
 * The task a new payment finished, or null: a step of a task still open, a streak
 * bonus, or a list that has not caught up yet. `since`: the payment before this one,
 * whose own row can be stamped a moment after it.
 */
export function justFinished(completed, since) {
  const after = Date.parse(since) + SAME_PAYMENT_MS;
  return (completed || []).find((row) => wasPaid(row) && Date.parse(row.completedAt) > after) || null;
}
