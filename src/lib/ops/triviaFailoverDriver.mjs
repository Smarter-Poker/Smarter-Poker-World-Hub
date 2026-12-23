/**
 * Vercel failover driver for the Nightly/Matinee Trivia tournament scheduler
 * and due friend-challenge horse answers.
 *
 * Normally Hetzner runs `/cron/trivia-nightly-tournament` every minute under the
 * canonical scheduler identity `openclaw:trivia-nightly-tournament`.
 * During a Hetzner outage (such as the 5h 28m December 18 server block) or when
 * the 1-minute Hetzner runner stalls past 95 seconds, `critical-pager` on Vercel
 * steps in:
 *
 *   1. Reads that identity's newest row in
 *      `public.trivia_tournament_scheduler_runs`.
 *   2. If Hetzner is silent OR no run started within `staleThresholdSeconds`
 *      (95 s), acquires the fenced Postgres lease in
 *      `public.trivia_tournament_scheduler_leases` via
 *      `trivia_tournament_scheduler_acquire`, executes bounded
 *      `trivia_tournament_scheduler_tick` step(s) (whose round-open events fire
 *      `trg_trivia_tournament_round_live_push` -> `trivia_tournament_round_live_push_v1`),
 *      and always releases via `trivia_tournament_scheduler_release`.
 *      Postgres lease + `fencing_token` checks (`trivia_tournament_assert_fence`)
 *      guarantee Hetzner and Vercel can NEVER double-execute concurrently.
 *   3. Dispatches idempotent Nightly reminder/invite outbox RPCs, acts on due
 *      friend-challenge horse answers (`trivia_friend_challenge_horse_answers_due_v1`),
 *      announces newly accepted horse challenges (`trivia_friend_challenge_horse_acceptances_announce_v1`),
 *      and drains `push-dispatch` if Hetzner silence has not already drained it.
 *
 * Bounded and fail-open: every database/network call races a strict deadline
 * and this function NEVER throws, so `critical-pager` always delivers owner
 * outage pages even if a Trivia RPC fails.
 */
import { randomUUID } from 'node:crypto';
import { drainPushOutbox } from './hetznerSilence.mjs';
import { openFiringAlertIdsBySource, recordOperationalAlerts } from '../operationalAlerts.mjs';
import { announceHorseAcceptances } from '../trivia/friendChallengeAcceptance.mjs';
import { emitTriviaRealtimeBroadcasts } from '../trivia/realtimeBroadcast.mjs';

export const TRIVIA_SCHEDULER_ACQUIRE_RPC = 'trivia_tournament_scheduler_acquire';
export const TRIVIA_SCHEDULER_TICK_RPC = 'trivia_tournament_scheduler_tick';
export const TRIVIA_SCHEDULER_RELEASE_RPC = 'trivia_tournament_scheduler_release';
export const TRIVIA_NIGHTLY_REMINDERS_RPC = 'trivia_dispatch_nightly_reminders_v1';
export const TRIVIA_NIGHTLY_INVITES_RPC = 'trivia_dispatch_nightly_invites_v1';
export const TRIVIA_HORSE_ANSWERS_DUE_RPC = 'trivia_friend_challenge_horse_answers_due_v1';
export const DEFAULT_SCHEDULER_JOB_IDENTITY = 'openclaw:trivia-nightly-tournament';

export const TRIVIA_FAILOVER_STALE_SECONDS = 95;
export const TRIVIA_FAILOVER_LEASE_SECONDS = 60;
export const TRIVIA_FAILOVER_MAX_STEPS = 400;
export const TRIVIA_FAILOVER_REMINDER_WINDOW_MINUTES = 20;
export const TRIVIA_FAILOVER_BUDGET_MS = 18_000;
export const TRIVIA_FAILOVER_CALL_TIMEOUT_MS = 8_000;
export const TRIVIA_FAILOVER_RELEASE_RESERVE_MS = 3_000;
export const TRIVIA_FAILOVER_MIN_POLL_MS = 250;
export const TRIVIA_FAILOVER_MAX_TICKS = 3;

const TIMED_OUT = Symbol('trivia_failover_timed_out');

function isUuid(value) {
  return typeof value === 'string'
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

function parseFencingToken(value) {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof parsed === 'number' && Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

export function failoverHolderId() {
  return `vercel:critical-pager:${randomUUID()}`;
}

function realTimer(ms, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
    signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
  });
}

async function boundedQuery(makeCall, { now, deadlineAt, callTimeoutMs, timerImpl = realTimer }) {
  const remaining = deadlineAt - now();
  if (remaining <= 0) return { kind: 'timeout' };
  const timeoutMs = Math.max(1, Math.min(callTimeoutMs, remaining));
  const controller = new AbortController();
  try {
    const raw = makeCall(controller.signal);
    const builder = typeof raw?.abortSignal === 'function' ? raw.abortSignal(controller.signal) : raw;
    const promise = Promise.resolve(builder);
    promise.catch(() => undefined);
    const outcome = await Promise.race([
      promise,
      timerImpl(timeoutMs, controller.signal).then(() => TIMED_OUT),
    ]);
    controller.abort();
    if (outcome === TIMED_OUT) return { kind: 'timeout' };
    return { kind: 'result', result: outcome || { data: null, error: null } };
  } catch (err) {
    controller.abort();
    return { kind: 'thrown', message: String(err?.message || err).slice(0, 200) };
  }
}

function describeFailure(outcome, fallback = 'call_failed') {
  if (outcome.kind === 'timeout') return 'timeout';
  if (outcome.kind === 'thrown') return outcome.message || fallback;
  return String(outcome.result?.error?.message || fallback).slice(0, 200);
}

/**
 * Pure staleness classifier for `trivia_tournament_scheduler_runs`.
 */
export function classifyTriviaSchedulerStaleness({
  latestStartedAt = null,
  hetznerSilent = false,
  nowMs = Date.now(),
  staleThresholdSeconds = TRIVIA_FAILOVER_STALE_SECONDS,
} = {}) {
  const parsedMs = typeof latestStartedAt === 'string' && latestStartedAt
    ? Date.parse(latestStartedAt)
    : Number.NaN;
  const hasValidRun = Number.isFinite(parsedMs) && parsedMs > 0;
  const ageMs = hasValidRun ? Math.max(0, nowMs - parsedMs) : Number.POSITIVE_INFINITY;
  const staleSeconds = hasValidRun ? Math.floor(ageMs / 1000) : null;
  const isStale = !hasValidRun || ageMs > staleThresholdSeconds * 1000;
  const triggered = Boolean(hetznerSilent) || isStale;
  const reason = hetznerSilent
    ? (isStale ? 'hetzner_silent_and_driver_stale' : 'hetzner_silent')
    : (isStale ? (hasValidRun ? 'scheduler_stale' : 'no_scheduler_runs') : 'hetzner_driver_fresh');
  return {
    triggered,
    isStale,
    staleSeconds,
    lastStartedAt: hasValidRun ? new Date(parsedMs).toISOString() : null,
    reason,
  };
}

/**
 * Executes the bounded Vercel Trivia failover check and fenced step-in, and
 * with `report: true` writes its failure or recovery to the alert store.
 * Never throws.
 */
export async function runTriviaFailover(sb, { report = false, ...options } = {}) {
  const result = await checkTriviaFailover(sb, options);
  if (report) result.alert = await reportTriviaFailover(result);
  return result;
}

async function checkTriviaFailover(sb, {
  hetznerSilent = false,
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  env = process.env,
  holderId = failoverHolderId(),
  budgetMs = TRIVIA_FAILOVER_BUDGET_MS,
  callTimeoutMs = TRIVIA_FAILOVER_CALL_TIMEOUT_MS,
  releaseReserveMs = TRIVIA_FAILOVER_RELEASE_RESERVE_MS,
  staleThresholdSeconds = TRIVIA_FAILOVER_STALE_SECONDS,
  maxTicks = TRIVIA_FAILOVER_MAX_TICKS,
  timerImpl = realTimer,
  drain = drainPushOutbox,
  emit = emitTriviaRealtimeBroadcasts,
  notifyAccepted = null,
} = {}) {
  const startedAt = now();
  const hardDeadlineAt = startedAt + budgetMs;
  const workDeadlineAt = Math.max(startedAt + 1_000, hardDeadlineAt - releaseReserveMs);
  const errors = [];

  if (!sb || typeof sb.rpc !== 'function' || typeof sb.from !== 'function') {
    return {
      ok: false,
      triggered: false,
      staleSeconds: null,
      reason: 'supabase_unavailable',
      errors: ['supabase_unavailable'],
      ms: now() - startedAt,
    };
  }

  try {
    // 1. The identity is a constant. The database function that returns it,
    // trivia_tournament_scheduler_job(), is private: calling it from here was
    // refused on every tick, so a healthy check always answered ok: false.
    const jobIdentity = DEFAULT_SCHEDULER_JOB_IDENTITY;

    // 2. Check the newest run in public.trivia_tournament_scheduler_runs.
    const latestRunCall = await boundedQuery(
      () => sb
        .from('trivia_tournament_scheduler_runs')
        .select('run_id, holder_id, outcome, started_at, finished_at')
        .eq('job_identity', jobIdentity)
        .order('started_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      { now, deadlineAt: workDeadlineAt, callTimeoutMs, timerImpl },
    );

    let latestStartedAt = null;
    let runReadFailed = false;
    if (latestRunCall.kind !== 'result' || latestRunCall.result.error) {
      runReadFailed = true;
      errors.push(`scheduler_runs_read: ${describeFailure(latestRunCall)}`);
    } else {
      latestStartedAt = latestRunCall.result.data?.started_at ?? null;
    }

    const freshness = classifyTriviaSchedulerStaleness({
      latestStartedAt,
      hetznerSilent: Boolean(hetznerSilent),
      nowMs: now(),
      staleThresholdSeconds,
    });

    // If we could not read scheduler_runs and Hetzner is not confirmed silent,
    // fail safely without blindly contesting a healthy Hetzner lease, EXCEPT
    // trivia_tournament_scheduler_acquire is fenced anyway; still, only trigger
    // on confirmed silence or confirmed staleness (not a transient read blip).
    if (runReadFailed && !hetznerSilent) {
      return {
        ok: false,
        triggered: false,
        staleSeconds: null,
        jobIdentity,
        reason: 'scheduler_runs_unreadable',
        errors,
        ms: now() - startedAt,
      };
    }

    if (!freshness.triggered) {
      return {
        ok: errors.length === 0,
        triggered: false,
        staleSeconds: freshness.staleSeconds,
        lastStartedAt: freshness.lastStartedAt,
        jobIdentity,
        reason: freshness.reason,
        errors,
        ms: now() - startedAt,
      };
    }

    // 3. Failover triggered: step in for the fenced tournament scheduler + auxiliary drivers.
    const summary = {
      ok: true,
      triggered: true,
      reason: freshness.reason,
      staleSeconds: freshness.staleSeconds,
      lastStartedAt: freshness.lastStartedAt,
      jobIdentity,
      holderId,
      tournament: null,
      reminders: null,
      invites: null,
      horseChallenges: null,
      pushDrained: false,
      errors,
      ms: 0,
    };

    const tournamentsDisabled = env?.TRIVIA_TOURNAMENTS_ENABLED === 'false';
    const tournamentsEnabled = !tournamentsDisabled
      && (env?.TRIVIA_TOURNAMENTS_ENABLED === 'true' || env?.TRIVIA_TOURNAMENTS_ENABLED === undefined);
    const horsesEnabled = tournamentsEnabled && env?.TRIVIA_TOURNAMENT_HORSES_ENABLED !== 'false';

    if (!tournamentsEnabled) {
      summary.tournament = { skipped: 'tournaments_disabled' };
    } else {
      const acquireCall = await boundedQuery(
        () => sb.rpc(TRIVIA_SCHEDULER_ACQUIRE_RPC, {
          p_holder_id: holderId,
          p_lease_seconds: TRIVIA_FAILOVER_LEASE_SECONDS,
        }),
        { now, deadlineAt: workDeadlineAt, callTimeoutMs, timerImpl },
      );

      if (acquireCall.kind !== 'result' || acquireCall.result.error) {
        const msg = describeFailure(acquireCall, 'acquire_failed');
        errors.push(`scheduler_acquire: ${msg}`);
        summary.tournament = { ok: false, error: msg };
      } else {
        const lease = acquireCall.result.data;
        if (!lease || (lease.owner !== true && lease.owner !== false) || !isUuid(lease.run_id)) {
          errors.push('scheduler_acquire: invalid_lease_response');
          summary.tournament = { ok: false, error: 'invalid_lease_response' };
        } else if (lease.owner === false) {
          summary.tournament = {
            ok: true,
            owner: false,
            standby: true,
            runId: lease.run_id,
          };
        } else {
          const fencingToken = parseFencingToken(lease.fencing_token);
          if (fencingToken === null) {
            errors.push('scheduler_acquire: invalid_fencing_token');
            summary.tournament = { ok: false, error: 'invalid_fencing_token' };
          } else {
            let ticks = 0;
            let lastTick = null;
            let fenced = false;
            try {
              while (ticks < maxTicks && workDeadlineAt - now() >= 1_500) {
                const tickCall = await boundedQuery(
                  () => sb.rpc(TRIVIA_SCHEDULER_TICK_RPC, {
                    p_run_id: lease.run_id,
                    p_fencing_token: fencingToken,
                    p_horses_enabled: horsesEnabled,
                    p_max_steps: TRIVIA_FAILOVER_MAX_STEPS,
                  }),
                  { now, deadlineAt: workDeadlineAt, callTimeoutMs, timerImpl },
                );
                ticks += 1;
                if (tickCall.kind !== 'result') {
                  errors.push(`scheduler_tick: ${describeFailure(tickCall, 'tick_timeout_outcome_unknown')}`);
                  break;
                }
                if (tickCall.result.error) {
                  const errMsg = String(tickCall.result.error.message || 'tick_failed');
                  if (/stale_fencing_token/.test(errMsg)) {
                    fenced = true;
                  } else {
                    errors.push(`scheduler_tick: ${errMsg.slice(0, 200)}`);
                  }
                  break;
                }
                lastTick = tickCall.result.data && typeof tickCall.result.data === 'object'
                  ? tickCall.result.data
                  : {};
                if (Array.isArray(lastTick.errors) && lastTick.errors.length > 0) {
                  errors.push(`scheduler_tick_domain_errors:${lastTick.errors.length}`);
                }
                const nextPoll = Number(lastTick.next_poll_ms);
                if (
                  !Number.isFinite(nextPoll)
                  || nextPoll < TRIVIA_FAILOVER_MIN_POLL_MS
                  || nextPoll >= 15_000
                  || ticks >= maxTicks
                  || now() + nextPoll + 1_500 > workDeadlineAt
                ) {
                  break;
                }
                await sleep(nextPoll);
              }
            } finally {
              if (!fenced) {
                const releaseDeadline = Math.max(hardDeadlineAt, now() + 1_500);
                const releaseCall = await boundedQuery(
                  () => sb.rpc(TRIVIA_SCHEDULER_RELEASE_RPC, {
                    p_run_id: lease.run_id,
                    p_fencing_token: fencingToken,
                  }),
                  { now, deadlineAt: releaseDeadline, callTimeoutMs, timerImpl },
                );
                if (releaseCall.kind !== 'result' || releaseCall.result.error) {
                  errors.push(`scheduler_release: ${describeFailure(releaseCall, 'release_failed')}`);
                } else if (releaseCall.result.data?.released !== true) {
                  errors.push('scheduler_release: release_not_confirmed');
                }
              }
            }

            summary.tournament = fenced
              ? { ok: true, owner: false, fenced: true, ticks, runId: lease.run_id }
              : {
                  ok: lastTick?.healthy !== false,
                  owner: true,
                  runId: lease.run_id,
                  fencingToken,
                  ticks,
                  healthy: lastTick?.healthy ?? null,
                  actions: lastTick?.actions ?? {},
                };
          }
        }
      }

      // Auxiliary OpenClaw Nightly outbox enqueues (idempotent, no-op outside windows).
      if (workDeadlineAt - now() >= 1_000) {
        const [remCall, invCall] = await Promise.all([
          boundedQuery(
            () => sb.rpc(TRIVIA_NIGHTLY_REMINDERS_RPC, {
              p_window_minutes: TRIVIA_FAILOVER_REMINDER_WINDOW_MINUTES,
            }),
            { now, deadlineAt: workDeadlineAt, callTimeoutMs: Math.min(4_000, callTimeoutMs), timerImpl },
          ),
          boundedQuery(
            () => sb.rpc(TRIVIA_NIGHTLY_INVITES_RPC, {}),
            { now, deadlineAt: workDeadlineAt, callTimeoutMs: Math.min(4_000, callTimeoutMs), timerImpl },
          ),
        ]);
        if (remCall.kind === 'result' && !remCall.result.error) {
          summary.reminders = { dispatched: Number(remCall.result.data?.dispatched_count) || 0 };
        }
        if (invCall.kind === 'result' && !invCall.result.error) {
          summary.invites = { enqueued: Number(invCall.result.data?.enqueued) || 0 };
        }
      }
    }

    // 4. Due friend-challenge horse answers and one-time acceptance announcements.
    if (env?.TRIVIA_PVP_ENABLED !== 'false' && workDeadlineAt - now() >= 1_000) {
      const horseCall = await boundedQuery(
        () => sb.rpc(TRIVIA_HORSE_ANSWERS_DUE_RPC, {
          p_challenger_id: null,
          p_challenge_code: null,
          p_limit: 25,
          p_notify: true,
        }),
        { now, deadlineAt: workDeadlineAt, callTimeoutMs: Math.min(5_000, callTimeoutMs), timerImpl },
      );
      if (horseCall.kind !== 'result' || horseCall.result.error) {
        const msg = describeFailure(horseCall, 'horse_answers_failed');
        errors.push(`horse_answers_due: ${msg}`);
        summary.horseChallenges = { ok: false, error: msg };
      } else {
        const bound = Array.isArray(horseCall.result.data?.bound) ? horseCall.result.data.bound.length : 0;
        let announced = 0;
        if (typeof notifyAccepted === 'function' && workDeadlineAt - now() >= 1_000) {
          announced = await announceHorseAcceptances(sb, {}, { emit, notifyAccepted });
        }
        summary.horseChallenges = { ok: true, bound, announced };
      }
    }

    // 5. If failover triggered BEFORE the 10-minute Hetzner silence ladder fired,
    // drain push-dispatch so time-sensitive round-open (5m TTL) and reminder
    // (8m TTL) pushes reach devices immediately. push_dispatch_runs deduplicates
    // per 1-minute slot if Hetzner's push-dispatch is still running.
    if (!hetznerSilent && typeof drain === 'function' && workDeadlineAt - now() >= 2_000) {
      try {
        await drain();
        summary.pushDrained = true;
      } catch (drainErr) {
        // Non-fatal: push outbox remains queued for the next minute/tick.
        summary.pushDrainError = String(drainErr?.message || drainErr).slice(0, 120);
      }
    }

    summary.ok = errors.length === 0;
    summary.ms = now() - startedAt;
    return summary;
  } catch (err) {
    errors.push(String(err?.message || err).slice(0, 200));
    return {
      ok: false,
      triggered: false,
      staleSeconds: null,
      reason: 'unexpected_failover_error',
      errors,
      ms: now() - startedAt,
    };
  }
}

const FAILOVER_ALERT = { source: 'worldhub.trivia-failover', alertname: 'TriviaFailoverFailing' };

/**
 * One alert row while the failover check fails, and one recovery when it works
 * again. Never throws: critical-pager runs it after the owner pages are sent.
 */
export async function reportTriviaFailover(result, {
  nowMs = Date.now(), record = recordOperationalAlerts, findOpen = openFiringAlertIdsBySource,
} = {}) {
  try {
    const open = await findOpen(FAILOVER_ALERT);
    const failing = result?.ok !== true;
    if (failing === open.length > 0) return { failing, recorded: false };
    const errors = (result?.errors || [result?.error || 'unknown']).slice(0, 10);
    await record([{
      ...FAILOVER_ALERT,
      event_key: `trivia-failover:${failing ? 'failing' : 'recovered'}:${nowMs}`,
      status: failing ? 'firing' : 'resolved',
      severity: failing ? 'warning' : 'info',
      payload: failing
        ? {
            summary: `The Vercel backup for Trivia tournaments reported an error: ${errors[0]}`.slice(0, 400),
            errors, reason: result?.reason ?? null, stepped_in: result?.triggered === true,
            runbook: 'src/lib/ops/triviaFailoverDriver.mjs',
          }
        : { summary: 'The Vercel backup for Trivia tournaments works again.', resolves_event_ids: open },
    }]);
    return { failing, recorded: true };
  } catch (err) {
    return { recorded: false, error: String(err?.message || err).slice(0, 200) };
  }
}
