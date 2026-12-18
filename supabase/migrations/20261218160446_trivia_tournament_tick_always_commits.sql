-- =============================================================================
-- trivia_tournament_tick_always_commits.sql
-- =============================================================================
-- TIER:        2 (two function bodies; no table DDL, no data change)
-- AUTHOR:      Claude (Trivia lane)
-- AFFECTS:     public.trivia_tournament_horse_plan_times_v1(uuid),
--              public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer)
-- IRREVERSIBLE: no (rollback at the end)
--
-- WHY (ledger 192): at the 8:00 PM CT Nightly on 2026-12-17 (tournament
--   6ea86e2a) the horses were registered and did not play: 216 of 256
--   first-round seats were no-shows and 126 later seats expired. Ledger 189
--   removed one unbudgeted loop, but the cost it multiplied is still there:
--   1. trivia_tournament_horse_plan_times_v1 (ledger 180) filters
--      trivia_tournament_horse_actions on session_id, which no index covers.
--      Every call read the whole table (185,000 rows, 24 to 31 ms, growing by
--      5,100 rows an event). The driver, question opening, answering and
--      resolution each call it, several times per horse answer, so a full
--      400-step tick needs far more than its 18 s statement_timeout.
--   2. A tick is one transaction budgeted in steps, not in time. A slow tick is
--      cancelled and everything it did is rolled back, so the next tick starts
--      from the same place and no horse ever plays.
--   3. One seat that raises undoes the prepare and drive work of every other
--      horse in that tick, on every tick.
--
-- HOW:
--   1. Plan times are reached through the seat's unique session_id and the
--      actions' primary key (matchup_id, seat_no, position). Same rows.
--   2. Preparing and driving horses stop 8 s into a tick and resolving stops at
--      12 s, so the tick commits what it did inside 18 s and the next one, 2 s
--      later, carries on. Planned answers are written at their planned instants
--      (ledger 180), so continuing later changes no result.
--   3. Each seat is prepared and driven in its own subtransaction; a seat that
--      raises is reported (first five per tick) and skipped.
-- =============================================================================
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_tournament_horse_plan_times_v1(uuid)'::regprocedure))
       IS DISTINCT FROM 'c7ab12ec985d59d425053d2402c27722' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_horse_plan_times_v1 changed since it was read';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer)'::regprocedure))
       IS DISTINCT FROM '53f797a630aaaae35cf59da149883ab6' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_scheduler_tick changed since it was read';
    END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.trivia_tournament_horse_plan_times_v1(p_session_id uuid)
RETURNS TABLE(question_position smallint, question_id uuid, planned_open timestamp with time zone, planned_answer timestamp with time zone)
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO ''
AS $function$
    -- Through the seat (unique session_id) to the actions' primary key: the
    -- actions table has no index on session_id and grows with every event.
    SELECT a.position, a.question_id,
           rd.opens_at + make_interval(secs => (sum(a.think_ms) OVER w + sum(a.response_ms) OVER w - a.response_ms) / 1000.0),
           rd.opens_at + make_interval(secs => (sum(a.think_ms) OVER w + sum(a.response_ms) OVER w) / 1000.0)
      FROM public.trivia_tournament_seats st
      JOIN public.trivia_tournament_horse_actions a
        ON a.matchup_id = st.matchup_id AND a.seat_no = st.seat_no AND a.session_id = st.session_id
      JOIN public.trivia_tournament_bracket_rounds rd
        ON rd.tournament_id = a.tournament_id AND rd.round_number = a.round_number
     WHERE st.session_id = p_session_id
    WINDOW w AS (PARTITION BY a.matchup_id, a.seat_no ORDER BY a.position)
$function$;
REVOKE ALL ON FUNCTION public.trivia_tournament_horse_plan_times_v1(uuid) FROM PUBLIC, anon, authenticated;

DO $mig$
DECLARE
    d text := pg_get_functiondef('public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer)'::regprocedure);
    n text;
BEGIN
    n := replace(d, E'    v_steps integer := 0;\n',
                    E'    v_steps integer := 0;\n    v_tick_began timestamptz := clock_timestamp();\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: declarations'; END IF;
    d := n;

    n := replace(d,
        E'                    PERFORM public.trivia_tournament_prepare_horse_seat(s.matchup_id, s.seat_no);\n',
        E'                    -- Time, not only steps: a tick must commit inside its 18 s limit (ledger 192).\n'
     || E'                    EXIT WHEN clock_timestamp() > v_tick_began + interval ''8 seconds'';\n'
     || E'                    BEGIN\n'
     || E'                        PERFORM public.trivia_tournament_prepare_horse_seat(s.matchup_id, s.seat_no);\n'
     || E'                    EXCEPTION WHEN OTHERS THEN\n'
     || E'                        IF jsonb_array_length(v_errors) < 5 THEN\n'
     || E'                            v_errors := v_errors || jsonb_build_object(''tournament_id'', t.id, ''step'', ''prepare_horse_seat'',\n'
     || E'                                ''matchup_id'', s.matchup_id, ''seat_no'', s.seat_no, ''error'', left(SQLERRM, 300));\n'
     || E'                        END IF;\n'
     || E'                    END;\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: prepare'; END IF;
    d := n;

    n := replace(d,
        E'                    EXIT WHEN v_steps >= p_max_steps;\n'
     || E'                    v_steps := v_steps + public.trivia_tournament_drive_horse_seat(s.matchup_id, s.seat_no, 25);\n',
        E'                    EXIT WHEN v_steps >= p_max_steps\n'
     || E'                           OR clock_timestamp() > v_tick_began + interval ''8 seconds'';\n'
     || E'                    BEGIN\n'
     || E'                        v_steps := v_steps + public.trivia_tournament_drive_horse_seat(s.matchup_id, s.seat_no, 25);\n'
     || E'                    EXCEPTION WHEN OTHERS THEN\n'
     || E'                        IF jsonb_array_length(v_errors) < 5 THEN\n'
     || E'                            v_errors := v_errors || jsonb_build_object(''tournament_id'', t.id, ''step'', ''drive_horse_seat'',\n'
     || E'                                ''matchup_id'', s.matchup_id, ''seat_no'', s.seat_no, ''error'', left(SQLERRM, 300));\n'
     || E'                        END IF;\n'
     || E'                    END;\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: drive'; END IF;
    d := n;

    n := replace(d,
        E'                    IF public.trivia_tournament_resolve_matchup(m.id, p_fencing_token) THEN\n',
        E'                    EXIT WHEN clock_timestamp() > v_tick_began + interval ''12 seconds'';\n'
     || E'                    IF public.trivia_tournament_resolve_matchup(m.id, p_fencing_token) THEN\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: resolve'; END IF;
    EXECUTE n;
END
$mig$;

DO $post$
DECLARE d text := pg_get_functiondef('public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer)'::regprocedure);
BEGIN
    IF (length(d) - length(replace(d, 'v_tick_began + interval', ''))) / length('v_tick_began + interval') <> 3
       OR position('statement_timeout' IN d) = 0 THEN
        RAISE EXCEPTION 'post-check failed: the tick is not time-bounded';
    END IF;
    IF md5(d) IS DISTINCT FROM '0672441b8513acbbbd8fe34ff073910d'
       OR md5(pg_get_functiondef('public.trivia_tournament_horse_plan_times_v1(uuid)'::regprocedure))
          IS DISTINCT FROM '687a0fd123ad13daad65008c3d362faf' THEN
        RAISE EXCEPTION 'post-check failed: the installed bodies are not the rehearsed ones';
    END IF;
    IF has_function_privilege('anon', 'public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.trivia_tournament_horse_plan_times_v1(uuid)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-check failed: a client role can execute an engine function';
    END IF;
END
$post$;
COMMIT;

-- ROLLBACK: reinstall trivia_tournament_horse_plan_times_v1 from
-- 20261217230747 and trivia_tournament_scheduler_tick from 20261208044000 plus
-- `SET statement_timeout = '18s'` (20261216164200) as a new migration.
