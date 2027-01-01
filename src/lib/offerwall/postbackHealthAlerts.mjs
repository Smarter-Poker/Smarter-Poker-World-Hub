/**
 * Same-day owner alerts when a partner's postbacks stop or a player's
 * missing-reward claim is never credited past the expected window. Twin events
 * close the row when the next check finds the problem gone. Delivery uses the
 * operational inbox, which is the existing owner alert path.
 *
 * A START ALONE IS NOT OWED ANYTHING (alert 467016, 2027-01-01). It records that
 * the player opened the task, not that they finished it. All 14 tasks started
 * more than seven days earlier were unpaid, so the rule fired for every partner
 * a week after its first start and could never clear. Starts stay counted on
 * /admin/micro-task-postback-health and in this alert's payload.
 */
import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const POSTBACK_HEALTH_SOURCE = 'worldhub.offerwall-postback-health';
export const SILENT_ALERT = 'OfferwallPostbacksSilent';
export const RATE_DROP_ALERT = 'OfferwallPostbackRateDrop';
export const OVERDUE_ALERT = 'OfferwallCreditOverdue';
export const UNSETTLED_ALERT = 'OfferwallPostbackUnsettled';
export const LATENCY_SLOW_ALERT = 'OfferwallCreditLatencySlow';
export const CREDITS_STOPPED_ALERT = 'OfferwallCreditsStopped';

async function closeIfOpen({ source, alertname, field, value, summary, record, openIds }) {
  const ids = await openIds({ source, alertname, field, value });
  if (!ids.length) return;
  await record([{
    source,
    alertname,
    event_key: `${alertname}:${value}:resolved:${ids.join(',')}`,
    status: 'resolved',
    severity: 'info',
    payload: { [field]: value, summary, resolves_event_ids: ids },
  }]);
}

export async function recordPostbackHealthAlerts(health, {
  record = recordOperationalAlerts,
  openIds = openFiringAlertIds,
} = {}) {
  const rows = Array.isArray(health?.byProvider) ? health.byProvider : [];
  const firing = [];

  for (const row of rows) {
    if (row.status === 'silent') {
      firing.push({
        source: POSTBACK_HEALTH_SOURCE,
        alertname: SILENT_ALERT,
        event_key: alertEventKey({ alert: SILENT_ALERT, provider: row.provider }),
        status: 'firing',
        severity: 'error',
        payload: {
          problem_key: `${SILENT_ALERT}:${row.provider}`,
          provider: row.provider,
          last24hCount: row.last24hCount,
          baselineMedianDaily: row.baselineMedianDaily,
          summary: `${row.name} sent no postbacks in the last 24 hours. Its recent rate was ${row.baselineMedianDaily} a day.`,
        },
      });
    }
    if (row.status === 'rate_drop') {
      firing.push({
        source: POSTBACK_HEALTH_SOURCE,
        alertname: RATE_DROP_ALERT,
        event_key: alertEventKey({ alert: RATE_DROP_ALERT, provider: row.provider }),
        status: 'firing',
        severity: 'warning',
        payload: {
          problem_key: `${RATE_DROP_ALERT}:${row.provider}`,
          provider: row.provider,
          last24hCount: row.last24hCount,
          baselineMedianDaily: row.baselineMedianDaily,
          summary: `${row.name} postbacks fell to ${row.last24hCount} in 24 hours, against a recent rate of ${row.baselineMedianDaily} a day.`,
        },
      });
    }
    if (row.overdueClaims > 0) {
      firing.push({
        source: POSTBACK_HEALTH_SOURCE,
        alertname: OVERDUE_ALERT,
        event_key: alertEventKey({ alert: OVERDUE_ALERT, provider: row.provider }),
        status: 'firing',
        severity: 'error',
        payload: {
          problem_key: `${OVERDUE_ALERT}:${row.provider}`,
          provider: row.provider,
          overdueStarts: row.overdueStarts,
          overdueClaims: row.overdueClaims,
          summary: `${row.name} has ${row.overdueClaims} missing-reward claims past the credit window with no payment.`,
        },
      });
    }
    if (row.unsettledInbox > 0) {
      firing.push({
        source: POSTBACK_HEALTH_SOURCE,
        alertname: UNSETTLED_ALERT,
        event_key: alertEventKey({ alert: UNSETTLED_ALERT, provider: row.provider }),
        status: 'firing',
        severity: 'error',
        payload: {
          problem_key: `${UNSETTLED_ALERT}:${row.provider}`,
          provider: row.provider,
          unsettledInbox: row.unsettledInbox,
          summary: `${row.name} has ${row.unsettledInbox} stored postbacks that have not settled.`,
        },
      });
    }
  }

  const latencyRows = Array.isArray(health?.latency?.byProvider) ? health.latency.byProvider : [];
  for (const row of latencyRows) {
    if (row.status === 'slow') {
      firing.push({
        source: POSTBACK_HEALTH_SOURCE,
        alertname: LATENCY_SLOW_ALERT,
        event_key: alertEventKey({ alert: LATENCY_SLOW_ALERT, provider: row.provider }),
        status: 'firing',
        severity: 'warning',
        payload: {
          problem_key: `${LATENCY_SLOW_ALERT}:${row.provider}`,
          provider: row.provider,
          recentMedianMinutes: row.recentMedianMinutes,
          baselineMedianMinutes: row.baselineMedianMinutes,
          summary: `${row.provider} credits slowed to ${row.recentMedianMinutes} minutes against a baseline of ${row.baselineMedianMinutes}.`,
        },
      });
    }
    if (row.status === 'credits_stopped') {
      firing.push({
        source: POSTBACK_HEALTH_SOURCE,
        alertname: CREDITS_STOPPED_ALERT,
        event_key: alertEventKey({ alert: CREDITS_STOPPED_ALERT, provider: row.provider }),
        status: 'firing',
        severity: 'error',
        payload: {
          problem_key: `${CREDITS_STOPPED_ALERT}:${row.provider}`,
          provider: row.provider,
          summary: `${row.provider} has starts in the last 24 hours and no credits.`,
        },
      });
    }
  }

  if (firing.length) await record(firing);

  for (const row of rows) {
    if (row.status !== 'silent') {
      await closeIfOpen({
        source: POSTBACK_HEALTH_SOURCE, alertname: SILENT_ALERT, field: 'provider', value: row.provider,
        summary: `${row.name} postbacks are arriving again`, record, openIds,
      });
    }
    if (row.status !== 'rate_drop') {
      await closeIfOpen({
        source: POSTBACK_HEALTH_SOURCE, alertname: RATE_DROP_ALERT, field: 'provider', value: row.provider,
        summary: `${row.name} postback rate is back within its recent range`, record, openIds,
      });
    }
    if (row.overdueClaims === 0) {
      await closeIfOpen({
        source: POSTBACK_HEALTH_SOURCE, alertname: OVERDUE_ALERT, field: 'provider', value: row.provider,
        summary: `${row.name} has no missing-reward claims waiting past the credit window`, record, openIds,
      });
    }
    if (row.unsettledInbox === 0) {
      await closeIfOpen({
        source: POSTBACK_HEALTH_SOURCE, alertname: UNSETTLED_ALERT, field: 'provider', value: row.provider,
        summary: `${row.name} stored postbacks have settled`, record, openIds,
      });
    }
  }

  for (const row of latencyRows) {
    if (row.status !== 'slow') {
      await closeIfOpen({
        source: POSTBACK_HEALTH_SOURCE, alertname: LATENCY_SLOW_ALERT, field: 'provider', value: row.provider,
        summary: `${row.provider} credit latency is back within its baseline`, record, openIds,
      });
    }
    if (row.status !== 'credits_stopped') {
      await closeIfOpen({
        source: POSTBACK_HEALTH_SOURCE, alertname: CREDITS_STOPPED_ALERT, field: 'provider', value: row.provider,
        summary: `${row.provider} credits are arriving again`, record, openIds,
      });
    }
  }

  return { firing: firing.length };
}
