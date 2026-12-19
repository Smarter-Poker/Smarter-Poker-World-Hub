/**
 * Pages the owner when every job on Hetzner goes silent.
 *
 * On 2026-12-18 Hetzner blocked the public address of all seven servers from
 * 4:50 to 10:18 AM Central. Nothing reached the owner: the job dispatcher, its
 * SMS path and the account watch all run on those servers. The critical pager
 * runs on Vercel and reads the database on Supabase, so it can see the silence
 * and still send email and SMS.
 *
 * SIGNAL: the dispatcher fires these two jobs every minute against two separate
 * services, and each run writes cron_execution_log. In the 45 days before the
 * outage the longest gap was 22 minutes, once, and 6 minutes otherwise.
 *
 * One page per step of a silence (10 minutes, then about 1 hour, 4 hours, then
 * daily), because one missed message must not be the only warning. Each is a
 * row in sp_critical_pages under a unique key, which the pager already delivers
 * by email and SMS, retries and receipts.
 *
 * Push notifications are drained by a dispatcher job too, so during the outage
 * every push waited in the outbox, the owner's included. While Hetzner is
 * silent this runs that drain from here; its own slot claim stops a double send.
 */
import { openFiringAlertIds, recordOperationalAlerts } from '../operationalAlerts.mjs';

export const HEARTBEAT_JOBS = Object.freeze(['/cron/hard-stop', '/commander/internal/floor-call-alerts']);
export const HETZNER_SOURCE = 'worldhub.hetzner-silence';
export const HETZNER_ALERT = 'HetznerJobsSilent';
const MINUTE = 60 * 1000;
const DAY = 24 * 60;
const STEPS_MINUTES = [10, 70, 250];

/** Which page of the ladder a silence has reached; null while it is healthy. Pure. */
export function silenceStep(minutes) {
  if (!(minutes >= STEPS_MINUTES[0])) return null;
  if (minutes >= DAY) return STEPS_MINUTES.length + Math.floor(minutes / DAY) - 1;
  return STEPS_MINUTES.filter((m) => minutes >= m).length - 1;
}

export function silencePage(lastRunMs, nowMs) {
  const minutes = Math.floor((nowMs - lastRunMs) / MINUTE);
  const step = silenceStep(minutes);
  if (step === null) return null;
  const since = new Date(lastRunMs).toISOString();
  const at = new Date(lastRunMs).toLocaleString('en-US', {
    timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
  return {
    dedupe_key: `hetzner_silent:${since}:${step}`,
    rule: 'hetzner_silent',
    title: `Every Hetzner job has been silent since ${at} Central. Check the servers and the Hetzner account and bill`,
    detail: { last_run_at: since, silent_minutes: minutes, jobs: HEARTBEAT_JOBS },
  };
}

async function lastHeartbeat(sb) {
  const reads = await Promise.all(HEARTBEAT_JOBS.map((job) => sb.from('cron_execution_log')
    .select('started_at').eq('job_name', job).order('started_at', { ascending: false }).limit(1).maybeSingle()));
  const failed = reads.find((r) => r.error);
  if (failed) throw new Error(`heartbeat read: ${failed.error.message}`);
  const newest = Math.max(...reads.map((r) => Date.parse(r.data?.started_at || '') || 0));
  if (!newest) throw new Error('heartbeat read: no Hetzner job has ever recorded a run');
  return newest;
}

/** Runs the push outbox job that Hetzner is not running. */
export async function drainPushOutbox({ fetchImpl = fetch } = {}) {
  const response = await fetchImpl('https://smarter.poker/api/cron/push-dispatch', {
    headers: { Authorization: `Bearer ${process.env.CRON_SECRET || ''}` }, signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error(`push drain: http ${response.status}`);
}

export async function watchHetznerSilence(sb, {
  nowMs = Date.now(), drain = drainPushOutbox, record = recordOperationalAlerts, findOpen = openFiringAlertIds,
} = {}) {
  const lastRunMs = await lastHeartbeat(sb);
  const page = silencePage(lastRunMs, nowMs);
  const base = { source: HETZNER_SOURCE, alertname: HETZNER_ALERT };
  if (!page) {
    const ids = await findOpen({ ...base, field: 'scope', value: 'hetzner' });
    if (ids.length) {
      await record([{ ...base, event_key: `${HETZNER_ALERT}:resolved:${ids.join(',')}`, status: 'resolved', severity: 'info',
        payload: { scope: 'hetzner', resolves_event_ids: ids, resolved_at: new Date(nowMs).toISOString(), summary: 'Hetzner jobs are running again' } }]);
    }
    return { silent: false, resolved: ids.length };
  }
  // The page row goes in first: the owner's email and SMS must not wait on the alert inbox.
  const { error } = await sb.from('sp_critical_pages').upsert(page, { onConflict: 'dedupe_key', ignoreDuplicates: true });
  if (error) throw new Error(`page write: ${error.message}`);
  await record([{ ...base, event_key: `${HETZNER_ALERT}:${page.detail.last_run_at}`, status: 'firing', severity: 'critical',
    payload: { scope: 'hetzner', last_run_at: page.detail.last_run_at, summary: page.title } }]);
  await drain();
  return { silent: true, silent_minutes: page.detail.silent_minutes };
}
