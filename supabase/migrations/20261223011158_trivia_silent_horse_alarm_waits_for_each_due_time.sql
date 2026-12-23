-- =============================================================================
-- 20261223011158_trivia_silent_horse_alarm_waits_for_each_due_time.sql
-- =============================================================================
-- TIER:        2 (one function body; no table DDL, no data change)
-- AUTHOR:      Claude (Production Alerts, PRIMARY)
-- AFFECTS:     public.trivia_tournament_health_v1()
-- IRREVERSIBLE: no (rollback at the end)
--
-- WHY: 20261219002112 reports horses_not_answering when a horse seat has no
--   first answer 150 seconds into a round. The next day 20261219153544 spread
--   the horses over the round: the scheduler writes a seat's answers when that
--   seat's own time comes, 12 to 204 seconds in. Health was not told, so every
--   event since has been reported unhealthy for horses that were not due yet.
--   Read from production on 2026-12-23: 23 alarms in 7 events, 3,564 horse
--   seats, none of which ended without answers. In all 23 the silent seats are
--   the seats whose time had not come; the latest write was 1.4 s after it.
--
-- WHAT: a seat with an open session counts as silent only once its own time,
--   read from the function the scheduler uses, is 30 seconds past. A seat that
--   never opened its session still counts from 150 seconds, as before, and so
--   do the 5% and more-than-one limits. A field that stops answering is still
--   reported at 150 seconds, because more than half of it is due by then.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_tournament_health_v1()'::regprocedure))
       IS DISTINCT FROM '42244cc64ea2c9dcf33f33991ec4bb09' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_health_v1 changed since it was read';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_tournament_horse_due_offset_sec(uuid,integer,smallint,double precision)'::regprocedure))
       IS DISTINCT FROM '50577fe43d8445c8853e5473f012599a' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_horse_due_offset_sec changed since it was read';
    END IF;
END
$pre$;

DO $mig$
DECLARE
    d text := pg_get_functiondef('public.trivia_tournament_health_v1()'::regprocedure);
    anchor text := 's.session_opened_at IS NULL OR NOT EXISTS (';
BEGIN
    IF (length(d) - length(replace(d, anchor, ''))) / length(anchor) <> 1 THEN
        RAISE EXCEPTION 'the silent-seat condition was not found exactly once';
    END IF;
    EXECUTE replace(d, anchor,
        E's.session_opened_at IS NULL OR (\n'
     || E'                               -- A horse answers at its own time, not when the round opens.\n'
     || E'                               v_now > r.opens_at + make_interval(secs => 30 + public.trivia_tournament_horse_due_offset_sec(\n'
     || E'                                   s.matchup_id, s.round_number, s.seat_no,\n'
     || E'                                   EXTRACT(epoch FROM (r.deadline_at - r.opens_at))::double precision)))\n'
     || E'                               AND NOT EXISTS (');
END
$mig$;

DO $post$
DECLARE
    d text := pg_get_functiondef('public.trivia_tournament_health_v1()'::regprocedure);
BEGIN
    IF position('trivia_tournament_horse_due_offset_sec' IN d) = 0 THEN
        RAISE EXCEPTION 'post-check failed: health does not read each horse''s own time';
    END IF;
    IF jsonb_typeof(public.trivia_tournament_health_v1() -> 'alerts') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'post-check failed: health did not answer';
    END IF;
END
$post$;
COMMIT;

-- ROLLBACK (as a new migration): replace the inserted condition with the
-- original 's.session_opened_at IS NULL OR NOT EXISTS (' in the same way.
