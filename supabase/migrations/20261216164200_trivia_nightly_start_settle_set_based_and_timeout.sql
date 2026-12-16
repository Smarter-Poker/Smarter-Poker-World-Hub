-- =============================================================================
-- 20261216164200_trivia_nightly_start_settle_set_based_and_timeout.sql
-- =============================================================================
-- TIER:        2
-- AUTHOR:      Antigravity (OpenClawJobStale sibling: 10x /cron/trivia-nightly-tournament
--              statement timeouts at 19:00Z/19:34Z/02:00Z Dec 14-16 2026)
-- AFFECTS:     public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer),
--              public.trivia_tournament_start(uuid, bigint, boolean),
--              public.trivia_tournament_settle(uuid, bigint)
-- IRREVERSIBLE: no (replaceable PL/pgSQL functions; zero table DDL or data mutation)
--
-- WHY (observed in production cron_execution_log & trivia_tournament_scheduler_runs):
--   1. trivia_tournament_scheduler_tick had no function-level statement_timeout,
--      inheriting PostgREST service_role's 8 s timeout even though the workers
--      route budgets NIGHTLY_CALL_TIMEOUT_MS = 20_000 ms per RPC call.
--   2. On every 256-entrant tournament start (19:00Z / 02:00Z), right after
--      batched horse population finalized all 256 seats (runs 2b48d818, 49589caf),
--      trivia_tournament_start ran a 128-iteration PL/pgSQL FOR loop issuing
--      512 separate SELECT/UPDATE/INSERT statements after roster preflight,
--      pushing the transaction past 8 s and aborting the tick.
--   3. At settlement (19:34Z), trivia_tournament_settle executed 3 correlated
--      subqueries per entrant (768 subqueries for 256 entrants) on
--      trivia_tournament_seats and trivia_tournament_matchups.
--
-- WHAT CHANGES:
--   1. Set explicit `statement_timeout = '18s'` on trivia_tournament_scheduler_tick
--      (strictly below Workers' 20 s NIGHTLY_CALL_TIMEOUT_MS so Postgres always
--      cancels cleanly before the client aborts with an unknown outcome).
--   2. Rewrite trivia_tournament_start's round-1 seeding loop into one set-based
--      bulk UPDATE + bulk INSERT CTE (looping only over actual bye matchups).
--   3. Rewrite trivia_tournament_settle's 768 correlated subqueries into two
--      single-pass GROUP BY CTEs scoped by `tournament_id = t.id`.
-- =============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';

DO $preflight$
DECLARE
    v_tick_md5 text;
    v_start_md5 text;
    v_settle_md5 text;
BEGIN
    v_tick_md5 := md5(pg_get_functiondef('public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)'::regprocedure));
    v_start_md5 := md5(pg_get_functiondef('public.trivia_tournament_start(uuid,bigint,boolean)'::regprocedure));
    v_settle_md5 := md5(pg_get_functiondef('public.trivia_tournament_settle(uuid,bigint)'::regprocedure));
    IF v_tick_md5 IS DISTINCT FROM 'dba06d23f71386b7c1adcc5d49271cb5' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_scheduler_tick drifted (got %)', v_tick_md5;
    END IF;
    IF v_start_md5 IS DISTINCT FROM '2e9114ab222594a670f20131a1965b70' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_start drifted (got %)', v_start_md5;
    END IF;
    IF v_settle_md5 IS DISTINCT FROM 'db95f5eded08dcb4269f699d044fc722' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_settle drifted (got %)', v_settle_md5;
    END IF;
END $preflight$;

-- 1. Align tick function statement_timeout strictly below Workers' 20s call timeout.
ALTER FUNCTION public.trivia_tournament_scheduler_tick(uuid, bigint, boolean, integer)
    SET statement_timeout = '18s';

-- 2. Set-based round-1 bracket seeding in trivia_tournament_start.
CREATE OR REPLACE FUNCTION public.trivia_tournament_start(
    p_tournament_id uuid,
    p_fencing_token bigint,
    p_horses_enabled boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    t public.trivia_tournaments%ROWTYPE;
    f jsonb;
    v_now timestamptz;
    v_n integer;
    v_horses integer;
    v_humans integer;
    v_size integer := 2;
    v_rounds integer;
    v_pre jsonb;
    v_lock jsonb;
    v_seed bytea;
    v_order integer[];
    v_m uuid;
    v_r integer;
    v_byes integer := 0;
    v_seats_created integer := 0;
    v_gross bigint;
    v_rake bigint;
    v_net bigint;
    v_hfund bigint;
    v_hash text;
BEGIN
    PERFORM public.trivia_tournament_assert_fence(p_fencing_token);
    SELECT * INTO t FROM public.trivia_tournaments
     WHERE id = p_tournament_id AND engine_version IS NOT NULL FOR UPDATE;
    IF NOT FOUND OR t.lifecycle_state NOT IN ('scheduled', 'registration', 'held') THEN
        RETURN jsonb_build_object('started', false, 'reason', 'not_startable');
    END IF;
    v_now := public.trivia_tournament_clock();
    f := t.format_snapshot;
    IF v_now < t.start_time THEN
        RETURN jsonb_build_object('started', false, 'reason', 'before_start');
    END IF;
    IF v_now > t.start_time + make_interval(secs => (f->>'max_start_delay_seconds')::integer) THEN
        RETURN public.trivia_tournament_cancel_core(t.id, 'start_window_missed', p_fencing_token);
    END IF;

    IF t.horse_population_mode = 'pending' THEN
        PERFORM public.trivia_tournament_population_plan(t.id, p_fencing_token, p_horses_enabled);
    END IF;
    SELECT * INTO t FROM public.trivia_tournaments WHERE id = p_tournament_id;
    IF t.horse_population_mode = 'enabled' THEN
        PERFORM public.trivia_tournament_population_finalize(t.id, p_fencing_token);
        SELECT * INTO t FROM public.trivia_tournaments WHERE id = p_tournament_id;
    END IF;

    SELECT count(*), count(*) FILTER (WHERE participant_kind = 'horse'),
           count(*) FILTER (WHERE participant_kind = 'human')
      INTO v_n, v_horses, v_humans
      FROM public.trivia_tournament_entrants WHERE tournament_id = t.id AND entry_state = 'entered';
    IF t.horse_population_mode = 'enabled' AND v_horses < (f->>'min_horses_to_start')::integer THEN
        RETURN public.trivia_tournament_cancel_core(t.id, 'horse_population_short', p_fencing_token);
    END IF;
    IF v_n < (f->>'min_entrants_to_start')::integer THEN
        RETURN public.trivia_tournament_cancel_core(t.id, 'insufficient_entrants', p_fencing_token);
    END IF;
    WHILE v_size < v_n LOOP
        v_size := v_size * 2;
    END LOOP;
    v_rounds := round(log(2, v_size))::integer;

    -- Every question for every possible round, unique across the event (Phase 3).
    v_pre := public.trivia_preflight_tournament_v1(t.id, v_size, f->>'roster_profile_id',
        COALESCE((SELECT array_agg(e.participant_id ORDER BY e.participant_id)
                    FROM public.trivia_tournament_entrants e
                   WHERE e.tournament_id = t.id AND e.entry_state = 'entered'), ARRAY[]::uuid[]));
    IF COALESCE((v_pre->>'success')::boolean, false) IS NOT TRUE
       OR (v_pre->>'rounds')::integer < v_rounds
       OR (v_pre->>'questions_per_round')::integer <> (f->>'questions_per_round')::integer THEN
        RETURN public.trivia_tournament_cancel_core(t.id, 'question_inventory_insufficient', p_fencing_token);
    END IF;

    -- Freeze the gross pool (no more entries). Failure aborts the whole start.
    v_lock := public.trivia_settlement_lock('tournament', t.id);
    IF COALESCE((v_lock->>'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION 'trivia_p6: settlement lock refused: %', v_lock->>'error' USING ERRCODE = 'P0001';
    END IF;

    SELECT seed INTO v_seed FROM public.trivia_tournament_secrets WHERE tournament_id = t.id;
    IF encode(extensions.digest(v_seed, 'sha256'), 'hex') <> t.seed_commitment THEN
        RAISE EXCEPTION 'trivia_p6: seed commitment mismatch' USING ERRCODE = 'P0001';
    END IF;
    WITH o AS (
        SELECT e.id, row_number() OVER (ORDER BY extensions.hmac(convert_to(e.id::text, 'UTF8'), v_seed, 'sha256')) AS sn
          FROM public.trivia_tournament_entrants e
         WHERE e.tournament_id = t.id AND e.entry_state = 'entered')
    UPDATE public.trivia_tournament_entrants e SET seed_number = o.sn, in_field = true
      FROM o WHERE e.id = o.id;

    SELECT sum(entry_fee), sum(rake_amount), sum(net_contribution),
           COALESCE(sum(entry_fee) FILTER (WHERE participant_kind = 'horse'), 0),
           encode(extensions.digest(string_agg(id::text || ':' || seed_number::text || ':' || entry_reference
                                               || ':' || entry_fee::text, '|' ORDER BY seed_number), 'sha256'), 'hex')
      INTO v_gross, v_rake, v_net, v_hfund, v_hash
      FROM public.trivia_tournament_entrants WHERE tournament_id = t.id AND in_field;
    INSERT INTO public.trivia_tournament_field_snapshots (
        tournament_id, taken_at, entrant_count, human_count, horse_count, gross_entry_total, rake_total,
        net_pool_total, horse_funding_total, ledger_gross_pool, bracket_size, round_count, roster_snapshot_id,
        seed_commitment, seed_reveal, entrants_hash, fencing_token)
    VALUES (t.id, v_now, v_n, v_humans, v_horses, v_gross, v_rake, v_net, v_hfund,
            NULLIF(v_lock->>'gross_pool', '')::bigint, v_size, v_rounds, (v_pre->>'snapshot_id')::uuid,
            t.seed_commitment, encode(v_seed, 'hex'), v_hash, p_fencing_token);

    FOR v_r IN 1..v_rounds LOOP
        INSERT INTO public.trivia_tournament_bracket_rounds
            (tournament_id, round_number, matchup_count, question_count, shot_clock_seconds,
             window_seconds, transition_seconds)
        VALUES (t.id, v_r, v_size >> v_r, (f->>'questions_per_round')::integer,
                (f->>'shot_clock_seconds')::integer, (f->>'round_window_seconds')::integer,
                (f->>'transition_seconds')::integer);
    END LOOP;
    FOR v_r IN REVERSE v_rounds..1 LOOP
        INSERT INTO public.trivia_tournament_matchups (tournament_id, round_number, slot, next_matchup_id, next_seat)
        SELECT t.id, v_r, g.i, nm.id, CASE WHEN v_r < v_rounds THEN ((g.i % 2) + 1)::smallint END
          FROM generate_series(0, (v_size >> v_r) - 1) AS g(i)
          LEFT JOIN public.trivia_tournament_matchups nm
            ON nm.tournament_id = t.id AND nm.round_number = v_r + 1 AND nm.slot = g.i / 2;
    END LOOP;

    -- Set-based round-1 seeding: replaces 512 row-by-row SELECT/UPDATE/INSERT
    -- statements for a 256-entrant bracket with one bulk UPDATE + INSERT.
    v_order := public.trivia_tournament_bracket_order(v_size);
    WITH seeded_entrants AS MATERIALIZED (
        SELECT e.id, e.seed_number, e.participant_id, e.participant_kind
          FROM public.trivia_tournament_entrants e
         WHERE e.tournament_id = t.id AND e.in_field
    ),
    slots AS (
        SELECT g.slot,
               COALESCE(e1.id, e2.id) AS s1,
               CASE WHEN e1.id IS NULL THEN NULL ELSE e2.id END AS s2
          FROM generate_series(0, v_size / 2 - 1) AS g(slot)
          LEFT JOIN seeded_entrants e1 ON e1.seed_number = v_order[2 * g.slot + 1]
          LEFT JOIN seeded_entrants e2 ON e2.seed_number = v_order[2 * g.slot + 2]
    ),
    updated_matchups AS (
        UPDATE public.trivia_tournament_matchups m
           SET seat1_entrant_id = s.s1,
               seat2_entrant_id = s.s2,
               is_bye = (s.s2 IS NULL),
               status = CASE WHEN s.s2 IS NULL THEN 'resolved' ELSE 'ready' END,
               winner_entrant_id = CASE WHEN s.s2 IS NULL THEN s.s1 END,
               decided_reason = CASE WHEN s.s2 IS NULL THEN 'bye' END,
               decided_at = CASE WHEN s.s2 IS NULL THEN v_now END
          FROM slots s
         WHERE m.tournament_id = t.id AND m.round_number = 1 AND m.slot = s.slot
        RETURNING m.id, m.seat1_entrant_id, m.seat2_entrant_id, m.is_bye
    ),
    inserted_seats AS (
        INSERT INTO public.trivia_tournament_seats
            (matchup_id, seat_no, tournament_id, round_number, entrant_id, participant_id, participant_kind)
        SELECT um.id, x.seat_no, t.id, 1, e.id, e.participant_id, e.participant_kind
          FROM updated_matchups um
          CROSS JOIN LATERAL (VALUES (1::smallint, um.seat1_entrant_id), (2::smallint, um.seat2_entrant_id)) AS x(seat_no, eid)
          JOIN seeded_entrants e ON e.id = x.eid
         WHERE NOT um.is_bye
        RETURNING matchup_id
    )
    SELECT (SELECT count(*)::integer FROM updated_matchups WHERE is_bye),
           (SELECT count(*)::integer FROM inserted_seats)
      INTO v_byes, v_seats_created;

    IF v_byes > 0 THEN
        FOR v_m IN
            SELECT m.id
              FROM public.trivia_tournament_matchups m
             WHERE m.tournament_id = t.id AND m.round_number = 1 AND m.is_bye
             ORDER BY m.slot
        LOOP
            PERFORM public.trivia_tournament_place_winner(v_m);
        END LOOP;
    END IF;

    UPDATE public.trivia_tournament_bracket_rounds SET resolved_count = v_byes
     WHERE tournament_id = t.id AND round_number = 1;

    UPDATE public.trivia_tournaments
       SET lifecycle_state = 'live', live_started_at = v_now, seed_revealed_at = v_now,
           roster_snapshot_id = (v_pre->>'snapshot_id')::uuid, total_rounds = v_rounds,
           current_players = v_n, last_fencing_token = p_fencing_token
     WHERE id = t.id;
    PERFORM public.trivia_tournament_open_round(t.id, 1, v_now, p_fencing_token);
    PERFORM public.trivia_tournament_event(t.id, 'registration_closed',
        jsonb_build_object('entrants', v_n, 'humans', v_humans, 'horses', v_horses, 'gross_entry_total', v_gross),
        NULL, NULL, NULL, p_fencing_token);
    PERFORM public.trivia_tournament_event(t.id, 'bracket_created',
        jsonb_build_object('bracket_size', v_size, 'rounds', v_rounds, 'byes', v_byes,
                           'seed_reveal', encode(v_seed, 'hex'), 'entrants_hash', v_hash,
                           'roster_snapshot_id', v_pre->>'snapshot_id'),
        NULL, NULL, NULL, p_fencing_token);
    RETURN jsonb_build_object('started', true, 'entrants', v_n, 'humans', v_humans, 'horses', v_horses,
                              'bracket_size', v_size, 'rounds', v_rounds, 'byes', v_byes);
END;
$function$;

-- 3. Single-pass GROUP BY standings aggregation in trivia_tournament_settle.
CREATE OR REPLACE FUNCTION public.trivia_tournament_settle(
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
    v_pool bigint;
    v_rake bigint;
    v_gross bigint;
    v_prizes jsonb;
    v_payouts jsonb;
    v_results jsonb;
    v_plan jsonb;
    v_res jsonb;
BEGIN
    PERFORM public.trivia_tournament_assert_fence(p_fencing_token);
    SELECT * INTO t FROM public.trivia_tournaments
     WHERE id = p_tournament_id AND engine_version IS NOT NULL FOR UPDATE;
    IF NOT FOUND OR t.lifecycle_state <> 'settling' THEN
        RETURN jsonb_build_object('settled', false);
    END IF;
    v_now := public.trivia_tournament_clock();

    CREATE TEMP TABLE IF NOT EXISTS pg_temp.trivia_p6_standings (
        entrant_id uuid PRIMARY KEY, participant_id uuid, participant_kind text, display_name text,
        seed_number integer, eliminated_round integer, funding_source text, entry_fee integer,
        tier integer, correct_total integer, tiebreak_total bigint, matches_won integer,
        final_rank integer, payout integer) ON COMMIT DROP;
    TRUNCATE pg_temp.trivia_p6_standings;
    WITH seat_stats AS (
        SELECT s.entrant_id,
               COALESCE(sum(s.correct_count), 0)::integer AS correct_total,
               COALESCE(sum(s.tiebreak_ms), 0)::bigint AS tiebreak_total
          FROM public.trivia_tournament_seats s
         WHERE s.tournament_id = t.id
         GROUP BY s.entrant_id
    ),
    match_wins AS (
        SELECT m.winner_entrant_id AS entrant_id,
               count(*)::integer AS matches_won
          FROM public.trivia_tournament_matchups m
         WHERE m.tournament_id = t.id
           AND NOT m.is_bye
           AND m.winner_entrant_id IS NOT NULL
         GROUP BY m.winner_entrant_id
    )
    INSERT INTO pg_temp.trivia_p6_standings
    SELECT e.id, e.participant_id, e.participant_kind, e.display_name, e.seed_number, e.eliminated_round,
           e.funding_source, e.entry_fee,
           CASE WHEN e.eliminated_round IS NULL THEN 1 ELSE (1 << (t.total_rounds - e.eliminated_round)) + 1 END,
           COALESCE(ss.correct_total, 0),
           COALESCE(ss.tiebreak_total, 0),
           COALESCE(mw.matches_won, 0),
           NULL, 0
      FROM public.trivia_tournament_entrants e
      LEFT JOIN seat_stats ss ON ss.entrant_id = e.id
      LEFT JOIN match_wins mw ON mw.entrant_id = e.id
     WHERE e.tournament_id = t.id AND e.in_field;
    IF (SELECT count(*) FROM pg_temp.trivia_p6_standings WHERE tier = 1) <> 1 THEN
        RAISE EXCEPTION 'trivia_p6: bracket does not have exactly one champion' USING ERRCODE = 'P0001';
    END IF;
    UPDATE pg_temp.trivia_p6_standings st SET final_rank = r.rk
      FROM (SELECT entrant_id, row_number() OVER (ORDER BY tier, correct_total DESC, tiebreak_total, seed_number) AS rk
              FROM pg_temp.trivia_p6_standings) r
     WHERE r.entrant_id = st.entrant_id;

    SELECT COALESCE(sum(entry_fee), 0), COALESCE(sum(rake_amount), 0)
      INTO v_gross, v_rake
      FROM public.trivia_tournament_entrants WHERE tournament_id = t.id AND in_field;
    v_pool := v_gross - v_rake;
    IF v_pool > 0 THEN
        v_prizes := public.trivia_rules_tournament_prizes(t.rules_version_id, v_pool,
            (SELECT jsonb_agg(jsonb_build_object('user_id', participant_id, 'finish_tier', tier) ORDER BY final_rank)
               FROM pg_temp.trivia_p6_standings WHERE tier <= 5));
        UPDATE pg_temp.trivia_p6_standings st SET payout = (p->>'amount')::integer
          FROM jsonb_array_elements(v_prizes) p
         WHERE (p->>'user_id')::uuid = st.participant_id;
        IF (SELECT sum(payout) FROM pg_temp.trivia_p6_standings) <> v_pool THEN
            RAISE EXCEPTION 'trivia_p6: prize allocation % does not equal the prize pool %',
                (SELECT sum(payout) FROM pg_temp.trivia_p6_standings), v_pool USING ERRCODE = 'P0001';
        END IF;
    END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
               'user_id', participant_id, 'amount', payout, 'wallet_kind', 'tournament_prize',
               'reference', 'trivia_tourn_payout_' || t.id::text || '_' || participant_id::text,
               'description', 'Trivia Nightly prize - place ' || final_rank::text, 'rank', final_rank)
               ORDER BY final_rank), '[]'::jsonb)
      INTO v_payouts FROM pg_temp.trivia_p6_standings WHERE payout > 0;
    SELECT COALESCE(jsonb_agg(jsonb_build_object('user_id', participant_id, 'rank', final_rank, 'score', correct_total)
               ORDER BY final_rank), '[]'::jsonb)
      INTO v_results FROM pg_temp.trivia_p6_standings WHERE entry_fee > 0;
    v_plan := jsonb_build_object('outcome', 'prizes',
        'terminal_state', CASE WHEN v_gross > 0 THEN 'settled' ELSE 'voided' END,
        'rake', v_rake, 'payouts', v_payouts, 'refunds', '[]'::jsonb, 'results', v_results,
        'on_wallet_refusal', 'liability');
    v_res := public.trivia_settlement_settle('tournament', t.id, v_plan);

    INSERT INTO public.trivia_tournament_results (
        tournament_id, entrant_id, participant_kind, display_name, final_rank, placement_tier, eliminated_round,
        matches_won, correct_total, tiebreak_ms_total, payout, payout_destination, payout_reference, created_at)
    SELECT t.id, entrant_id, participant_kind, display_name, final_rank, tier, eliminated_round, matches_won,
           correct_total, tiebreak_total, payout,
           CASE WHEN payout = 0 THEN 'none' WHEN funding_source = 'house_treasury' THEN 'house_treasury'
                ELSE 'player_wallet' END,
           CASE WHEN payout > 0 THEN 'trivia_tourn_payout_' || t.id::text || '_' || participant_id::text END,
           v_now
      FROM pg_temp.trivia_p6_standings;
    UPDATE public.trivia_tournament_entrants e
       SET final_rank = st.final_rank, placement_tier = st.tier, final_payout = st.payout,
           payout_reference = CASE WHEN st.payout > 0
                                   THEN 'trivia_tourn_payout_' || t.id::text || '_' || st.participant_id::text END
      FROM pg_temp.trivia_p6_standings st
     WHERE e.id = st.entrant_id;
    INSERT INTO public.trivia_tournament_events (tournament_id, event_type, entrant_id, fencing_token, payload, created_at)
    SELECT t.id, 'result_recorded', entrant_id, p_fencing_token,
           jsonb_build_object('final_rank', final_rank, 'placement_tier', tier, 'payout', payout,
                              'participant_kind', participant_kind, 'correct_total', correct_total),
           v_now
      FROM pg_temp.trivia_p6_standings;
    UPDATE public.trivia_tournaments
       SET lifecycle_state = 'settled', settled_at = v_now, completed_at = v_now,
           last_fencing_token = p_fencing_token
     WHERE id = t.id;
    PERFORM public.trivia_tournament_event(t.id, 'settled',
        jsonb_build_object('gross', v_gross, 'rake', v_rake, 'prize_pool', v_pool,
                           'journal_id', v_res->'journal_id', 'paid_total', v_res->'paid_total',
                           'settlement_state', v_res->'state'),
        NULL, NULL, NULL, p_fencing_token);
    RETURN jsonb_build_object('settled', true, 'gross', v_gross, 'rake', v_rake, 'prize_pool', v_pool,
                              'paid_total', v_res->'paid_total', 'journal_id', v_res->'journal_id');
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_tournament_start(uuid, bigint, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_start(uuid, bigint, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.trivia_tournament_settle(uuid, bigint) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_settle(uuid, bigint) TO service_role;

DO $postflight$
DECLARE
    v_cfg text[];
BEGIN
    SELECT proconfig INTO v_cfg
      FROM pg_proc
     WHERE oid = 'public.trivia_tournament_scheduler_tick(uuid,bigint,boolean,integer)'::regprocedure;
    IF NOT (v_cfg @> ARRAY['statement_timeout=18s']) THEN
        RAISE EXCEPTION 'post-flight failed: trivia_tournament_scheduler_tick missing statement_timeout=18s';
    END IF;
    IF position('seeded_entrants AS MATERIALIZED' IN pg_get_functiondef('public.trivia_tournament_start(uuid,bigint,boolean)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-flight failed: trivia_tournament_start missing set-based seeding';
    END IF;
    IF position('seat_stats AS' IN pg_get_functiondef('public.trivia_tournament_settle(uuid,bigint)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-flight failed: trivia_tournament_settle missing single-pass aggregation';
    END IF;
END $postflight$;

COMMIT;
