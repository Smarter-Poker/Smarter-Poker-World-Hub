/**
 * Paginated reads of the Earn Diamonds tables the owner surfaces use.
 * One request stops at the database row limit without saying so.
 */

export async function selectOrNull(promise) {
  try {
    const res = await promise;
    return !res?.error && Array.isArray(res?.data) ? res.data : null;
  } catch {
    return null;
  }
}

export async function readAllOrNull(query) {
  const rows = [];
  for (;;) {
    const page = await selectOrNull(query().range(rows.length, rows.length + 999));
    if (page === null || rows.length > 200_000) return null;
    if (page.length === 0) return rows;
    rows.push(...page);
  }
}

export const LEDGER_OWNER_SELECT = 'id,provider,transaction_id,reference_id,kind,status,payout_usd,diamonds,unrecovered_diamonds,awarded_consolation:raw_payload->>awardedConsolation,raw_payload,user_id,created_at';
export const ACTIVITY_OWNER_SELECT = 'id,user_id,provider,offer_id,title,event,diamonds,transaction_id,created_at';
export const INBOX_OWNER_SELECT = 'id,provider,transaction_id,kind,user_id,received_at,settled_at,outcome';
export const STATEMENT_OWNER_SELECT = 'id,provider,month,reported_revenue_usd,reported_diamonds,reported_reversals_usd,notes,entered_by,entered_at';
