-- Tier 2, reversible. Private PvP input and binding functions only.
-- Existing matches retain their sealed plans and their original driver. No wallet,
-- rules, roster selection, player timing windows or scoring functions are changed.
-- Independent choices are committed before funding. The insertion guard verifies
-- their integrity instead of rewriting a plan according to stake.
-- Rollback: revert via a new pinned migration to the previous four definitions
-- only after reviewing their answer-key dependency. Never replay a booked match.
BEGIN;

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp__bind_match(uuid,text,uuid,uuid,uuid,uuid,integer,text,timestamptz,jsonb)'::regprocedure))
        IS DISTINCT FROM 'c4104be36ec58ea8c048ea70e1f84105' THEN
        RAISE EXCEPTION 'trivia_pvp__bind_match changed since review';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp__build_horse_plan(uuid,uuid,smallint,text,jsonb,jsonb,integer,timestamptz,timestamptz,text)'::regprocedure))
        IS DISTINCT FROM '2a2ec7f6f15ec1fa0a425d2431d79c2a' THEN
        RAISE EXCEPTION 'trivia_pvp__build_horse_plan changed since review';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp__horse_tier_model(text)'::regprocedure))
        IS DISTINCT FROM 'bd04d77b6a304c29ca1260655b312677' THEN
        RAISE EXCEPTION 'trivia_pvp__horse_tier_model changed since review';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp_horse_plan_calibrate_v1()'::regprocedure))
        IS DISTINCT FROM '64967d57932aa3c59fa7c2bbdb20c391' THEN
        RAISE EXCEPTION 'trivia_pvp_horse_plan_calibrate_v1 changed since review';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_proc
                    WHERE oid = 'public.trivia_pvp__blind_solve(text,jsonb)'::regprocedure
                      AND prorettype = 'integer'::regtype AND provolatile = 'i'
                      AND proisstrict AND NOT prosecdef) THEN
        RAISE EXCEPTION 'Blind solver missing or invalid';
    END IF;
END $pre$;

-- Only public prompt text and shuffled option strings cross the solver boundary.
-- Independently draw unknown answers over ALL options, including the first and last.
CREATE FUNCTION public.trivia_pvp__blind_choice(p_question text, p_options jsonb, p_key bytea, p_position integer)
RETURNS integer
LANGUAGE plpgsql IMMUTABLE SET search_path = ''
AS $choice$
DECLARE
    v_options jsonb;
    v_order integer[];
    v_n integer;
    v_index integer;
BEGIN
    IF p_question IS NULL OR btrim(p_question) = '' OR p_key IS NULL OR p_position IS NULL
       OR p_position NOT BETWEEN 1 AND 60 OR jsonb_typeof(p_options) IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_options) NOT BETWEEN 2 AND 8
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_options) AS e(opt)
                   WHERE jsonb_typeof(opt) <> 'string' OR btrim(opt #>> '{}') = '') THEN
        RAISE EXCEPTION 'Invalid blind prompt';
    END IF;
    v_n := jsonb_array_length(p_options);
    WITH shuffled AS MATERIALIZED (
        SELECT opt, (ord - 1)::integer AS idx,
               public.trivia_pvp__u01(p_key, 'shuffle:' || p_position || ':' || ord) AS rank
          FROM jsonb_array_elements(p_options) WITH ORDINALITY AS e(opt, ord)
    )
    SELECT jsonb_agg(opt ORDER BY rank, idx), array_agg(idx ORDER BY rank, idx)
      INTO v_options, v_order FROM shuffled;
    v_index := public.trivia_pvp__blind_solve(p_question, v_options);
    IF v_index IS NULL THEN
        v_index := floor(public.trivia_pvp__u01(p_key, 'unknown:' || p_position) * v_n)::integer;
    END IF;
    IF v_index < 0 OR v_index >= v_n THEN
        RAISE EXCEPTION 'Invalid blind choice';
    END IF;
    RETURN v_order[v_index + 1];
END;
$choice$;
REVOKE ALL ON FUNCTION public.trivia_pvp__blind_choice(text,jsonb,bytea,integer)
    FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.trivia_pvp__horse_tier_model(p_tier text)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
    SELECT jsonb_build_object(
        'version', 'pvp-blind/1',
        'tier', t.tier,
        'rt_median_ms', t.rt,
        'rt_sigma', 0.35,
        'rt_min_ms', 1800,
        'rt_max_median_multiple', 3.0,
        'deal_delay_ms', jsonb_build_array(2500, 5000),
        'difficulty_rt', jsonb_build_object('easy', 0.85, 'medium', 1.0, 'hard', 1.25)
    )
    FROM (
        SELECT CASE WHEN p_tier IN ('Newcomer', 'Regular', 'Intermediate', 'Grinder', 'Shark')
                    THEN p_tier ELSE 'Newcomer' END AS tier
    ) AS chosen
    CROSS JOIN LATERAL (
        VALUES
            ('Newcomer', 9000),
            ('Regular', 8000),
            ('Intermediate', 7000),
            ('Grinder', 6200),
            ('Shark', 5200)
    ) AS t(tier, rt)
    WHERE t.tier = chosen.tier;
$function$;

CREATE OR REPLACE FUNCTION public.trivia_pvp__build_horse_plan(p_match_id uuid, p_horse_id uuid, p_side smallint, p_tier text, p_overrides jsonb, p_roster jsonb, p_per_question_ms integer, p_starts_at timestamp with time zone, p_deadline timestamp with time zone, p_secret_key_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_model jsonb := public.trivia_pvp__horse_tier_model(p_tier);
    v_secret bytea := public.trivia_pvp__secret(p_secret_key_id);
    v_key bytea;
    v_item jsonb;
    v_i integer := 0;
    v_n integer;
    v_q uuid;
    v_category text;
    v_difficulty text;
    v_strength numeric;
    v_strengths jsonb := '{}'::jsonb;
    v_choice integer;
    v_rt double precision;
    v_rt_cap double precision;
    v_median double precision;
    v_offset bigint;
    v_deal bigint;
    v_plan jsonb := '[]'::jsonb;
    v_envelope jsonb;
    v_finishes_at timestamptz;
BEGIN
    IF p_match_id IS NULL OR p_horse_id IS NULL OR p_side NOT IN (1, 2)
       OR jsonb_typeof(p_roster) IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_roster) NOT BETWEEN 1 AND 60
       OR p_per_question_ms IS NULL OR p_per_question_ms < 5000
       OR p_starts_at IS NULL OR p_deadline IS NULL OR p_deadline <= p_starts_at THEN
        RAISE EXCEPTION 'invalid horse plan input';
    END IF;
    v_n := jsonb_array_length(p_roster);
    v_key := extensions.hmac(convert_to(
        'pvp-blind/1:' || p_match_id::text || ':' || p_horse_id::text || ':' || p_side::text,
        'UTF8'), v_secret, 'sha256');

    v_deal := ((v_model -> 'deal_delay_ms' ->> 0)::bigint
        + floor(public.trivia_pvp__u01(v_key, 'deal')
                * ((v_model -> 'deal_delay_ms' ->> 1)::bigint - (v_model -> 'deal_delay_ms' ->> 0)::bigint))::bigint);
    v_offset := v_deal;

    FOR v_item IN SELECT value FROM jsonb_array_elements(p_roster) LOOP
        v_i := v_i + 1;
        v_q := (v_item ->> 'question_id')::uuid;
        v_category := COALESCE(NULLIF(v_item ->> 'category', ''), 'general');
        v_difficulty := COALESCE(NULLIF(v_item ->> 'difficulty', ''), 'medium');
        IF v_q IS NULL OR v_item - ARRAY['question_id','question','options','difficulty','category'] <> '{}'::jsonb
           OR jsonb_typeof(v_item -> 'question') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION 'Invalid blind roster item %', v_i;
        END IF;

        v_choice := public.trivia_pvp__blind_choice(v_item ->> 'question', v_item -> 'options', v_key, v_i);
        v_strength := public.trivia_pvp__horse_category_strength(p_horse_id, v_category, p_overrides);
        v_strengths := v_strengths || jsonb_build_object(v_category, v_strength);

        -- Skill and category familiarity affect pacing only. Responses and their
        -- timing are independent of whether the grading service will accept them.
        v_median := (v_model ->> 'rt_median_ms')::double precision
                  * COALESCE((v_model -> 'difficulty_rt' ->> v_difficulty)::double precision, 1.0);
        v_rt := v_median
              * exp(-0.10 * v_strength::double precision)
              * exp((v_model ->> 'rt_sigma')::double precision * public.trivia_pvp__normal(v_key, 'r:' || v_i));
        v_rt_cap := LEAST((p_per_question_ms - 1500)::double precision,
                          v_median * (v_model ->> 'rt_max_median_multiple')::double precision);
        v_rt := GREATEST((v_model ->> 'rt_min_ms')::double precision, LEAST(v_rt_cap, v_rt));
        v_offset := v_offset + round(v_rt)::bigint;

        v_plan := v_plan || jsonb_build_array(jsonb_build_object(
            'i', v_i, 'q', v_q, 'o', v_choice,
            'rt', round(v_rt)::bigint, 't', v_offset));
    END LOOP;

    v_finishes_at := p_starts_at + make_interval(secs => v_offset / 1000.0);
    IF v_finishes_at >= p_deadline - interval '5 seconds' THEN
        RAISE EXCEPTION 'horse plan exceeds the match deadline';
    END IF;

    v_model := v_model || jsonb_build_object(
        'per_question_ms', p_per_question_ms,
        'deal_delay_ms_drawn', v_deal,
        'secret_key_id', p_secret_key_id,
        'stake_is_input', false,
        'persona', jsonb_build_object('version', 'pvp-horse-persona/1', 'strengths', v_strengths));
    v_envelope := jsonb_build_object(
        'match_id', p_match_id, 'horse_id', p_horse_id, 'side', p_side,
        'starts_at', p_starts_at, 'model', v_model, 'plan', v_plan);
    RETURN jsonb_build_object(
        'model', v_model,
        'plan', v_plan,
        'model_hash', encode(extensions.digest(v_model::text, 'sha256'), 'hex'),
        'plan_hash', encode(extensions.digest(v_envelope::text, 'sha256'), 'hex'),
        'starts_at', p_starts_at,
        'finishes_at', v_finishes_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.trivia_pvp_horse_plan_calibrate_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_envelope jsonb;
BEGIN
    -- This existing BEFORE INSERT trigger must never replace a choice.
    v_envelope := jsonb_build_object(
        'match_id', NEW.match_id, 'horse_id', NEW.horse_id, 'side', NEW.side,
        'starts_at', NEW.starts_at, 'model', NEW.model, 'plan', NEW.plan);
    IF NEW.model ->> 'version' IS DISTINCT FROM 'pvp-blind/1'
       OR NEW.model_hash IS DISTINCT FROM encode(extensions.digest(NEW.model::text, 'sha256'), 'hex')
       OR NEW.plan_hash IS DISTINCT FROM encode(extensions.digest(v_envelope::text, 'sha256'), 'hex')
       OR EXISTS (SELECT 1 FROM jsonb_array_elements(NEW.plan) WITH ORDINALITY AS p(item, ord)
                   WHERE item - ARRAY['i','q','o','rt','t'] <> '{}'::jsonb
                      OR NOT (item ?& ARRAY['i','q','o','rt','t'])
                      OR (item ->> 'i')::integer IS DISTINCT FROM ord
                      OR jsonb_typeof(item -> 'o') IS DISTINCT FROM 'number'
                      OR (item ->> 'o')::integer NOT BETWEEN 0 AND 7) THEN
        RAISE EXCEPTION 'Invalid blind plan commitment';
    END IF;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.trivia_pvp__bind_match(p_match_id uuid, p_kind text, p_player1 uuid, p_player2 uuid, p_ticket1 uuid, p_ticket2 uuid, p_stake integer, p_rules_version_id text, p_now timestamp with time zone, p_horse jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_rules jsonb;
    v_roster jsonb;
    v_snapshot uuid;
    v_ids uuid[];
    v_deadline timestamptz;
    v_res jsonb;
    v_side smallint;
    v_user uuid;
    v_is_horse boolean;
    v_session uuid;
    v_sessions jsonb := '{}'::jsonb;
    v_items jsonb;
    v_plan jsonb;
    v_persona public.trivia_pvp_horse_personas%ROWTYPE;
    v_horse_session uuid;
BEGIN
    IF current_setting('trivia_pvp.v2_authority', true) IS DISTINCT FROM p_match_id::text THEN
        RAISE EXCEPTION 'pvp v2 binding requires the engine authority';
    END IF;
    v_rules := public.trivia_rules_get(p_rules_version_id);
    IF v_rules IS NULL OR v_rules -> 'rules' IS NULL
       OR NOT ((v_rules -> 'rules' -> 'stakes') @> to_jsonb(p_stake))
       OR COALESCE((v_rules -> 'rules' ->> 'match_window_seconds')::integer, 0) NOT BETWEEN 60 AND 1800 THEN
        RAISE EXCEPTION USING ERRCODE = 'P5004', MESSAGE = 'rules_unavailable', DETAIL = 'rules';
    END IF;
    v_deadline := p_now + make_interval(secs => (v_rules -> 'rules' ->> 'match_window_seconds')::integer);

    -- Roster first: a private, deterministic Phase 3 snapshot scoped to this match.
    v_roster := public.trivia_build_roster_v1('pvp_match', p_match_id::text, 'pvp.standard/roster@1',
                                              ARRAY[p_player1, p_player2], '{}'::uuid[]);
    IF COALESCE((v_roster ->> 'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION USING ERRCODE = 'P5003', MESSAGE = 'roster_unavailable',
            DETAIL = COALESCE(v_roster ->> 'error', 'unknown');
    END IF;
    v_snapshot := (v_roster ->> 'snapshot_id')::uuid;
    v_ids := ARRAY(SELECT i.question_id FROM public.trivia_roster_snapshot_items AS i
                    WHERE i.snapshot_id = v_snapshot AND i.round_no = 1 ORDER BY i.position);
    IF cardinality(v_ids) <> COALESCE((v_rules -> 'rules' -> 'questions' ->> 'count')::integer, -1) THEN
        RAISE EXCEPTION USING ERRCODE = 'P5003', MESSAGE = 'roster_unavailable', DETAIL = 'roster_size';
    END IF;

    IF p_kind = 'human_horse' THEN
        SELECT * INTO v_persona FROM public.trivia_pvp_horse_personas WHERE horse_id = p_player2 FOR UPDATE;
        SELECT jsonb_agg(jsonb_build_object(
                   'question_id', i.question_id, 'category', i.category, 'difficulty', i.difficulty,
                   'question', r.question, 'options', r.options)
                 ORDER BY i.position)
          INTO v_items
          FROM public.trivia_roster_snapshot_items AS i
          JOIN public.trivia_question_revisions AS r ON r.id = i.revision_id
         WHERE i.snapshot_id = v_snapshot AND i.round_no = 1;
        v_plan := public.trivia_pvp__build_horse_plan(
            p_match_id, p_player2, 2::smallint, p_horse ->> 'tier', v_persona.category_strengths,
            v_items, 40000, p_now, v_deadline, p_horse ->> 'secret_key_id');
        IF jsonb_array_length(v_plan -> 'plan') IS DISTINCT FROM cardinality(v_ids) THEN
            RAISE EXCEPTION USING ERRCODE = 'P5003', MESSAGE = 'roster_unavailable', DETAIL = 'plan_size';
        END IF;
    END IF;

    INSERT INTO public.trivia_pvp_matches (
        id, player1_id, player2_id, stake_amount, questions, status, created_at,
        engine_version, match_kind, rules_version_id, roster_snapshot_id, roster_hash,
        player1_ticket_id, player2_ticket_id, horse_side, deadline_at
    ) VALUES (
        p_match_id, p_player1, p_player2, p_stake, to_jsonb(v_ids), 'pending', p_now,
        'pvp-v2', p_kind, p_rules_version_id, v_snapshot, v_roster ->> 'roster_hash',
        p_ticket1, p_ticket2, CASE WHEN p_kind = 'human_horse' THEN 2 END, v_deadline
    );

    v_res := public.trivia_settlement_open('pvp_match', p_match_id, p_rules_version_id,
                                           jsonb_build_object('engine', 'pvp-v2', 'kind', p_kind));
    IF COALESCE((v_res ->> 'success')::boolean, false) IS NOT TRUE THEN
        RAISE EXCEPTION USING ERRCODE = 'P5004', MESSAGE = 'settlement_open_refused',
            DETAIL = 'settlement_open:' || COALESCE(v_res ->> 'error', 'unknown');
    END IF;

    FOR v_side IN 1..2 LOOP
        v_user := CASE v_side WHEN 1 THEN p_player1 ELSE p_player2 END;
        v_is_horse := p_kind = 'human_horse' AND v_side = 2;
        IF v_is_horse THEN
            v_res := public.trivia_ledger_subsidy(
                'pvp_stake_' || p_match_id::text || '_' || v_user::text, 'pvp_match', p_match_id,
                v_user, p_stake, 'horse_seat',
                jsonb_build_object('engine', 'pvp-v2', 'side', v_side));
            IF COALESCE((v_res ->> 'success')::boolean, false) IS NOT TRUE THEN
                IF COALESCE(v_res ->> 'error', '') LIKE 'treasury%' THEN
                    RAISE EXCEPTION USING ERRCODE = 'P5002', MESSAGE = 'treasury_unavailable',
                        DETAIL = v_res ->> 'error';
                END IF;
                RAISE EXCEPTION USING ERRCODE = 'P5004', MESSAGE = 'subsidy_refused',
                    DETAIL = 'subsidy:' || COALESCE(v_res ->> 'error', 'unknown');
            END IF;
        ELSE
            v_res := public.trivia_ledger_hold(
                'pvp_stake_' || p_match_id::text || '_' || v_user::text, 'pvp_match', p_match_id,
                v_user, p_stake, 'pvp_stake', 'PvP stake - match ' || p_match_id::text, 'human',
                jsonb_build_object('engine', 'pvp-v2', 'side', v_side));
            IF COALESCE((v_res ->> 'success')::boolean, false) IS NOT TRUE THEN
                IF v_res ->> 'error' = 'insufficient_funds' THEN
                    RAISE EXCEPTION USING ERRCODE = 'P5001', MESSAGE = 'insufficient_funds',
                        DETAIL = v_side::text;
                END IF;
                RAISE EXCEPTION USING ERRCODE = 'P5004', MESSAGE = 'hold_refused',
                    DETAIL = 'hold:' || COALESCE(v_res ->> 'error', 'unknown');
            END IF;
        END IF;
    END LOOP;

    v_res := public.trivia_settlement_lock('pvp_match', p_match_id);
    IF COALESCE((v_res ->> 'success')::boolean, false) IS NOT TRUE
       OR (v_res ->> 'gross_pool')::bigint IS DISTINCT FROM (p_stake * 2)::bigint THEN
        RAISE EXCEPTION USING ERRCODE = 'P5004', MESSAGE = 'settlement_lock_refused',
            DETAIL = 'lock:' || COALESCE(v_res ->> 'error', 'gross_pool_mismatch');
    END IF;

    UPDATE public.trivia_pvp_matches SET status = 'active', activated_at = p_now WHERE id = p_match_id;

    FOR v_side IN 1..2 LOOP
        v_user := CASE v_side WHEN 1 THEN p_player1 ELSE p_player2 END;
        v_is_horse := p_kind = 'human_horse' AND v_side = 2;
        v_session := gen_random_uuid();
        v_res := public.trivia_open_session_v3(
            v_session, v_user, v_snapshot, 1, 'pvp:' || p_match_id::text || ':' || v_side::text, v_deadline,
            jsonb_build_object('entry_reference', 'pvp_stake_' || p_match_id::text || '_' || v_user::text,
                               'entry_cost', p_stake,
                               'funding', CASE WHEN v_is_horse THEN 'treasury' ELSE 'player_wallet' END));
        IF COALESCE((v_res ->> 'success')::boolean, false) IS NOT TRUE THEN
            RAISE EXCEPTION USING ERRCODE = 'P5004', MESSAGE = 'session_open_refused',
                DETAIL = 'session:' || COALESCE(v_res ->> 'error', 'unknown');
        END IF;
        INSERT INTO public.trivia_pvp_session_links (match_id, side, user_id, session_id, created_at, engine_version)
        VALUES (p_match_id, v_side, v_user, v_session, clock_timestamp(), 'pvp-v2');
        v_sessions := v_sessions || jsonb_build_object(v_side::text, v_session);
        IF v_is_horse THEN
            v_horse_session := v_session;
        END IF;
    END LOOP;

    IF p_kind = 'human_horse' THEN
        INSERT INTO public.trivia_pvp_horse_plans (
            match_id, horse_id, side, session_id, plan_version, secret_key_id, model, plan,
            model_hash, plan_hash, question_count, starts_at, finishes_at
        ) VALUES (
            p_match_id, p_player2, 2, v_horse_session, 'pvp-horse-plan/1', p_horse ->> 'secret_key_id',
            v_plan -> 'model', v_plan -> 'plan', v_plan ->> 'model_hash', v_plan ->> 'plan_hash',
            jsonb_array_length(v_plan -> 'plan'), p_now, (v_plan ->> 'finishes_at')::timestamptz
        );
        UPDATE public.trivia_pvp_horse_personas
           SET last_pvp_match_id = p_match_id, last_pvp_matched_at = p_now,
               pvp_appearances = pvp_appearances + 1, updated_at = GREATEST(updated_at, p_now)
         WHERE horse_id = p_player2;
    END IF;

    RETURN jsonb_build_object(
        'match_id', p_match_id, 'snapshot_id', v_snapshot, 'roster_hash', v_roster ->> 'roster_hash',
        'deadline_at', v_deadline, 'sessions', v_sessions,
        'plan_hash', v_plan ->> 'plan_hash', 'model_hash', v_plan ->> 'model_hash',
        'horse_finishes_at', v_plan ->> 'finishes_at');
END;
$function$;

DO $post$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_proc
         WHERE pronamespace = 'public'::regnamespace
           AND proname IN ('trivia_pvp__bind_match','trivia_pvp__build_horse_plan',
                           'trivia_pvp__horse_tier_model','trivia_pvp_horse_plan_calibrate_v1',
                           'trivia_pvp__blind_choice','trivia_pvp__blind_solve')
           AND (has_function_privilege('anon', oid, 'EXECUTE')
             OR has_function_privilege('authenticated', oid, 'EXECUTE')
             OR has_function_privilege('service_role', oid, 'EXECUTE')
             OR prosrc ~* 'correct_index|answer_key|base_accuracy|difficulty_accuracy|incorrect_rt_factor'))
       OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.trivia_pvp_horse_plans'::regclass
                       AND tgfoid = 'public.trivia_pvp_horse_plan_calibrate_v1()'::regprocedure
                       AND tgenabled IN ('O','A') AND tgtype = 7) THEN
        RAISE EXCEPTION 'Unsafe blind plan surface or missing guard';
    END IF;
END $post$;
COMMIT;
