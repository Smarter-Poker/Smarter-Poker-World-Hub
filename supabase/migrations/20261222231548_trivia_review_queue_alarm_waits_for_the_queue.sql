-- ============================================================================
-- 20261222231548_trivia_review_queue_alarm_waits_for_the_queue.sql
-- Reserved against origin/main and every remote branch (scripts/new-migration.mjs).
--
-- ALERT: TriviaReviewQueueStalled, operational_alert_events row 459468
--   (2026-12-19 16:30Z to 2026-12-20 04:30Z, 13 deliveries): "26 questions await
--   review; no review recorded in 48 h".
--
-- ROOT CAUSE: the alarm asks how long ago the last review was, not how long a
--   question has waited. The queue was empty from the 2026-12-17 05:05Z review
--   until 20261219153611 put 26 questions in it at about 15:36Z on 2026-12-19.
--   With nothing to review there was no review, so the first health run after
--   the questions arrived already read 59 hours and reported a stalled queue.
--   They were reviewed at 05:06Z the next morning, 14 hours after arriving.
--
-- FIX: the alarm also requires that no health run in the last 48 hours saw an
--   empty queue. The hourly runs already record review_queue, so a queue that
--   has really waited 48 hours still alarms, and so does one whose health runs
--   are missing. The 48 hour limit is unchanged.
--
-- MEASURED (all 676 runs recorded since 2026-10-01): the old rule was true in 13,
--   all in this episode; the new rule in none.
-- One function body. No table, player, wallet or ledger row is touched.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $migrate$
DECLARE
    v_def text := pg_get_functiondef('public.trivia_question_health_v1(boolean)'::regprocedure);
    v_old constant text := $o$IF v_queue > 0 AND (v_last_review IS NULL OR v_last_review < v_now - interval '48 hours') THEN$o$;
    v_new constant text := $n$IF v_queue > 0 AND (v_last_review IS NULL OR v_last_review < v_now - interval '48 hours')
       -- The queue itself has waited: no run in those 48 hours saw it empty.
       AND NOT EXISTS (SELECT 1 FROM public.trivia_question_health_runs q
                        WHERE q.ran_at > v_now - interval '48 hours'
                          AND (q.metrics ->> 'review_queue')::integer = 0) THEN$n$;
BEGIN
    IF md5(v_def) <> 'c7410aac2cd4026f562dd5b0f10ce330' THEN
        RAISE EXCEPTION 'trivia_question_health_v1 changed since it was read (md5 %)', md5(v_def);
    END IF;
    IF (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 THEN
        RAISE EXCEPTION 'review-queue condition expected exactly once';
    END IF;
    EXECUTE replace(v_def, v_old, v_new);
END
$migrate$;

DO $postflight$
DECLARE v jsonb := public.trivia_question_health_v1(false);
BEGIN
    IF (v ->> 'success')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'health check fails: %', v; END IF;
END
$postflight$;

COMMIT;

-- ROLLBACK: a new migration that replaces the added NOT EXISTS clause with nothing.
