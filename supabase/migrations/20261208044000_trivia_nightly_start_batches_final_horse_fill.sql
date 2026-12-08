-- ============================================================================
-- 20261208044000_trivia_nightly_start_batches_final_horse_fill.sql
-- ============================================================================
-- TIER:        3
-- AUTHOR:      Antigravity (incident a2a0351b-4165-43c1-957e-5b95a7f790a8,
--              OpenClawOperationalAlert /api/cron/trivia-nightly-tournament)
-- AFFECTS:     public.trivia_tournament_population_finalize(uuid, bigint),
--              public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer)
-- IRREVERSIBLE: no (replaceable PL/pgSQL functions; zero table DDL or data mutation)
--
-- WHY (read from production trivia_tournament_scheduler_runs 2026-12-01..2026-12-08):
--   1. Migration 20261127230000 changed trivia_tournament_population_finalize
--      to fill EVERY remaining bracket seat (up to bracket_capacity = 256)
--      with Smarter Horses once registration closes at start_time, while
--      keeping open human seats (~116..186) unpopulated before start_time.
--   2. In trivia_tournament_scheduler_tick, once v_now >= t.start_time, the
--      tick skipped the pre-start population block and jumped directly into
--      trivia_tournament_start(t.id, ...), which synchronously called
--      trivia_tournament_population_finalize(t.id, ...) in the SAME single
--      transaction as trivia_preflight_tournament_v1, trivia_settlement_lock,
--      256-entrant HMAC seeding, and 255-matchup bracket creation.
--   3. Admitting ~137 remaining horses one-by-one (~55-65 ms each) plus the
--      256-entrant bracket build took 8.4-9.5 seconds, exceeding PostgREST's
--      8-second service_role statement_timeout and rolling back the entire
--      tick EVERY night at 02:00:02Z (8 PM CT) and at 19:00:02Z (1 PM CT)
--      since Dec 1 (runs 30a9c39e, f33f1703, e0e0ba33, 35c8b212, 5761aad0,
--      a2267d9e, 57be73cc, 50b955e7). On 2026-12-08 it timed out TWICE in a
--      row (02:00:03Z at 8.895s and 02:01:00Z at 8.395s), tripping OpenClaw's
--      2-failure CRITICAL alert (incident a2a0351b, inbox event 454886).
--   4. In addition, trivia_tournament_population_finalize called
--      trivia_tournament_population_join_due(..., 1000, true) unbounded even
--      during pre-start finalization, creating the same timeout hazard if
--      more than ~40 planned horses remained due at T-2m.
--
-- WHAT CHANGES:
--   1. trivia_tournament_population_finalize honors an optional transaction-
--      local batch cap via pg_catalog.current_setting(
--      'app.trivia_tournament_finalize_batch_limit', true) (1..1000; NULL =
--      unlimited for direct callers/tests, preserving its 2-arg signature and
--      trivia_tournament_owned_functions() contract). It bounds BOTH
--      trivia_tournament_population_join_due and the replacement loop to that
--      cap, returning outcome = 'running' (already allowed by
--      trivia_tournament_population_runs_outcome_check) when the cap is hit
--      with seats still to fill, without falsely marking the tournament
--      'short' or 'held' and without spamming premature population_final events.
--   2. trivia_tournament_scheduler_tick sets the per-tick batch limit to 35
--      in BOTH the pre-start finalize branch AND a new pre-start final-fill
--      phase at v_now >= t.start_time BEFORE calling trivia_tournament_start.
--      When a batch admits horses or returns outcome = 'running', the tick
--      commits cleanly (~1.5-2s), sets v_started := true (2s next_poll_ms),
--      and yields to the next tick inside the same 45-second worker window.
--      Once the bracket is filled (inserted = 0, outcome <> 'running'), the
--      next tick runs trivia_tournament_start alone (~1.5s), starting the
--      256-player bracket ~8s after 8:00 PM / 1:00 PM CT with zero timeouts.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';

DO $preflight$
DECLARE
    v_finalize_md5 text;
    v_tick_md5 text;
BEGIN
    IF to_regprocedure('public.trivia_tournament_population_finalize(uuid,bigint)') IS NULL
       OR to_regprocedure('public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)') IS NULL
       OR to_regprocedure('public.trivia_tournament_population_join_due(uuid,bigint,integer,boolean)') IS NULL
       OR to_regprocedure('public.trivia_tournament_start(uuid,bigint,boolean)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: required trivia tournament functions are missing';
    END IF;
    v_finalize_md5 := md5(pg_get_functiondef('public.trivia_tournament_population_finalize(uuid,bigint)'::regprocedure));
    v_tick_md5 := md5(pg_get_functiondef('public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)'::regprocedure));
    IF v_finalize_md5 IS DISTINCT FROM '63dc6026c37855324f5c140268ed0783' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_population_finalize installed body drifted (got %)', v_finalize_md5;
    END IF;
    IF v_tick_md5 IS DISTINCT FROM 'dba06d23f71386b7c1adcc5d49271cb5' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_scheduler_tick installed body drifted (got %)', v_tick_md5;
    END IF;
END
$preflight$;

CREATE OR REPLACE FUNCTION public.trivia_tournament_population_finalize(
    p_tournament_id uuid,
    p_fencing_token bigint
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    t public.trivia_tournaments%ROWTYPE;
    v_now timestamptz;
    v_key bytea;
    v_join jsonb;
    v_join_inserted integer := 0;
    v_entered integer;
    v_humans integer;
    v_fill_target integer;
    v_is_final_lock boolean;
    v_batch_limit integer;
    v_replace_limit integer;
    v_hit_batch_cap boolean := false;
    v_rank integer;
    v_res jsonb;
    v_row uuid;
    v_pop_run uuid;
    c record;
    v_inserted integer := 0;
    v_failed integer := 0;
    v_consecutive integer := 0;
    v_funding bigint := 0;
    v_outcome text;
BEGIN
    PERFORM public.trivia_tournament_assert_fence(p_fencing_token);
    SELECT * INTO t FROM public.trivia_tournaments
     WHERE id = p_tournament_id AND engine_version IS NOT NULL FOR UPDATE;
    IF NOT FOUND OR t.horse_population_mode <> 'enabled'
       OR t.lifecycle_state NOT IN ('scheduled', 'registration', 'held') THEN
        RETURN jsonb_build_object('finalized', false);
    END IF;
    v_now := public.trivia_tournament_clock();

    -- Optional per-tick batch cap set by trivia_tournament_scheduler_tick so
    -- full-bracket horse fill commits in bounded chunks well under the 8s
    -- PostgREST statement_timeout (incident a2a0351b, 2026-12-08).
    v_batch_limit := NULLIF(pg_catalog.current_setting('app.trivia_tournament_finalize_batch_limit', true), '')::integer;
    IF v_batch_limit IS NOT NULL THEN
        v_batch_limit := GREATEST(1, LEAST(v_batch_limit, 1000));
    END IF;

    v_join := public.trivia_tournament_population_join_due(
        t.id,
        p_fencing_token,
        COALESCE(v_batch_limit, 1000),
        true
    );
    v_join_inserted := COALESCE((v_join->>'inserted')::integer, 0);

    SELECT count(*) FILTER (WHERE participant_kind = 'horse'),
           count(*) FILTER (WHERE participant_kind = 'human')
      INTO v_entered, v_humans
      FROM public.trivia_tournament_entrants
     WHERE tournament_id = t.id AND entry_state = 'entered';
    SELECT run_id INTO v_pop_run FROM public.trivia_tournament_population_runs
     WHERE tournament_id = t.id AND run_kind = 'population';

    -- While registration is still open (before start_time / registration_closes_at),
    -- only top up to t.horse_target so human seats stay open until lock.
    -- Once registration closes at start time, fill EVERY remaining seat up to
    -- t.bracket_capacity with Smarter Horses so no seat is left empty.
    v_is_final_lock := (v_now >= t.registration_closes_at OR v_now >= t.start_time);
    v_fill_target := CASE
        WHEN v_is_final_lock THEN GREATEST(t.horse_target, GREATEST(0, t.bracket_capacity - v_humans))
        ELSE t.horse_target
    END;

    v_replace_limit := CASE
        WHEN v_batch_limit IS NULL THEN NULL
        ELSE GREATEST(0, v_batch_limit - v_join_inserted)
    END;

    IF v_entered < v_fill_target AND (v_replace_limit IS NULL OR v_replace_limit > 0) THEN
        SELECT s.horse_plan_key INTO v_key FROM public.trivia_tournament_secrets s WHERE s.tournament_id = t.id;
        SELECT COALESCE(max(selection_rank), 0) INTO v_rank
          FROM public.trivia_tournament_horse_schedule WHERE tournament_id = t.id;
        IF v_is_final_lock THEN
            PERFORM pg_catalog.set_config('app.trivia_tournament_final_fill', 'on', true);
        END IF;
        FOR c IN
            SELECT p.id AS horse_id, hp.skill_band
              FROM public.profiles AS p
              JOIN public.trivia_tournament_horse_personas AS hp ON hp.horse_id = p.id
             WHERE p.is_horse IS TRUE AND p.horse_status = 'available'
               AND NOT EXISTS (SELECT 1 FROM public.trivia_tournament_horse_schedule hs
                                WHERE hs.tournament_id = t.id AND hs.horse_id = p.id)
               AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_active_seats s WHERE s.user_id = p.id)
               AND NOT EXISTS (SELECT 1 FROM public.trivia_tournament_entrants oe
                                 JOIN public.trivia_tournaments ot ON ot.id = oe.tournament_id
                                WHERE oe.participant_id = p.id AND oe.entry_state = 'entered' AND ot.id <> t.id
                                  AND ot.lifecycle_state IN ('scheduled', 'registration', 'held', 'live', 'settling')
                                  AND ot.start_time BETWEEN t.start_time - interval '3 hours' AND t.start_time + interval '3 hours')
             ORDER BY (SELECT max(hs.planned_at) FROM public.trivia_tournament_horse_schedule hs
                        WHERE hs.horse_id = p.id) NULLS FIRST,
                      public.trivia_tournament_keyed_unit(v_key, 'rot:' || p.id::text)
             LIMIT CASE
                       WHEN v_replace_limit IS NULL THEN (v_fill_target - v_entered) * 2 + 10
                       ELSE LEAST(v_fill_target - v_entered, v_replace_limit) * 2 + 10
                   END
        LOOP
            EXIT WHEN v_entered >= v_fill_target
                   OR v_consecutive >= 5
                   OR (v_replace_limit IS NOT NULL AND v_inserted >= v_replace_limit);
            v_rank := v_rank + 1;
            INSERT INTO public.trivia_tournament_horse_schedule
                (tournament_id, horse_id, skill_band, selection_rank, planned_join_at, is_replacement,
                 population_run_id, planned_at)
            VALUES (t.id, c.horse_id, c.skill_band, v_rank, v_now, true, v_pop_run, v_now)
            RETURNING id INTO v_row;
            BEGIN
                v_res := public.trivia_tournament_admit(t.id, c.horse_id, 'horse', NULL, p_fencing_token);
            EXCEPTION WHEN OTHERS THEN
                v_res := jsonb_build_object('success', false, 'error', left(SQLERRM, 160));
            END;
            IF COALESCE((v_res->>'success')::boolean, false) THEN
                UPDATE public.trivia_tournament_horse_schedule
                   SET status = 'entered', entrant_id = (v_res->>'entrant_id')::uuid, entered_at = v_now, attempts = 1
                 WHERE id = v_row;
                v_entered := v_entered + 1;
                v_inserted := v_inserted + 1;
                v_consecutive := 0;
                v_funding := v_funding + COALESCE((v_res->>'entry_fee')::bigint, 0);
            ELSE
                UPDATE public.trivia_tournament_horse_schedule
                   SET status = 'failed', attempts = 1, last_error = v_res->>'error' WHERE id = v_row;
                v_failed := v_failed + 1;
                v_consecutive := v_consecutive + 1;
            END IF;
        END LOOP;
        IF v_is_final_lock THEN
            PERFORM pg_catalog.set_config('app.trivia_tournament_final_fill', '', true);
        END IF;
    END IF;

    v_hit_batch_cap := (
        v_batch_limit IS NOT NULL
        AND v_entered < v_fill_target
        AND v_consecutive < 5
        AND (v_join_inserted + v_inserted) >= v_batch_limit
    );

    v_outcome := CASE
        WHEN v_entered >= v_fill_target THEN 'complete'
        WHEN v_hit_batch_cap THEN 'running'
        WHEN v_entered >= (t.format_snapshot->>'min_horses_to_start')::integer THEN 'short'
        ELSE 'held'
    END;

    INSERT INTO public.trivia_tournament_population_runs
        (tournament_id, run_kind, idempotency_key, fencing_token, horse_target, selected, inserted,
         failed, funding_total, entered_after, outcome, started_at, finished_at, detail)
    VALUES (t.id, 'final_reconcile', 'trivia_tourn_population_final_' || t.id::text, p_fencing_token,
            t.horse_target, v_join_inserted + v_inserted + v_failed,
            v_join_inserted + v_inserted,
            COALESCE((v_join->>'failed')::integer, 0) + v_failed,
            COALESCE((v_join->>'funding')::bigint, 0) + v_funding, v_entered, v_outcome, v_now, v_now,
            jsonb_build_object(
                'replacements', v_inserted,
                'replacement_failures', v_failed,
                'fill_target', v_fill_target,
                'full_bracket_fill', v_is_final_lock,
                'batch_limit', v_batch_limit
            ))
    ON CONFLICT (tournament_id, run_kind) DO UPDATE
       SET selected = public.trivia_tournament_population_runs.selected + EXCLUDED.selected,
           inserted = public.trivia_tournament_population_runs.inserted + EXCLUDED.inserted,
           failed = public.trivia_tournament_population_runs.failed + EXCLUDED.failed,
           funding_total = public.trivia_tournament_population_runs.funding_total + EXCLUDED.funding_total,
           entered_after = EXCLUDED.entered_after, outcome = EXCLUDED.outcome,
           finished_at = EXCLUDED.finished_at, fencing_token = EXCLUDED.fencing_token,
           detail = public.trivia_tournament_population_runs.detail || EXCLUDED.detail;
    UPDATE public.trivia_tournament_population_runs
       SET outcome = v_outcome, entered_after = v_entered, finished_at = v_now
     WHERE run_id = v_pop_run;

    IF NOT v_hit_batch_cap THEN
        PERFORM public.trivia_tournament_event(t.id, 'population_final',
            jsonb_build_object(
                'horse_target', t.horse_target,
                'fill_target', v_fill_target,
                'full_bracket_fill', v_is_final_lock,
                'entered', v_entered,
                'outcome', v_outcome
            ),
            NULL, NULL, NULL, p_fencing_token);
    END IF;

    RETURN jsonb_build_object(
        'finalized', NOT v_hit_batch_cap,
        'entered', v_entered,
        'fill_target', v_fill_target,
        'full_bracket_fill', v_is_final_lock,
        'inserted', v_join_inserted + v_inserted,
        'outcome', v_outcome
    );
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_tournament_population_finalize(uuid, bigint) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trivia_tournament_scheduler_tick(
    p_run_id uuid,
    p_fencing_token bigint,
    p_horses_enabled boolean DEFAULT false,
    p_max_steps integer DEFAULT 400
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_now timestamptz;
    t record;
    f jsonb;
    v_actions jsonb := '{}'::jsonb;
    v_errors jsonb := '[]'::jsonb;
    v_res jsonb;
    v_health jsonb;
    v_steps integer := 0;
    v_live boolean := false;
    v_window boolean := false;
    v_started boolean := false;
    s record;
    m record;
BEGIN
    PERFORM public.trivia_tournament_scheduler_renew(p_fencing_token, 60);
    PERFORM public.trivia_tournament_assert_fence(p_fencing_token);
    IF p_max_steps IS NULL OR p_max_steps NOT BETWEEN 1 AND 2000 THEN
        RAISE EXCEPTION 'max steps must be 1..2000' USING ERRCODE = '22023';
    END IF;

    BEGIN
        v_res := public.trivia_tournament_reconcile_schedule(p_fencing_token, p_run_id, 8);
        v_actions := v_actions || jsonb_build_object('schedule', v_res);
    EXCEPTION WHEN OTHERS THEN
        v_errors := v_errors || jsonb_build_object('step', 'reconcile_schedule', 'error', left(SQLERRM, 300));
    END;

    FOR t IN
        SELECT id, lifecycle_state, start_time, registration_opens_at, horse_population_mode, format_snapshot
          FROM public.trivia_tournaments
         WHERE engine_version IS NOT NULL
           AND lifecycle_state IN ('scheduled', 'registration', 'held', 'live', 'settling')
           AND start_time <= public.trivia_tournament_clock() + interval '6 hours'
         ORDER BY start_time
    LOOP
        v_now := public.trivia_tournament_clock();
        f := t.format_snapshot;
        IF t.lifecycle_state IN ('scheduled', 'registration', 'held') THEN
            BEGIN
                IF t.lifecycle_state = 'scheduled' AND v_now >= t.registration_opens_at THEN
                    UPDATE public.trivia_tournaments SET lifecycle_state = 'registration' WHERE id = t.id;
                END IF;
                IF t.horse_population_mode = 'pending'
                   AND v_now >= t.start_time - make_interval(secs => (f->>'population_plan_before_seconds')::integer) THEN
                    v_res := public.trivia_tournament_population_plan(t.id, p_fencing_token, p_horses_enabled);
                    v_actions := v_actions || jsonb_build_object('plan:' || t.id::text, v_res);
                    SELECT horse_population_mode INTO t.horse_population_mode FROM public.trivia_tournaments WHERE id = t.id;
                END IF;
                IF t.horse_population_mode = 'enabled' AND v_now < t.start_time THEN
                    v_window := true;
                    IF v_now < t.start_time - make_interval(secs => (f->>'population_final_before_seconds')::integer) THEN
                        v_res := public.trivia_tournament_population_join_due(t.id, p_fencing_token, 40, false);
                    ELSE
                        PERFORM pg_catalog.set_config('app.trivia_tournament_finalize_batch_limit', '35', true);
                        v_res := public.trivia_tournament_population_finalize(t.id, p_fencing_token);
                        PERFORM pg_catalog.set_config('app.trivia_tournament_finalize_batch_limit', '', true);
                        IF v_res->>'outcome' = 'held' THEN
                            UPDATE public.trivia_tournaments SET lifecycle_state = 'held'
                             WHERE id = t.id AND lifecycle_state IN ('scheduled', 'registration');
                        ELSIF v_res->>'outcome' = 'running' THEN
                            v_started := true;
                        END IF;
                    END IF;
                    IF COALESCE((v_res->>'inserted')::integer, 0) > 0 OR v_res ? 'outcome' THEN
                        v_actions := v_actions || jsonb_build_object('population:' || t.id::text, v_res);
                    END IF;
                END IF;
            EXCEPTION WHEN OTHERS THEN
                PERFORM pg_catalog.set_config('app.trivia_tournament_finalize_batch_limit', '', true);
                v_errors := v_errors || jsonb_build_object('tournament_id', t.id, 'step', 'pre_start',
                                                           'error', left(SQLERRM, 300));
            END;
            IF v_now >= t.start_time THEN
                -- BOUNDED FINAL-LOCK FILL BEFORE START (incident a2a0351b, 2026-12-08):
                -- At start_time, full-bracket fill admits ~116..186 remaining horses up
                -- to bracket_capacity (256). Running all of them plus preflight/bracket
                -- build in one transaction exceeded PostgREST's 8s statement_timeout.
                -- Commit bounded batches of 35 horses per 2s tick, then run
                -- trivia_tournament_start alone once the field is seated.
                IF t.horse_population_mode = 'enabled' THEN
                    BEGIN
                        PERFORM pg_catalog.set_config('app.trivia_tournament_finalize_batch_limit', '35', true);
                        v_res := public.trivia_tournament_population_finalize(t.id, p_fencing_token);
                        PERFORM pg_catalog.set_config('app.trivia_tournament_finalize_batch_limit', '', true);
                        IF COALESCE((v_res->>'inserted')::integer, 0) > 0 OR v_res ? 'outcome' THEN
                            v_actions := v_actions || jsonb_build_object('population:' || t.id::text, v_res);
                        END IF;
                        IF v_res->>'outcome' = 'running' OR COALESCE((v_res->>'inserted')::integer, 0) > 0 THEN
                            v_started := true;
                        END IF;
                    EXCEPTION WHEN OTHERS THEN
                        PERFORM pg_catalog.set_config('app.trivia_tournament_finalize_batch_limit', '', true);
                        v_errors := v_errors || jsonb_build_object('tournament_id', t.id, 'step', 'final_fill',
                                                                   'error', left(SQLERRM, 300));
                        v_started := true;
                    END;
                    EXIT WHEN v_started;
                END IF;
                BEGIN
                    v_res := public.trivia_tournament_start(t.id, p_fencing_token, p_horses_enabled);
                    v_actions := v_actions || jsonb_build_object('start:' || t.id::text, v_res);
                    v_started := true;
                EXCEPTION WHEN OTHERS THEN
                    v_errors := v_errors || jsonb_build_object('tournament_id', t.id, 'step', 'start',
                                                               'error', left(SQLERRM, 300));
                END;
                -- A start is heavy (roster preflight + bracket); leave the rest to the next tick.
                EXIT WHEN v_started;
            END IF;
        ELSIF t.lifecycle_state = 'live' THEN
            v_live := true;
            BEGIN
                FOR s IN
                    SELECT st.matchup_id, st.seat_no
                      FROM public.trivia_tournament_seats st
                      JOIN public.trivia_tournament_bracket_rounds r
                        ON r.tournament_id = st.tournament_id AND r.round_number = st.round_number
                     WHERE st.tournament_id = t.id AND st.participant_kind = 'horse' AND st.status = 'waiting'
                       AND r.status = 'open' AND r.opens_at <= v_now + interval '45 seconds'
                     ORDER BY st.round_number, st.matchup_id, st.seat_no
                     LIMIT GREATEST(1, p_max_steps / 10)
                LOOP
                    PERFORM public.trivia_tournament_prepare_horse_seat(s.matchup_id, s.seat_no);
                    v_steps := v_steps + 5;
                END LOOP;
                FOR s IN
                    SELECT st.matchup_id, st.seat_no
                      FROM public.trivia_tournament_seats st
                      JOIN public.trivia_tournament_bracket_rounds r
                        ON r.tournament_id = st.tournament_id AND r.round_number = st.round_number
                     WHERE st.tournament_id = t.id AND st.participant_kind = 'horse' AND st.status = 'playing'
                       AND r.status = 'open' AND r.opens_at <= v_now
                     ORDER BY st.matchup_id, st.seat_no
                LOOP
                    EXIT WHEN v_steps >= p_max_steps;
                    v_steps := v_steps + public.trivia_tournament_drive_horse_seat(s.matchup_id, s.seat_no, 25);
                END LOOP;
            EXCEPTION WHEN OTHERS THEN
                v_errors := v_errors || jsonb_build_object('tournament_id', t.id, 'step', 'drive_horses',
                                                           'error', left(SQLERRM, 300));
            END;
            BEGIN
                FOR m IN
                    SELECT mm.id
                      FROM public.trivia_tournament_matchups mm
                      JOIN public.trivia_tournament_bracket_rounds r
                        ON r.tournament_id = mm.tournament_id AND r.round_number = mm.round_number
                     WHERE mm.tournament_id = t.id AND mm.status = 'ready' AND r.status = 'open'
                       AND r.opens_at <= v_now
                     ORDER BY mm.round_number, mm.slot
                       FOR UPDATE OF mm SKIP LOCKED
                LOOP
                    IF public.trivia_tournament_resolve_matchup(m.id, p_fencing_token) THEN
                        v_actions := jsonb_set(v_actions, ARRAY['resolved'],
                            to_jsonb(COALESCE((v_actions->>'resolved')::integer, 0) + 1));
                    END IF;
                END LOOP;
                -- Close every fully resolved round (concurrent last resolutions may
                -- each have skipped the close; this pass is the backstop).
                FOR m IN SELECT r.round_number AS id FROM public.trivia_tournament_bracket_rounds r
                          WHERE r.tournament_id = t.id AND r.status = 'open' AND r.opens_at <= v_now LOOP
                    PERFORM public.trivia_tournament_close_round(t.id, m.id::integer, p_fencing_token);
                END LOOP;
            EXCEPTION WHEN OTHERS THEN
                v_errors := v_errors || jsonb_build_object('tournament_id', t.id, 'step', 'resolve',
                                                           'error', left(SQLERRM, 300));
            END;
            SELECT lifecycle_state INTO t.lifecycle_state FROM public.trivia_tournaments WHERE id = t.id;
        END IF;
        IF t.lifecycle_state = 'settling' THEN
            BEGIN
                v_res := public.trivia_tournament_settle(t.id, p_fencing_token);
                v_actions := v_actions || jsonb_build_object('settle:' || t.id::text, v_res);
            EXCEPTION WHEN OTHERS THEN
                v_errors := v_errors || jsonb_build_object('tournament_id', t.id, 'step', 'settle',
                                                           'error', left(SQLERRM, 300));
            END;
        END IF;
    END LOOP;

    v_health := public.trivia_tournament_health_v1();
    UPDATE public.trivia_tournament_scheduler_runs
       SET ticks = ticks + 1,
           actions = actions || jsonb_build_object('last', v_actions),
           alerts = v_health->'alerts' || v_errors,
           healthy = (v_health->>'healthy')::boolean AND jsonb_array_length(v_errors) = 0
     WHERE run_id = p_run_id AND fencing_token = p_fencing_token;
    RETURN jsonb_build_object(
        'healthy', (v_health->>'healthy')::boolean AND jsonb_array_length(v_errors) = 0,
        'alerts', v_health->'alerts', 'errors', v_errors, 'actions', v_actions, 'steps', v_steps,
        'next_poll_ms', CASE WHEN v_live OR v_started THEN 2000 WHEN v_window THEN 10000 ELSE 60000 END);
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer) TO service_role;

DO $assert$
DECLARE
    v_finalize text := pg_get_functiondef('public.trivia_tournament_population_finalize(uuid,bigint)'::regprocedure);
    v_tick text := pg_get_functiondef('public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)'::regprocedure);
BEGIN
    IF strpos(v_finalize, 'app.trivia_tournament_finalize_batch_limit') = 0
       OR strpos(v_finalize, 'COALESCE(v_batch_limit, 1000)') = 0
       OR strpos(v_finalize, 'WHEN v_hit_batch_cap THEN ''running''') = 0 THEN
        RAISE EXCEPTION 'post-flight failed: trivia_tournament_population_finalize missing bounded batch fill';
    END IF;
    IF strpos(v_tick, 'BOUNDED FINAL-LOCK FILL BEFORE START (incident a2a0351b') = 0
       OR strpos(v_tick, 'app.trivia_tournament_finalize_batch_limit') = 0 THEN
        RAISE EXCEPTION 'post-flight failed: trivia_tournament_scheduler_tick missing pre-start batched final fill';
    END IF;
    IF has_function_privilege('anon', 'public.trivia_tournament_population_finalize(uuid,bigint)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.trivia_tournament_population_finalize(uuid,bigint)', 'EXECUTE')
       OR has_function_privilege('anon', 'public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)', 'EXECUTE')
       OR NOT has_function_privilege('service_role', 'public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-flight failed: function execution grants drifted';
    END IF;
END
$assert$;

COMMIT;
