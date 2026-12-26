/**
 * Alerts for the daily Micro Task catalog sync: a failed provider opens a row
 * in the private alert store, and the next good sync of that provider sends
 * the recovery that closes it. A sync that stopped outright opens its own row,
 * closed by the next sync that finishes. A partner whose postback check fails
 * opens a row too, and its next passing check closes it.
 */
import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../../operationalAlerts.mjs';

export const PROVIDER_SYNC_SOURCE = 'micro-task-engine';
export const PROVIDER_SYNC_ALERT = 'MicroTaskProviderSyncFailed';

export const CANARY_ALERT = 'MicroTaskPostbackCanaryFailed';
export const SYNC_STOPPED_ALERT = 'MicroTaskSyncFailed';
const SYNC_JOB = 'micro-task-sync';

/** The whole sync threw before any provider result existed. */
export async function recordSyncStoppedAlert(error, { now = new Date(), record = recordOperationalAlerts } = {}) {
  await record([{
    source: PROVIDER_SYNC_SOURCE,
    alertname: SYNC_STOPPED_ALERT,
    event_key: alertEventKey({ job: SYNC_JOB, day: now.toISOString().slice(0, 10) }),
    status: 'firing',
    severity: 'error',
    payload: { problem_key: `${SYNC_STOPPED_ALERT}:${SYNC_JOB}`, job: SYNC_JOB, error },
  }]);
}

/** Called with the results of a sync that finished. */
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
    payload: { problem_key: `${PROVIDER_SYNC_ALERT}:${item.id}`, provider: item.id, error: item.error, keptLastGood: true },
  }));
  // Failures go first: a recovery lookup that fails must not lose them.
  if (failures.length) await record(failures);

  const recoveries = [];
  // Reaching here means the sync finished.
  const stopped = await openIds({ source: PROVIDER_SYNC_SOURCE, alertname: SYNC_STOPPED_ALERT, field: 'job', value: SYNC_JOB });
  if (stopped.length) {
    recoveries.push({
      source: PROVIDER_SYNC_SOURCE,
      alertname: SYNC_STOPPED_ALERT,
      event_key: `${SYNC_STOPPED_ALERT}:resolved:${stopped.join(',')}`,
      status: 'resolved',
      severity: 'info',
      payload: { job: SYNC_JOB, resolves_event_ids: stopped },
    });
  }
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

/** Called with the per-partner results of the daily postback check. */
export async function recordCanaryAlerts(results, {
  now = new Date(),
  record = recordOperationalAlerts,
  openIds = openFiringAlertIds,
} = {}) {
  const base = { source: PROVIDER_SYNC_SOURCE, alertname: CANARY_ALERT };
  const rows = Array.isArray(results) ? results : [];
  const failures = rows.filter((row) => !row.ok).map((row) => ({
    ...base,
    event_key: alertEventKey({ canary: row.id, day: now.toISOString().slice(0, 10) }),
    status: 'firing',
    severity: 'error',
    payload: { provider: row.id, ...row, problem_key: `${CANARY_ALERT}:${row.id}`, summary: `The ${row.id} postback failed its daily check` },
  }));
  // Failures go first: a recovery lookup that fails must not lose them.
  if (failures.length) await record(failures);

  const recoveries = [];
  for (const row of rows.filter((item) => item.ok)) {
    const open = await openIds({ ...base, field: 'provider', value: row.id });
    if (!open.length) continue;
    recoveries.push({
      ...base,
      event_key: `${CANARY_ALERT}:${row.id}:resolved:${open.join(',')}`,
      status: 'resolved',
      severity: 'info',
      payload: { provider: row.id, summary: `The ${row.id} postback passes its daily check again`, resolves_event_ids: open },
    });
  }
  if (recoveries.length) await record(recoveries);
}
