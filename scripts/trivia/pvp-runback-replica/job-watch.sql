\set ON_ERROR_STOP on
-- The scheduled job watch (ledger 198): each rule against an obvious bad case
-- and the ordinary case beside it.
CREATE FUNCTION assert_ok(ok boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF ok IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; END $$;
CREATE FUNCTION failing() RETURNS text LANGUAGE sql AS $$
    SELECT coalesce(string_agg(j->>'job', ',' ORDER BY j->>'job'), '') FROM jsonb_array_elements(scheduled_job_watch_v1()->'failing') j $$;
CREATE FUNCTION near() RETURNS text LANGUAGE sql AS $$
    SELECT coalesce(string_agg(j->>'fn' || ':' || (j->>'percent'), ',' ORDER BY j->>'fn'), '') FROM jsonb_array_elements(scheduled_job_watch_v1()->'near_limit') j $$;
-- newest first: s success, e error
CREATE FUNCTION job(p_name text, p_runs text, p_every interval) RETURNS void LANGUAGE sql AS $$
    INSERT INTO cron_execution_log(job_name,status,started_at,error)
    SELECT p_name, CASE c WHEN 'e' THEN 'error' WHEN 'r' THEN 'running' ELSE 'success' END,
           now() - (n - 1) * p_every - interval '1 minute', CASE c WHEN 'e' THEN 'HTTP 500' END
      FROM regexp_split_to_table(p_runs, '') WITH ORDINALITY t(c, n) $$;
TRUNCATE cron_execution_log;
SELECT job('healthy', 'ssssssssss', '1 minute'), job('one-blip', 'esssssssss', '15 minutes'),
       job('recovered', 'sesssssss', '15 minutes'), job('twice', 'eessssssss', '15 minutes'),
       job('every-other', 'sesesessss', '30 minutes'), job('old-trouble', 'sssseeeess', '30 minutes'),
       job('daily', 'essss', '1 day'), job('running-now', 'reess', '15 minutes'),
       job('/cron/__auth_probe_no_such_route__', 'eeeeeeeeee', '5 minutes');
SELECT assert_ok(failing() = 'daily,every-other,running-now,twice', 'failing jobs: ' || failing());

-- Time limits: 8 s from the role, 30 s from the function itself.
TRUNCATE extensions.pg_stat_statements;
TRUNCATE database_call_windows;
CREATE FUNCTION calls(p_fn text, p_calls bigint, p_ms numeric) RETURNS void LANGUAGE sql AS $$
    INSERT INTO extensions.pg_stat_statements SELECT 'service_role'::regrole, 'WITH pgrst_source AS (SELECT * FROM "public"."' || p_fn || '"($1))', p_calls, p_ms $$;
CREATE FUNCTION public.has_own_limit() RETURNS int LANGUAGE sql SET statement_timeout TO '30s' AS 'SELECT 1';
-- Five days of slow calls from before the watch existed prove nothing about now.
SELECT calls('slow', 100, 100 * 7000), calls('quick', 100, 100 * 50), calls('has_own_limit', 100, 100 * 7000), calls('rare', 100, 100 * 7000), calls('fixed', 100, 100 * 7000);
SELECT assert_ok(near() = '', 'an open window names nothing: ' || near());
UPDATE extensions.pg_stat_statements SET calls = calls + 10, total_exec_time = total_exec_time + 10 * CASE
    WHEN query LIKE '%"slow"%' OR query LIKE '%"has_own_limit"%' THEN 5600 WHEN query LIKE '%"fixed"%' THEN 900 ELSE 50 END
 WHERE query NOT LIKE '%"rare"%';
UPDATE extensions.pg_stat_statements SET calls = calls + 2, total_exec_time = total_exec_time + 2 * 7000 WHERE query LIKE '%"rare"%';
SELECT assert_ok(near() = '', 'a window under 12 hours is not closed');
UPDATE database_call_windows SET opened_at = opened_at - interval '13 hours';
SELECT assert_ok(near() = 'slow:70', 'only the slow function is named: ' || near());
SELECT assert_ok(near() = 'slow:70', 'and it stays named until its next window closes');
-- It is fixed: the next window drops it although the all-time average is still slow.
UPDATE extensions.pg_stat_statements SET calls = calls + 10, total_exec_time = total_exec_time + 10 * 900;
UPDATE database_call_windows SET opened_at = opened_at - interval '13 hours';
SELECT assert_ok(near() = '', 'a fixed function leaves the list: ' || near());
-- The statistics are reset: no negative or invented average.
UPDATE extensions.pg_stat_statements SET calls = 1, total_exec_time = 7000;
SELECT assert_ok(near() = '', 'a reset opens new windows: ' || near());
SELECT assert_ok((SELECT bool_and(base_calls = 1) FROM database_call_windows), 'every window restarted');

-- Horses that are not answering (ledger 199).
CREATE FUNCTION silent(p_age interval, p_horses int, p_unopened int, p_unanswered int, p_status text DEFAULT 'open') RETURNS text LANGUAGE plpgsql AS $$
DECLARE r text;
BEGIN
    DELETE FROM trivia_tournament_seats; DELETE FROM trivia_tournament_bracket_rounds; DELETE FROM trivia_tournament_horse_actions;
    INSERT INTO trivia_tournament_bracket_rounds VALUES (md5('t')::uuid, 1, p_status, now() - p_age, now() - p_age + interval '300 seconds');
    INSERT INTO trivia_tournament_seats
        SELECT md5('m' || g)::uuid, 1, md5('t')::uuid, 1, 'horse', CASE WHEN g > p_unopened THEN now() - p_age END FROM generate_series(1, p_horses) g;
    INSERT INTO trivia_tournament_horse_actions
        SELECT md5('m' || g)::uuid, 1, 1, CASE WHEN g > p_unopened + p_unanswered THEN 'recorded' END FROM generate_series(1, p_horses) g;
    SELECT string_agg(a->>'code' || ' ' || (a->>'silent') || '/' || (a->>'horses'), ',') INTO r
      FROM jsonb_array_elements(trivia_tournament_health_v1()->'alerts') a WHERE a->>'code' = 'horses_not_answering';
    RETURN coalesce(r, '');
END $$;
SELECT assert_ok(silent('151 seconds', 256, 216, 0) = 'horses_not_answering 216/256', 'the December 17 round is reported');
SELECT assert_ok(silent('151 seconds', 256, 0, 256) = 'horses_not_answering 256/256', 'seated but never answering is reported');
SELECT assert_ok(silent('140 seconds', 256, 216, 0) = '', 'not before two and a half minutes');
SELECT assert_ok(silent('200 seconds', 256, 0, 0) = '', 'a round being played is healthy');
SELECT assert_ok(silent('200 seconds', 256, 6, 6) = '', 'a few late horses are not an alarm');
SELECT assert_ok(silent('200 seconds', 2, 2, 0) = 'horses_not_answering 2/2', 'a silent final is reported');
SELECT assert_ok(silent('200 seconds', 256, 216, 0, 'closed') = '', 'a closed round is history');
