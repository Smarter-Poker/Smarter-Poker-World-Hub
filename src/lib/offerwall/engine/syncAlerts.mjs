/**
 * Alerts for the daily Micro Task catalog sync: a failed provider opens a row
 * in the private alert store, and the next good sync of that provider sends
 * the recovery that closes it.
 */
import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../../operationalAlerts.mjs';

export const PROVIDER_SYNC_SOURCE = 'micro-task-engine';
export const PROVIDER_SYNC_ALERT = 'MicroTaskProviderSyncFailed';

export async function recordProviderSyncAlerts(providers, {
  now = new Date(),
  record = recordOperationalAlerts,
  openIds = openFiringAlertIds,
} = {}) {
  const base = { source: PROVIDER_SYNC_SOURCE, alertname: PROVIDER_SYNC_ALERT };
  // A provider that was not asked (disabled, no credentials) proves nothing.
  const asked = (Array.isArray(providers) ? providers : []).filter((item) => item?.enabled);
  const failures = asked.filter((item) => item.ok === false).map((item) => ({
    ...base,
    event_key: alertEventKey({ provider: item.id, day: now.toISOString().slice(0, 10) }),
    status: 'firing',
    severity: 'warning',
    payload: { provider: item.id, error: item.error, keptLastGood: true },
  }));
  // Failures go first: a recovery lookup that fails must not lose them.
  if (failures.length) await record(failures);

  const recoveries = [];
  for (const item of asked.filter((row) => row.ok !== false)) {
    const open = await openIds({ ...base, field: 'provider', value: item.id });
    if (!open.length) continue;
    recoveries.push({
      ...base,
      event_key: `${PROVIDER_SYNC_ALERT}:${item.id}:resolved:${open.join(',')}`,
      status: 'resolved',
      severity: 'info',
      payload: { provider: item.id, rawCount: item.rawCount, resolves_event_ids: open },
    });
  }
  if (recoveries.length) await record(recoveries);
}
