-- Trivia tournaments: a horse answers on its committed plan (ledger 180, 2026-12-17).
--
-- Why it broke: trivia_tournament_drive_horse_seat chained each horse action
-- from the worker's own clock (previous answered_at + think + response) and
-- passed that clock to the shared grading path. Every minute the worker ran
-- late pushed the rest of the seat later: over 14 days horses answered a median
-- 29.8 s (max 111 s) after the instant their plan fixed, so answers the plan
-- made inside the shot clock were judged late or wrong and tiebreak times were
-- inflated. And when no worker reached a seat before the round deadline,
-- resolve_matchup expired the seat with its planned answers unwritten.
--
-- Fix: the plan's instants are derived once (trivia_tournament_horse_plan_times_v1:
-- round start + every think time to here + every response time before it), the
-- driver writes each action at its planned instant, a horse tournament seat is
-- judged at that instant in opening and answering, and resolve drives every
-- horse seat to its plan before it closes anything. A person's seat is untouched
-- (the late human answer is still refused). Horses keep the same timers as a
-- human: the plan's own think and response times, no faster.
--
-- Proof: scripts/trivia/pvp-runback-replica/tournament.sql on PostgreSQL
-- (passes with this migration, fails without). Rehearsed on production in a
-- rolled-back transaction: 510 seats, every recorded answer at or after its
-- planned instant, every planned instant inside its deadline.

DO $pre$
DECLARE v record;
BEGIN
    FOR v IN SELECT * FROM (VALUES
        ('public.trivia_tournament_drive_horse_seat(uuid, smallint, integer)', 'bd53f5cbc619a1e4073e525c262d2a3a'),
        ('public.trivia_session_open_question_v3(uuid, uuid, integer)', 'a9559c1b0826da44a70a78c198356486'),
        ('public.trivia_session_answer_base_v3(uuid, uuid, uuid, integer, uuid)', '68b7546d6fa94b2cc3117e8eaba6d47d'),
        ('public.trivia_tournament_resolve_matchup(uuid, bigint)', '3318493dd6cf09daa8d21654a2a1e5bf')) AS x(sig, want)
    LOOP
        IF md5(pg_get_functiondef(v.sig::regprocedure)) IS DISTINCT FROM v.want THEN
            RAISE EXCEPTION 'pre-flight failed: % definition changed since this migration was written', v.sig;
        END IF;
    END LOOP;
    -- The driver is replaced whole, so its installed body is also pinned on its own.
    IF md5(pg_get_functiondef('public.trivia_tournament_drive_horse_seat(uuid, smallint, integer)'::regprocedure))
       IS DISTINCT FROM 'bd53f5cbc619a1e4073e525c262d2a3a' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_drive_horse_seat is not the installed body this replaces';
    END IF;
    IF to_regprocedure('public.trivia_tournament_horse_plan_times_v1(uuid)') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_horse_plan_times_v1 already exists';
    END IF;
END
$pre$;

-- New: the instant a horse's plan opens and answers each question. The plan
-- is fixed when the seat is dealt: open = round start + every think time up to
-- this question + every response time before it; answer = open + response.
CREATE FUNCTION public.trivia_tournament_horse_plan_times_v1(p_session_id uuid)
 RETURNS TABLE(question_position smallint, question_id uuid, planned_open timestamptz, planned_answer timestamptz)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT a.position, a.question_id,
           rd.opens_at + make_interval(secs => (sum(a.think_ms) OVER w + sum(a.response_ms) OVER w - a.response_ms) / 1000.0),
           rd.opens_at + make_interval(secs => (sum(a.think_ms) OVER w + sum(a.response_ms) OVER w) / 1000.0)
      FROM public.trivia_tournament_horse_actions a
      JOIN public.trivia_tournament_bracket_rounds rd
        ON rd.tournament_id = a.tournament_id AND rd.round_number = a.round_number
     WHERE a.session_id = p_session_id
    WINDOW w AS (PARTITION BY a.matchup_id, a.seat_no ORDER BY a.position)
$function$;
REVOKE ALL ON FUNCTION public.trivia_tournament_horse_plan_times_v1(uuid) FROM PUBLIC, anon, authenticated;

-- The driver writes each planned action as of its planned instant, never the
-- moment the worker arrives, and keeps writing past the round deadline any
-- action that was planned inside it.
CREATE OR REPLACE FUNCTION public.trivia_tournament_drive_horse_seat(p_matchup_id uuid, p_seat_no smallint, p_max_steps integer)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    s public.trivia_tournament_seats%ROWTYPE;
    rd public.trivia_tournament_bracket_rounds%ROWTYPE;
    a public.trivia_tournament_horse_actions%ROWTYPE;
    t record;
    v_now timestamptz;
    v_res jsonb;
    v_display integer;
    v_steps integer := 0;
BEGIN
    PERFORM 1 FROM public.trivia_tournament_matchups WHERE id = p_matchup_id FOR UPDATE SKIP LOCKED;
    IF NOT FOUND THEN
        RETURN 0;
    END IF;
    SELECT * INTO s FROM public.trivia_tournament_seats
     WHERE matchup_id = p_matchup_id AND seat_no = p_seat_no FOR UPDATE;
    IF NOT FOUND OR s.participant_kind <> 'horse' OR s.status <> 'playing' THEN
        RETURN 0;
    END IF;
    SELECT * INTO rd FROM public.trivia_tournament_bracket_rounds
     WHERE tournament_id = s.tournament_id AND round_number = s.round_number;
    LOOP
        EXIT WHEN v_steps >= p_max_steps;
        v_now := public.trivia_tournament_clock();
        SELECT * INTO a FROM public.trivia_tournament_horse_actions
         WHERE matchup_id = p_matchup_id AND seat_no = p_seat_no AND outcome IS NULL
         ORDER BY position LIMIT 1;
        EXIT WHEN NOT FOUND;
        SELECT * INTO t FROM public.trivia_tournament_horse_plan_times_v1(a.session_id) p
         WHERE p.question_position = a.position;
        EXIT WHEN t.planned_open IS NULL OR t.planned_open >= rd.deadline_at;
        IF a.opened_at IS NULL THEN
            EXIT WHEN v_now < t.planned_open;
            v_res := public.trivia_session_open_question_v3(a.session_id, a.horse_id, a.position);
            IF COALESCE((v_res->>'success')::boolean, false) IS NOT TRUE THEN
                UPDATE public.trivia_tournament_horse_actions SET outcome = 'closed'
                 WHERE matchup_id = p_matchup_id AND seat_no = p_seat_no AND outcome IS NULL;
                EXIT;
            END IF;
            UPDATE public.trivia_tournament_horse_actions SET opened_at = t.planned_open
             WHERE matchup_id = p_matchup_id AND seat_no = p_seat_no AND position = a.position;
            v_steps := v_steps + 1;
        END IF;
        EXIT WHEN v_now < t.planned_answer;
        SELECT (p.ord - 1)::integer INTO v_display
          FROM public.trivia_sessions ss,
               jsonb_array_elements_text(ss.permutations -> a.question_id::text) WITH ORDINALITY AS p(v, ord)
         WHERE ss.id = a.session_id AND p.v::integer = a.chosen_original_index;
        v_res := public.trivia_session_answer_v3(a.session_id, a.horse_id, a.question_id, COALESCE(v_display, -1),
            extensions.uuid_generate_v5(p_matchup_id, 'horse-answer:' || p_seat_no::text || ':' || a.position::text));
        UPDATE public.trivia_tournament_horse_actions
           SET answered_at = t.planned_answer,
               outcome = CASE WHEN COALESCE((v_res->>'recorded')::boolean, false) THEN 'recorded'
                              WHEN v_res->>'error' = 'answer_late' THEN 'late' ELSE 'closed' END
         WHERE matchup_id = p_matchup_id AND seat_no = p_seat_no AND position = a.position;
        v_steps := v_steps + 1;
    END LOOP;
    IF NOT EXISTS (SELECT 1 FROM public.trivia_tournament_horse_actions
                    WHERE matchup_id = p_matchup_id AND seat_no = p_seat_no AND outcome IS NULL) THEN
        v_res := public.trivia_session_submit_v3(s.session_id, s.participant_id,
            extensions.uuid_generate_v5(p_matchup_id, 'horse-submit:' || p_seat_no::text));
        PERFORM public.trivia_tournament_seat_sync(p_matchup_id, p_seat_no);
    END IF;
    RETURN v_steps;
END;
$function$;

DO $mig$
DECLARE d text; n text;
BEGIN
    -- Opening: a horse tournament seat opens a question at its planned instant.
    d := pg_get_functiondef('public.trivia_session_open_question_v3(uuid, uuid, integer)'::regprocedure);
    n := replace(d, E'    IF v_now > s.expires_at THEN RETURN jsonb_build_object(''success'', false, ''error'', ''session_expired''); END IF;\n',
        E'    -- A horse tournament seat opens each question at the instant its committed\n'
        || E'    -- plan fixed, never when the worker arrives (ledger 180).\n'
        || E'    IF s.actor_type = ''horse'' AND s.mode = ''tournaments'' THEN\n'
        || E'        v_now := least(v_now, coalesce((SELECT t.planned_open FROM public.trivia_tournament_horse_plan_times_v1(p_session_id) t\n'
        || E'                                         WHERE t.question_position = p_position), v_now));\n'
        || E'    END IF;\n'
        || E'    IF v_now > s.expires_at THEN RETURN jsonb_build_object(''success'', false, ''error'', ''session_expired''); END IF;\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: open question'; END IF;
    EXECUTE n;

    -- Answering: a horse tournament seat answers at its planned instant.
    d := pg_get_functiondef('public.trivia_session_answer_base_v3(uuid, uuid, uuid, integer, uuid)'::regprocedure);
    n := replace(d, E'    IF v_now > s.expires_at THEN RETURN jsonb_build_object(''success'', false, ''error'', ''session_expired''); END IF;\n',
        E'    -- The same for a horse tournament seat: its answer is the one its plan gave\n'
        || E'    -- at the planned instant, judged against the shot clock from then (ledger 180).\n'
        || E'    IF s.actor_type = ''horse'' AND s.mode = ''tournaments'' THEN\n'
        || E'        v_now := least(v_now, coalesce((SELECT t.planned_answer FROM public.trivia_tournament_horse_plan_times_v1(s.id) t\n'
        || E'                                         WHERE t.question_id = p_question_id), v_now));\n'
        || E'    END IF;\n'
        || E'    IF v_now > s.expires_at THEN RETURN jsonb_build_object(''success'', false, ''error'', ''session_expired''); END IF;\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: answer'; END IF;
    EXECUTE n;

    -- Resolution: drive every horse seat to its planned point before any seat is
    -- closed, so a missed worker minute never discards a committed answer.
    d := pg_get_functiondef('public.trivia_tournament_resolve_matchup(uuid, bigint)'::regprocedure);
    n := replace(d, E'    v_after_deadline := v_now >= rd.deadline_at;\n',
        E'    v_after_deadline := v_now >= rd.deadline_at;\n'
        || E'    -- Every committed horse answer is written as of its planned instant before\n'
        || E'    -- a seat is closed, however late this call arrives (ledger 180).\n'
        || E'    FOR x IN SELECT * FROM public.trivia_tournament_seats\n'
        || E'              WHERE matchup_id = p_matchup_id AND participant_kind = ''horse'' AND status = ''playing''\n'
        || E'              ORDER BY seat_no LOOP\n'
        || E'        PERFORM public.trivia_tournament_drive_horse_seat(p_matchup_id, x.seat_no, 40);\n'
        || E'    END LOOP;\n');
    IF n = d THEN RAISE EXCEPTION 'anchor missing: resolve'; END IF;
    EXECUTE n;
END
$mig$;

-- Post-check: the installed bodies are exactly the rehearsed ones.
DO $post$
DECLARE v record;
BEGIN
    FOR v IN SELECT * FROM (VALUES
        ('public.trivia_tournament_horse_plan_times_v1(uuid)', 'c7ab12ec985d59d425053d2402c27722'),
        ('public.trivia_tournament_drive_horse_seat(uuid, smallint, integer)', '4a7a938e0a1e22c462667928f5afbfef'),
        ('public.trivia_session_open_question_v3(uuid, uuid, integer)', 'dd6abd9f479927b819d089ec9c90f981'),
        ('public.trivia_session_answer_base_v3(uuid, uuid, uuid, integer, uuid)', '367ed7ce25c661b88f22a3b6b7cc2e92'),
        ('public.trivia_tournament_resolve_matchup(uuid, bigint)', '3298ffb6ae45cc21bf476904847ad300')) AS x(sig, want)
    LOOP
        IF md5(pg_get_functiondef(v.sig::regprocedure)) IS DISTINCT FROM v.want THEN
            RAISE EXCEPTION 'post-check failed: % is not the rehearsed body', v.sig;
        END IF;
    END LOOP;
END
$post$;
