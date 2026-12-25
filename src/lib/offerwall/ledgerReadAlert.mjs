/**
 * The offerwall ledger could not be read by the server.
 *
 * The chargeback check, the completed list and the partner P&L all read
 * `offerwall_ledger`. On 2026-12-23 the server had no right to read it and each
 * of them took the refusal for "no rows". A refusal now opens a row in the
 * private alert store, and the daily Micro Task sync reads the ledger itself:
 * it opens the row without waiting for a player, and closes it once a read works.
 */
import { alertEventKey, openFiringAlertIdsBySource, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const LEDGER_ALERT_SOURCE = 'worldhub.offerwall-ledger';
export const LEDGER_ALERT = 'OfferwallLedgerUnreadable';

export async function reportLedgerUnreadable(error, reader, { now = new Date(), record = recordOperationalAlerts } = {}) {
  await record([{
    source: LEDGER_ALERT_SOURCE,
    alertname: LEDGER_ALERT,
    event_key: alertEventKey({ alert: LEDGER_ALERT, day: now.toISOString().slice(0, 10) }),
    status: 'firing',
    severity: 'error',
    payload: {
      problem_key: LEDGER_ALERT,
      summary: 'The server cannot read the Earn Diamonds ledger, so the chargeback check cannot run',
      reader,
      code: error?.code || null,
      error: error?.message || 'no rows returned',
    },
  }]);
}

/** Reads one row. Opens the alert if refused, closes any open one if not. */
export async function checkLedgerReadable(supabase, {
  now = new Date(),
  record = recordOperationalAlerts,
  openIds = openFiringAlertIdsBySource,
} = {}) {
  const { data, error } = await supabase.from('offerwall_ledger').select('id').limit(1);
  if (error || !Array.isArray(data)) {
    await reportLedgerUnreadable(error, 'cron/micro-task-sync', { now, record });
    return false;
  }
  const open = await openIds({ source: LEDGER_ALERT_SOURCE, alertname: LEDGER_ALERT });
  if (open.length) {
    await record([{
      source: LEDGER_ALERT_SOURCE,
      alertname: LEDGER_ALERT,
      event_key: `${LEDGER_ALERT}:resolved:${open.join(',')}`,
      status: 'resolved',
      severity: 'info',
      payload: { summary: 'The server reads the Earn Diamonds ledger again', resolves_event_ids: open },
    }]);
  }
  return true;
}
