-- =============================================================================
-- scheduled_job_watch.sql
-- =============================================================================
-- TIER:        2 (one new function, one new small table; no existing object changes)
-- AUTHOR:      Claude (Trivia lane)
-- AFFECTS:     public.scheduled_job_watch_v1() (new), public.database_call_windows (new)
-- IRREVERSIBLE: no (rollback at the end)
--
-- WHY (ledger 198): three jobs failed on 2026-12-18 for one reason, a database
--   call that had grown into its time limit, and nothing said so beforehand.
--   The Trivia question health check was averaging 76% of its limit for days.
--   The jobs that run on Hetzner had a second gap: only a hand-kept list of
--   them alerts anyone, so the chip-dump scan failed 7 of 12 runs unseen.
--
-- WHAT: one read for the critical pager (Vercel, every 5 minutes):
--   failing    each Hetzner-dispatched job whose last two runs failed; or whose
--              last run failed when its runs are at least six hours apart; or
--              with three failures in its last ten runs, one of them in the last
--              three. The last rule keeps a job that fails every other run in
--              one alert instead of opening and closing it all day.
--   near_limit each function whose calls averaged 60% or more of the time limit
--              they run under, over a closed window of at least 12 hours and 5
--              calls. The window is why a function that was fixed leaves the
--              list: pg_stat_statements alone averages since its last reset.
--   Measured on production the day it was written, over five days of calls,
--   60% named exactly one function: the question health check, at 76%. The next
--   was at 46%.
--
-- The statistics hold normalised query text, never values. Only the function
-- name, call count and timing leave this function.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

CREATE TABLE public.database_call_windows (
    role_name   text        NOT NULL,
    fn          text        NOT NULL,
    base_calls  bigint      NOT NULL,
    base_ms     numeric     NOT NULL,
    opened_at   timestamptz NOT NULL,
    last_calls  bigint,
    last_mean_ms numeric,
    closed_at   timestamptz,
    PRIMARY KEY (role_name, fn)
);
ALTER TABLE public.database_call_windows ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.database_call_windows FROM PUBLIC, anon, authenticated;
COMMENT ON TABLE public.database_call_windows IS
    'Average time of each database function over its last closed window. Written only by scheduled_job_watch_v1.';

CREATE FUNCTION public.scheduled_job_watch_v1()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_now timestamptz := clock_timestamp();
    v_failing jsonb;
    v_near jsonb;
BEGIN
    WITH runs AS MATERIALIZED (
        SELECT l.job_name, l.status, l.started_at, l.error,
               row_number() OVER w AS rn,
               lead(l.started_at) OVER w AS previous_at
          FROM public.cron_execution_log l
         WHERE l.started_at > v_now - interval '8 days'
           AND l.status IN ('success', 'error')
           -- The dispatcher's own probe of a route that must not exist.
           AND l.job_name NOT LIKE '%\_\_auth\_probe%'
        WINDOW w AS (PARTITION BY l.job_name ORDER BY l.started_at DESC)
    ), jobs AS (
        SELECT r.job_name,
               bool_or(r.rn = 1 AND r.status = 'error') AS last_failed,
               bool_or(r.rn = 2 AND r.status = 'error') AS previous_failed,
               max(r.started_at - r.previous_at) FILTER (WHERE r.rn = 1) AS gap,
               count(*) FILTER (WHERE r.status = 'error') AS failed,
               count(*) FILTER (WHERE r.status = 'error' AND r.rn <= 3) AS failed_lately,
               count(*) AS runs,
               min(r.started_at) FILTER (WHERE r.status = 'error') AS first_failed_at,
               (array_agg(r.error ORDER BY r.rn) FILTER (WHERE r.status = 'error'))[1] AS last_error
          FROM runs r
         WHERE r.rn <= 10
         GROUP BY r.job_name
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
               'job', j.job_name, 'failed', j.failed, 'runs', j.runs,
               'first_failed_at', j.first_failed_at, 'last_error', left(j.last_error, 300)) ORDER BY j.job_name), '[]'::jsonb)
      INTO v_failing
      FROM jobs j
     WHERE (j.last_failed AND j.previous_failed)
        OR (j.last_failed AND j.gap >= interval '6 hours')
        OR (j.failed >= 3 AND j.failed_lately >= 1);

    -- Close each window that is old enough and open the next. A lower count than
    -- the window opened with means the statistics were reset: start again.
    INSERT INTO public.database_call_windows AS w (role_name, fn, base_calls, base_ms, opened_at)
    SELECT c.role_name, c.fn, c.calls, c.ms, v_now
      FROM (SELECT r.rolname::text AS role_name, substring(s.query FROM '"public"\."([a-z0-9_]+)"\(') AS fn,
                   sum(s.calls)::bigint AS calls, sum(s.total_exec_time)::numeric AS ms
              FROM extensions.pg_stat_statements s
              JOIN pg_catalog.pg_roles r ON r.oid = s.userid
             WHERE r.rolname IN ('service_role', 'authenticated', 'anon')
               AND s.query LIKE '%pgrst%'
             GROUP BY 1, 2) c
     WHERE c.fn IS NOT NULL
    ON CONFLICT (role_name, fn) DO UPDATE
       SET last_calls = CASE WHEN EXCLUDED.base_calls >= w.base_calls THEN EXCLUDED.base_calls - w.base_calls ELSE w.last_calls END,
           last_mean_ms = CASE WHEN EXCLUDED.base_calls > w.base_calls AND EXCLUDED.base_ms >= w.base_ms
                               THEN (EXCLUDED.base_ms - w.base_ms) / (EXCLUDED.base_calls - w.base_calls)
                               WHEN EXCLUDED.base_calls = w.base_calls THEN NULL
                               ELSE w.last_mean_ms END,
           closed_at = CASE WHEN EXCLUDED.base_calls >= w.base_calls THEN v_now ELSE w.closed_at END,
           base_calls = EXCLUDED.base_calls, base_ms = EXCLUDED.base_ms, opened_at = v_now
     WHERE w.opened_at <= v_now - interval '12 hours' OR EXCLUDED.base_calls < w.base_calls;

    WITH limits AS (
        SELECT w.role_name, w.fn, w.last_calls, w.last_mean_ms,
               coalesce((SELECT min(split_part(c, '=', 2)) FROM pg_catalog.pg_proc p, unnest(p.proconfig) c
                          WHERE p.pronamespace = 'public'::regnamespace AND p.proname = w.fn AND c LIKE 'statement_timeout=%'),
                        (SELECT split_part(c, '=', 2) FROM pg_catalog.pg_roles r, unnest(r.rolconfig) c
                          WHERE r.rolname = w.role_name AND c LIKE 'statement_timeout=%')) AS raw
          FROM public.database_call_windows w
         WHERE w.last_calls >= 5 AND w.last_mean_ms IS NOT NULL AND w.closed_at > v_now - interval '3 days'
    ), timed AS (
        SELECT l.*, 1000 * extract(epoch FROM (CASE WHEN l.raw ~ '^[0-9]+$' THEN l.raw || 'ms' ELSE l.raw END)::interval) AS limit_ms
          FROM limits l
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
               'fn', t.fn, 'role', t.role_name, 'calls', t.last_calls, 'mean_ms', round(t.last_mean_ms),
               'limit_ms', round(t.limit_ms), 'percent', round(100 * t.last_mean_ms / t.limit_ms)) ORDER BY t.fn, t.role_name), '[]'::jsonb)
      INTO v_near
      FROM timed t
     WHERE t.limit_ms > 0 AND t.last_mean_ms >= 0.6 * t.limit_ms;

    RETURN jsonb_build_object('success', true, 'checked_at', v_now, 'failing', v_failing, 'near_limit', v_near);
END;
$function$;
REVOKE ALL ON FUNCTION public.scheduled_job_watch_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.scheduled_job_watch_v1() TO service_role;

DO $post$
DECLARE r jsonb := public.scheduled_job_watch_v1();
BEGIN
    IF (r ->> 'success')::boolean IS NOT TRUE OR jsonb_typeof(r -> 'failing') <> 'array' OR jsonb_typeof(r -> 'near_limit') <> 'array' THEN
        RAISE EXCEPTION 'post-check failed: %', r;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.database_call_windows) THEN
        RAISE EXCEPTION 'post-check failed: no call window was opened';
    END IF;
    IF has_function_privilege('anon', 'public.scheduled_job_watch_v1()', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.scheduled_job_watch_v1()', 'EXECUTE')
       OR has_table_privilege('authenticated', 'public.database_call_windows', 'SELECT') THEN
        RAISE EXCEPTION 'post-check failed: a client role can read the watch';
    END IF;
END
$post$;
COMMIT;

-- ROLLBACK:
-- DROP FUNCTION public.scheduled_job_watch_v1();
-- DROP TABLE public.database_call_windows;
