/**
 * A scheduled job that keeps failing raises an alert.
 *
 * withCronHealth recorded every failure in cron_health_log and told nobody:
 * the daily Trivia economy audit failed every morning from 2026-12-12 to
 * 2026-12-18 and the only trace was a row on an admin page. A failing run now
 * opens one operational alert per failure episode, and the first good run
 * closes it.
 *
 * WHEN: at the second failure in a row, so one blip on a frequent job is not an
 * alert; or at the first failure when the job's previous run was at least six
 * hours earlier, because a daily job's "second in a row" is a day later.
 *
 * The episode lives in cron_health_log.metadata.failure_episode. `alerted` is
 * set only after the alert was recorded, so an alert that could not be written
 * is tried again on the next failing run; the event key is the episode's, so a
 * repeat never opens a second row.
 */
import { PLAYER_CHECK_ALERT } from '../playerCheck.mjs';
import { alertEventKey, openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const CRON_FAILURE_SOURCE = 'worldhub.cron-health';
export const CRON_FAILURE_ALERT = 'ScheduledJobFailing';
/** Jobs whose failure is a player problem, not a job problem. */
export const NAMED_ALERTS = Object.freeze({ 'table-socket-probe': PLAYER_CHECK_ALERT });
export const alertnameFor = (cronName) => NAMED_ALERTS[cronName]?.alertname || CRON_FAILURE_ALERT;
export const INFREQUENT_RUN_MS = 6 * 60 * 60 * 1000;

const object = (v) => (v !== null && typeof v === 'object' && !Array.isArray(v) ? v : {});

/** The episode this run belongs to, and whether it opens or closes an alert. Pure. */
export function nextFailureEpisode({ previous, failed, errorMessage = null, nowMs }) {
  const metadata = object(previous?.metadata);
  const open = metadata.failure_episode ? object(metadata.failure_episode) : null;
  if (!failed) return { action: open?.alerted ? 'resolve' : 'none', episode: null, ended: open };
  const episode = {
    since: open?.since || new Date(nowMs).toISOString(),
    count: (Number(open?.count) || 0) + 1,
    last_error: errorMessage,
    alerted: Boolean(open?.alerted),
  };
  const previousRun = Date.parse(previous?.last_run_at || '');
  const infrequent = Number.isFinite(previousRun) && nowMs - previousRun >= INFREQUENT_RUN_MS;
  return { action: !episode.alerted && (episode.count >= 2 || infrequent) ? 'fire' : 'none', episode, ended: null };
}

export function cronFailureEvent(cronName, episode) {
  const named = NAMED_ALERTS[cronName];
  return {
    source: CRON_FAILURE_SOURCE,
    event_key: alertEventKey({ cron: cronName, since: episode.since }),
    alertname: alertnameFor(cronName),
    status: 'firing',
    severity: named?.severity || 'warning',
    payload: {
      cron: cronName, failing_since: episode.since, failures_in_a_row: episode.count, last_error: episode.last_error,
      summary: `${named?.subject || `Scheduled job ${cronName}`} is failing (${episode.last_error || 'no error text'})`,
    },
  };
}

/** Carries out the action. Returns the episode to store; throws if an alert write fails. */
export async function settleFailureEpisode(cronName, next, {
  nowMs, record = recordOperationalAlerts, findOpen = openFiringAlertIds,
}) {
  // One attempt: this runs before the job's own response is sent.
  const once = { retryDelaysMs: [] };
  if (next.action === 'fire') {
    await record([cronFailureEvent(cronName, next.episode)], once);
    return { ...next.episode, alerted: true };
  }
  if (next.action === 'resolve') {
    const alertname = alertnameFor(cronName);
    const ids = await findOpen({ source: CRON_FAILURE_SOURCE, alertname, field: 'cron', value: cronName });
    if (ids.length) {
      await record([{
        source: CRON_FAILURE_SOURCE,
        event_key: `${alertname}:resolved:${ids.join(',')}`,
        alertname, status: 'resolved', severity: 'info',
        payload: { cron: cronName, resolves_event_ids: ids, resolved_at: new Date(nowMs).toISOString(),
          summary: `Scheduled job ${cronName} completed again` },
      }], once);
    }
  }
  return next.episode;
}
