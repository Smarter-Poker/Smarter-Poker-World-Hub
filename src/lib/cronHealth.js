/**
 * cronHealth — the writer cron_health_log never had.
 *
 * WHY (audit 2026-08-12 → built 2026-08-14)
 * `/api/admin/cron-health` reads `cron_health_log` to report job health. The
 * table had a CREATE TABLE, RLS policies, a UNIQUE key on cron_name — and
 * ZERO writers anywhere (this repo, the workers repo, the Open Claw
 * dispatcher). It has therefore held zero rows for its entire life, and the
 * monitor could only ever say "0/N healthy". The dashboard was made honest
 * (NO_TELEMETRY) on the 12th; this module is the missing supply side.
 *
 * USAGE — wrap the default export of any pages/api/cron/* handler:
 *
 *     Import withCronHealth from this module in the scheduled route.
 *     async function handler(req, res) { ... }
 *     export default withCronHealth('cleanup-stale-streams', handler);
 *
 * BEHAVIOUR
 *   - Upserts one row per cron_name (the table's UNIQUE key) with
 *     last_run_at, last_status ('ok' | 'http_<code>' | 'error'),
 *     last_duration_ms and error_message.
 *   - FAIL-OPEN: a telemetry failure can never break the job. The upsert is
 *     wrapped and its errors are logged, not thrown. The handler's own
 *     behaviour — including thrown errors — is passed through untouched.
 *   - 401/403 runs are NOT recorded. Every handler gates on CRON_SECRET, so
 *     an unauthorized hit is a stranger probing the URL, not a run; letting
 *     it write would let anyone on the internet overwrite last_run_at and
 *     poison the freshness signal.
 *   - A job that keeps failing opens one operational alert and the next good
 *     run closes it (ops/cronFailureAlerts.mjs). Also fail-open.
 */
import { refuseIfDecoy } from './security/decoyCredentials.mjs';
import { createClient } from '@supabase/supabase-js';
import { nextFailureEpisode, settleFailureEpisode } from './ops/cronFailureAlerts.mjs';

// Together these are the most a cron response can be held back: 10 seconds.
const TELEMETRY_TIMEOUT_MS = 6000;
const FAILURE_ALERT_TIMEOUT_MS = 4000;
const CRON_ROUTE_PREFIX = '/api/cron';

let _client = null;
function getServiceClient() {
  if (!_client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) return null; // recorded as a skip, never a crash
    _client = createClient(url, key, { auth: { persistSession: false } });
  }
  return _client;
}

// The metadata column to store with this run, after opening or closing the job's
// failure alert. Empty (column untouched) when there is nothing to change or the
// previous run could not be read.
async function failureMetadata(client, cronName, { failed, errorMessage }) {
  const deadline = AbortSignal.timeout(FAILURE_ALERT_TIMEOUT_MS);
  const outOfTime = new Promise((_, reject) => {
    deadline.addEventListener('abort', () => reject(new Error('alert time budget spent')), { once: true });
  });
  outOfTime.catch(() => {});
  try {
    const { data: previous, error } = await client
      .from('cron_health_log')
      .select('last_run_at,metadata')
      .eq('cron_name', cronName)
      .abortSignal(deadline)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!failed && !previous?.metadata?.failure_episode) return {};
    const nowMs = Date.now();
    const next = nextFailureEpisode({ previous, failed, errorMessage, nowMs });
    // An alert that could not be written leaves the episode as it was, so the
    // next run tries again.
    let episode = next.episode || next.ended;
    try {
      episode = await Promise.race([settleFailureEpisode(cronName, next, { nowMs }), outOfTime]);
    } catch (alertErr) {
      console.warn('[cronHealth]', cronName, 'failure alert not recorded:', alertErr?.message || alertErr);
    }
    const { failure_episode: _ended, ...rest } = previous?.metadata || {};
    return { metadata: episode ? { ...rest, failure_episode: episode } : rest };
  } catch (err) {
    console.warn('[cronHealth]', cronName, 'previous run not read:', err?.message || err);
    return {};
  }
}

export function withCronHealth(cronName, handler) {
  return async function cronHealthWrapped(req, res) {
    // A planted decoy credential (src/lib/security/decoyCredentials.mjs) is
    // refused here with the normal 401 and its use recorded; any other
    // request goes on to the route's own authentication unchanged.
    if (await refuseIfDecoy(req, res, `${CRON_ROUTE_PREFIX}/${cronName}`)) return undefined;
    const started = Date.now();
    let recorded = false;

    // Record BEFORE the response is flushed. On Vercel, the invocation can be
    // frozen the moment the response ends — the first deployment of this
    // wrapper recorded in a `finally` AFTER the handler returned, and the
    // in-flight upsert was killed with it: probes returned 200 and
    // cron_health_log stayed at zero rows. The write has to happen while the
    // response is still open, so res.json / res.end / res.send are
    // intercepted and the telemetry upsert is awaited FIRST.
    const record = async (thrown) => {
      if (recorded) return;
      recorded = true;
      try {
        const code = res?.statusCode || 0;
        // Unauthorized hits are strangers probing the URL, not runs.
        if (code === 401 || code === 403) return;
        const client = getServiceClient();
        if (!client) return;
        // VOCABULARY (found via runtime logs, 2026-08-14): the table carries
        // CHECK (last_status IN ('success','error','timeout')). The first two
        // deployments wrote 'ok' / 'http_<code>' and EVERY upsert died on the
        // constraint — which also falsified the "Vercel freezes the finally"
        // theory, since the old wrapper's failure warns reached the logs too.
        // The http status detail lives in error_message instead.
        const failed = !!thrown || code >= 400;
        const status = failed ? 'error' : 'success';
        const errorMessage = thrown
          ? String(thrown?.message || thrown).slice(0, 500)
          : code >= 400
            // A job that knows why it failed sets res.cronFailureReason, so the
            // alert names the cause. "http_503" alone left a Printful refusal
            // unread for four days (alert 458796). Never put a secret in it.
            ? [`http_${code}`, res.cronFailureReason].filter(Boolean).join(': ').slice(0, 200)
            : null;
        // A run that measured nothing (a break, a closed floor) neither counts
        // toward a failure episode nor ends one.
        const metadata = res.cronRunSkipped ? {} : await failureMetadata(client, cronName, { failed, errorMessage });
        const { error: telemetryErr } = await client
          .from('cron_health_log')
          .upsert(
            {
              cron_name: cronName,
              last_run_at: new Date().toISOString(),
              last_status: status,
              last_duration_ms: Date.now() - started,
              error_message: errorMessage,
              ...metadata,
            },
            { onConflict: 'cron_name' }
          )
          // Telemetry must be recorded before the response is flushed, but it
          // must never become an unbounded extension of the cron request. The
          // dispatcher has a hard request timeout; aborting this fail-open
          // write preserves the job's real response inside that boundary.
          .abortSignal(AbortSignal.timeout(TELEMETRY_TIMEOUT_MS));
        if (telemetryErr) {
          console.warn('[cronHealth]', cronName, 'telemetry write failed:', telemetryErr.message);
        }
      } catch (telemetryErr) {
        // Fail-open by design: the job's outcome must never depend on telemetry.
        console.warn(
          '[cronHealth]',
          cronName,
          'telemetry threw:',
          telemetryErr?.message || telemetryErr
        );
      }
    };

    // Intercept every way a Pages-router response can end. `res.status(...)`
    // sets statusCode synchronously before .json()/.send() runs, so the code
    // is already correct when we record.
    for (const method of ['json', 'send', 'end']) {
      const original = res[method]?.bind(res);
      if (!original) continue;
      res[method] = (...args) => {
        // json/send/end are sync-returning; we must flush telemetry first.
        // Returning the promise keeps Next awaiting until both are done.
        return record(null).then(() => original(...args));
      };
    }

    try {
      return await handler(req, res);
    } catch (err) {
      // Handler died before responding — record the failure, then rethrow.
      await record(err);
      throw err;
    }
  };
}

export default { withCronHealth };
