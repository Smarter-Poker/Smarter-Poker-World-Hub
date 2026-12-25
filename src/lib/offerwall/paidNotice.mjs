/**
 * "You Got Paid", through the platform's own bell and push gateway (notify.js).
 *
 * The settlement calls it only when Diamonds were credited, never on a repeat.
 * With `provider` and `transactionId` the notice also carries a key the database
 * keeps unique (index notifications_task_paid_once), so a second call for one
 * payment stores nothing and sends no push. It never throws: a notice that
 * cannot be sent never fails or delays a payment.
 */

import { cleanMicroTaskTitle } from './ratings.mjs';

export const PAID_NOTICE_TITLE = 'You Got Paid';
export const PAID_NOTICE_URL = '/hub/smarter-rewards';

async function platformNotify(supabase, args) {
  const { notify } = await import('../notify.js');
  return notify(supabase, args);
}

/** The notice, or null when there is nothing to say. */
export function buildPaidNotice({ userId, title, diamonds, provider = '', transactionId = '' } = {}) {
  const amount = Math.floor(Number(diamonds) || 0);
  if (!userId || amount < 1) return null;
  const words = `${amount.toLocaleString('en-US')} Diamond${amount === 1 ? '' : 's'}`;
  const named = cleanMicroTaskTitle(title).replace(/\s*[\u2013\u2014]\s*/g, ' - ').slice(0, 120);
  const task = String(title || '').trim() && named !== 'Micro Task' ? named : 'Your Micro Task';
  const key = provider && transactionId ? `${String(provider).toLowerCase()}:${transactionId}` : '';
  return {
    userId,
    type: 'diamond_received',
    title: PAID_NOTICE_TITLE,
    body: `${task} Paid You ${words}.`,
    url: PAID_NOTICE_URL,
    data: { source: 'micro_tasks', kind: 'task_paid', diamonds: amount, ...(key ? { task_paid_key: key } : {}) },
    // Two payments are two notices on the lock screen.
    ...(key ? { tag: `task-paid:${key}`.slice(0, 200) } : {}),
  };
}

/**
 * @param {object} supabase service-role client
 * @param {{ userId: string, title: string, diamonds: number, provider?: string, transactionId?: string }} paid
 * @returns {Promise<{ ok: boolean, skipped?: boolean }>}
 */
export async function notifyTaskPaid(supabase, paid = {}, { notify = platformNotify } = {}) {
  try {
    const notice = buildPaidNotice(paid);
    if (!supabase || !notice) return { ok: false, skipped: true };
    const sent = await notify(supabase, notice);
    return { ok: sent?.ok === true };
  } catch (error) {
    console.error('[offerwall] paid notice not sent', error?.message || error);
    return { ok: false };
  }
}
