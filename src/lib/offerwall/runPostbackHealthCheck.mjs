/**
 * Read the live tables, judge postback health, and record owner alerts.
 * A refused read is unknown, never a silent pass.
 */
import { MICRO_TASK_PROVIDERS } from './engine/registry.mjs';
import { readAllOrNull } from './ownerOpsRead.mjs';

const LEDGER_OWNER_SELECT = 'id,provider,transaction_id,reference_id,kind,status,payout_usd,diamonds,unrecovered_diamonds,raw_payload,user_id,created_at';
const ACTIVITY_OWNER_SELECT = 'id,user_id,provider,offer_id,title,event,diamonds,transaction_id,created_at';
const INBOX_OWNER_SELECT = 'id,provider,transaction_id,kind,user_id,received_at,settled_at,outcome';
import { buildPostbackHealth } from './postbackHealth.mjs';
import { recordPostbackHealthAlerts } from './postbackHealthAlerts.mjs';
import { buildPostbackLatency } from './postbackLatency.mjs';

export async function loadPostbackHealthInputs(supabase) {
  const [ledgerRows, inboxRows, activityRows] = await Promise.all([
    readAllOrNull(() => supabase.from('offerwall_ledger').select(LEDGER_OWNER_SELECT).order('created_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_postback_inbox').select(INBOX_OWNER_SELECT).order('received_at').order('id')),
    readAllOrNull(() => supabase.from('offerwall_user_activity').select(ACTIVITY_OWNER_SELECT).order('created_at').order('id')),
  ]);
  return { ledgerRows, inboxRows, activityRows };
}

export async function runPostbackHealthCheck(supabase, {
  now = Date.now(),
  recordAlerts = true,
  alert = recordPostbackHealthAlerts,
} = {}) {
  const inputs = await loadPostbackHealthInputs(supabase);
  if (inputs.ledgerRows === null || inputs.inboxRows === null || inputs.activityRows === null) {
    return { ok: false, error: 'unreadable', health: null };
  }
  const health = buildPostbackHealth({ ...inputs, providers: MICRO_TASK_PROVIDERS, now });
  health.latency = buildPostbackLatency({
    activityRows: inputs.activityRows,
    providers: MICRO_TASK_PROVIDERS,
    now,
  });
  if (recordAlerts) await alert(health);
  return { ok: true, health };
}
