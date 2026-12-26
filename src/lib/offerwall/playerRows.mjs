/**
 * One player's own payment and activity rows, read the same way by the feed and by Help.
 * null means the read failed, which is not an empty history.
 */

// Every status a stage is told from (guidance.mjs stageOf).
export const STAGE_STATUSES = Object.freeze([
  'credited', 'screened_out', 'held', 'reversed', 'already_reversed', 'below_one_diamond', 'daily_cap', 'pending',
]);

const LEDGER_COLUMNS = 'provider, transaction_id, kind, status, diamonds, payout_usd, created_at, raw_payload';

async function readLedger(supabase, userId, columns) {
  const query = supabase.from('offerwall_ledger').select(columns).eq('user_id', userId);
  if (typeof query?.in !== 'function') return { data: [] };
  // in-list: bounded by the fixed STAGE_STATUSES
  const filtered = query.in('status', STAGE_STATUSES);
  const ordered = typeof filtered?.order === 'function'
    ? filtered.order('created_at', { ascending: false })
    : filtered;
  return typeof ordered?.limit === 'function' ? ordered.limit(500) : ordered;
}

export async function loadLedgerRows(supabase, userId) {
  if (typeof supabase?.from !== 'function') return [];
  try {
    let { data, error } = await readLedger(supabase, userId, `${LEDGER_COLUMNS}, release_at`);
    // release_at arrives with the held payments migration. History never waits for it.
    if (error?.code === '42703') ({ data, error } = await readLedger(supabase, userId, LEDGER_COLUMNS));
    if (error) console.error('[offerwall/feed] completed offers could not be read:', error.message);
    return !error && Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}

export async function loadActivityRows(supabase, userId) {
  if (typeof supabase?.from !== 'function') return [];
  try {
    const query = supabase
      .from('offerwall_user_activity')
      .select('provider, offer_id, event, transaction_id, diamonds, listed_diamonds, claimed_minutes, title, category, repeatable, created_at')
      .eq('user_id', userId);
    if (typeof query?.order !== 'function') return [];
    const ordered = query.order('created_at', { ascending: false });
    const limited = typeof ordered?.limit === 'function' ? ordered.limit(1000) : ordered;
    const { data, error } = await limited;
    return !error && Array.isArray(data) ? data : null;
  } catch {
    return null;
  }
}
