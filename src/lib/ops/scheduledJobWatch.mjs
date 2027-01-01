/**
 * Alerts for jobs that run on Hetzner and for database calls near their limit.
 *
 * The critical pager (Vercel, every 5 minutes) asks scheduled_job_watch_v1 what
 * is wrong now; this turns the answer into one open alert per job or function
 * and closes it when the answer no longer names it. The rules live in the
 * database function (migration scheduled_job_watch, ledger row 198).
 */
import { recordOperationalAlerts } from '../operationalAlerts.mjs';
import { CANCELLED } from './cancelledCallAlert.mjs';

export const JOB_WATCH_SOURCE = 'worldhub.scheduled-job-watch';
const JOB = 'HetznerJobFailing';
const LIMIT = 'DatabaseCallNearItsTimeLimit';
// A server reports a cancelled call when it happens, so this watch cannot ask whether it still does.
// A function still being cancelled files a row for the new day; the old one closes after a quiet day.
const CANCELLED_QUIET_MS = 24 * 60 * 60 * 1000;

/** Every condition the watch answer names, keyed by alert and subject. Pure. */
export function jobWatchConditions(watch) {
  return [
    ...(watch?.failing || []).map((j) => ({
      alertname: JOB, subject: j.job, detail: j,
      summary: `${j.job} failed ${j.failed} of its last ${j.runs} runs (${j.last_error || 'no error text'})`,
    })),
    ...(watch?.near_limit || []).map((c) => ({
      alertname: LIMIT, subject: c.fn, detail: c,
      summary: `${c.fn} averages ${c.mean_ms} ms, ${c.percent}% of its ${c.limit_ms} ms limit. Make it cheaper before it is cancelled`,
    })),
  ];
}

/** What to record: one event per new condition, one per open alert that has ended. Pure. */
export function jobWatchEvents(conditions, openRows, nowMs, source = JOB_WATCH_SOURCE) {
  const key = (alertname, subject) => `${alertname}:${subject}`;
  const open = new Set(openRows.map((r) => key(r.alertname, r.payload?.subject)));
  const now = new Set(conditions.map((c) => key(c.alertname, c.subject)));
  // At most one a day for one subject, also if somebody closes it while it still fails.
  const day = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: 'America/Chicago' });
  const firing = conditions.filter((c) => !open.has(key(c.alertname, c.subject))).map((c) => ({
    source, event_key: `${key(c.alertname, c.subject)}:${day}`, alertname: c.alertname,
    status: 'firing', severity: 'warning', payload: { problem_key: key(c.alertname, c.subject), subject: c.subject, summary: c.summary, detail: c.detail },
  }));
  const ended = openRows.filter((r) => !now.has(key(r.alertname, r.payload?.subject))).map((r) => ({
    source, event_key: `${r.alertname}:resolved:${r.id}`, alertname: r.alertname,
    status: 'resolved', severity: 'info',
    payload: { subject: r.payload?.subject, resolves_event_ids: [r.id], resolved_at: new Date(nowMs).toISOString(),
      summary: `${r.payload?.subject} is no longer reported` },
  }));
  return [...firing, ...ended];
}

export async function watchScheduledJobs(sb, { nowMs = Date.now(), record = recordOperationalAlerts } = {}) {
  const { data: watch, error } = await sb.rpc('scheduled_job_watch_v1');
  if (error || watch?.success !== true) throw new Error(`job watch: ${error?.message || 'no answer'}`);
  const { data: openRows, error: openError } = await sb.from('operational_alert_events')
    .select('id,alertname,payload,last_received_at').eq('source', JOB_WATCH_SOURCE).eq('status', 'firing')
    .in('alertname', [JOB, LIMIT, CANCELLED])
    .in('investigation_status', ['new', 'investigating']).limit(200);
  if (openError) throw new Error(`open alerts: ${openError.message}`);
  const conditions = jobWatchConditions(watch);
  const closable = (openRows || []).filter((r) => r.alertname !== CANCELLED || nowMs - Date.parse(r.last_received_at) > CANCELLED_QUIET_MS);
  const events = jobWatchEvents(conditions, closable, nowMs);
  if (events.length) await record(events);
  return { conditions: conditions.length, recorded: events.length };
}
