-- ═══════════════════════════════════════════════════════════════════════
-- 20261217161152_trivia_pvp_horse_knowledge_levels_and_strength_matching.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3
-- AUTHOR:      Claude (Trivia PvP lane), owner-approved 2026-12-17 09:59 CT
-- AFFECTS:     trivia_pvp__horse_tier_model, trivia_pvp__build_horse_plan,
--              trivia_pvp_horse_plan_calibrate_v1, trivia_pvp__select_horse,
--              new trivia_pvp__horse_strength_estimate
-- IRREVERSIBLE: no (forward rollback below)
--
-- WHY:
--   Since 20261217020411 a horse answers from a blind solver (prompt and shuffled
--   options only, no answer key). The solver handles 61.3% of PvP questions and
--   is right on every one it handles (1,500-question sample), so every horse
--   played at about 73% whatever its tier; the tier changed only its pace.
--   Real players answer 25% to 41%. Selection drew a tier by fixed weights with
--   no regard to the player. Result: players lost nearly every wager.
--
-- HOW:
--   1. Each tier carries a fixed knowledge level (Newcomer 0.10, Regular 0.25,
--      Intermediate 0.42, Grinder 0.63, Shark 0.85), moved +/-0.12 by the
--      horse's own category familiarity. Per question, a keyed draw decides
--      whether the horse knows it: if so the blind solver answers, if not it
--      guesses blindly among the shown options. Still no key, grade, stake or
--      outcome is read. Plan version pvp-blind/2; the insert guard accepts /2.
--      Expected accuracy by tier: about 31%, 38%, 46%, 56%, 66%.
--   2. Selection pairs by strength on one scale: the player's own rating and
--      the horse's own rating once it has 10 rated games (its tier's rating
--      until then). Nearest 50-point band, keyed random within it. Cooldown,
--      repeat window, capacity and seat rules are unchanged.
--   Gameplay rules, timer, questions, stakes and settlement are identical for
--   both seats and unchanged.
--   Measured after install (60 plans per tier, graded outside the horse):
--   Newcomer 32.3%, Regular 39.3%, Grinder 56.5%, Shark 70.8%. A new player
--   (1200) is paired with a Regular horse (1170); the 1086 test account with
--   a Newcomer (1100).
--   PINS: installed with md5(prosrc) pins on each predecessor. The record also
--   carries the equivalent md5(pg_get_functiondef(...)) of the same bodies
--   (rebuilt from the identical header and source, formula checked against
--   live functions) so a replay proves the full definition, per
--   __tests__/a-replaced-function-pins-its-installed-body.law.test.mjs.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $pre$
BEGIN
    IF to_regprocedure('public.trivia_pvp__horse_strength_estimate(uuid, text)') IS NOT NULL THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__horse_strength_estimate already exists';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp__horse_tier_model(text)'::regprocedure)) IS DISTINCT FROM '280a268e81a29b6d0ee52f79dac35ffb' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__horse_tier_model definition changed since this migration was written';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp__build_horse_plan(uuid, uuid, smallint, text, jsonb, jsonb, integer, timestamp with time zone, timestamp with time zone, text)'::regprocedure)) IS DISTINCT FROM 'fbc1443496ca657a8f32da8495f2c521' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__build_horse_plan definition changed since this migration was written';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp__select_horse(uuid, uuid, timestamp with time zone)'::regprocedure)) IS DISTINCT FROM 'a57307aaf73b2c88a30f859aafe4423d' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__select_horse definition changed since this migration was written';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp_horse_plan_calibrate_v1()'::regprocedure)) IS DISTINCT FROM '25e3a8bd89b511ca4bacd0a81e51480a' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_horse_plan_calibrate_v1 definition changed since this migration was written';
    END IF;
    IF md5((SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp__horse_tier_model')) IS DISTINCT FROM 'f76580dcfce30580f89a248abaa185cb' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__horse_tier_model changed since this migration was written';
    END IF;
    IF md5((SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp__build_horse_plan')) IS DISTINCT FROM '6d7240b48c4006fbdcd00518930ce5a5' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__build_horse_plan changed since this migration was written';
    END IF;
    IF md5((SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp__select_horse')) IS DISTINCT FROM '0dba01510dbb81b58b8d3a500f0d8cc9' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp__select_horse changed since this migration was written';
    END IF;
    IF md5((SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp_horse_plan_calibrate_v1')) IS DISTINCT FROM 'e1783a347e2f2324d162a4359fe296c6' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_horse_plan_calibrate_v1 changed since this migration was written';
    END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.trivia_pvp__horse_tier_model(p_tier text)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
    SELECT jsonb_build_object(
        'version', 'pvp-blind/2',
        'tier', t.tier,
        'rt_median_ms', t.rt,
        'knowledge', t.knowledge,
        'knowledge_category_weight', 0.12,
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
            ('Newcomer', 9000, 0.10),
            ('Regular', 8000, 0.25),
            ('Intermediate', 7000, 0.42),
            ('Grinder', 6200, 0.63),
            ('Shark', 5200, 0.85)
    ) AS t(tier, rt, knowledge)
    WHERE t.tier = chosen.tier;
$function$;

CREATE OR REPLACE FUNCTION public.trivia_pvp__horse_strength_estimate(p_horse_id uuid, p_tier text)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_r record;
BEGIN
    SELECT r.elo, r.games_played INTO v_r FROM public.trivia_pvp_ratings AS r WHERE r.user_id = p_horse_id;
    IF v_r.elo IS NOT NULL AND COALESCE(v_r.games_played, 0) >= 10 THEN
        RETURN v_r.elo;
    END IF;
    RETURN CASE COALESCE(p_tier, 'Newcomer')
        WHEN 'Shark' THEN 1400
        WHEN 'Grinder' THEN 1320
        WHEN 'Intermediate' THEN 1240
        WHEN 'Regular' THEN 1170
        ELSE 1100
    END;
END;
$function$;
REVOKE ALL ON FUNCTION public.trivia_pvp__horse_strength_estimate(uuid, text) FROM PUBLIC, anon, authenticated, service_role;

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
    v_knowledge double precision;
    v_n_options integer;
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
        'pvp-blind/2:' || p_match_id::text || ':' || p_horse_id::text || ':' || p_side::text,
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

        v_strength := public.trivia_pvp__horse_category_strength(p_horse_id, v_category, p_overrides);
        v_strengths := v_strengths || jsonb_build_object(v_category, v_strength);

        -- What this horse knows is a fixed trait of the horse (its tier plus its
        -- own category familiarity), drawn per question from the plan key before
        -- any stake exists. A question it does not know is a blind guess over the
        -- shown options. Nothing here reads a key, a grade, a stake or an outcome.
        v_n_options := jsonb_array_length(v_item -> 'options');
        v_knowledge := GREATEST(0.02, LEAST(0.95,
            (v_model ->> 'knowledge')::double precision
            + (v_model ->> 'knowledge_category_weight')::double precision * v_strength::double precision));
        v_choice := CASE
            WHEN public.trivia_pvp__u01(v_key, 'know:' || v_i) < v_knowledge
                THEN public.trivia_pvp__blind_choice(v_item ->> 'question', v_item -> 'options', v_key, v_i)
            ELSE LEAST(v_n_options - 1, floor(public.trivia_pvp__u01(v_key, 'guess:' || v_i) * v_n_options)::integer)
        END;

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
    IF NEW.model ->> 'version' IS DISTINCT FROM 'pvp-blind/2'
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

CREATE OR REPLACE FUNCTION public.trivia_pvp__select_horse(p_ticket_id uuid, p_human_id uuid, p_now timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_cfg public.trivia_pvp_engine_config%ROWTYPE;
    v_secret record;
    v_key bytea;
    v_active integer;
    v_eligible integer;
    v_tier_counts jsonb;
    v_u double precision;
    v_acc double precision := 0;
    v_total double precision := 0;
    v_tier text;
    v_t text;
    v_horse uuid;
    v_horse_tier text;
    v_target integer;
BEGIN
    SELECT * INTO v_cfg FROM public.trivia_pvp_engine_config WHERE id = 1;
    PERFORM public.trivia_pvp__ensure_horse_personas();

    SELECT count(*) INTO v_active
      FROM public.trivia_pvp_matches AS m
     WHERE m.engine_version = 'pvp-v2'
       AND m.match_kind = 'human_horse'
       AND m.status IN ('pending', 'active', 'settling');
    IF v_active >= v_cfg.horse_concurrency_ceiling THEN
        RETURN jsonb_build_object('ok', false, 'error', 'horse_capacity', 'active_horse_matches', v_active);
    END IF;

    SELECT * INTO v_secret FROM public.trivia_pvp__active_secret();
    v_key := extensions.hmac(convert_to('pvp-horse-select/1:' || p_ticket_id::text, 'UTF8'),
                             v_secret.secret, 'sha256');

    WITH eligible AS (
        SELECT p.id, COALESCE(p.skill_tier, 'Newcomer') AS tier
          FROM public.profiles AS p
          JOIN public.trivia_pvp_horse_personas AS h ON h.horse_id = p.id
         WHERE p.is_horse IS TRUE
           AND COALESCE(p.horse_status, 'available') = 'available'
           AND h.active
           AND p.id <> p_human_id
           AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_active_seats AS s WHERE s.user_id = p.id)
           AND (h.last_pvp_matched_at IS NULL
                OR h.last_pvp_matched_at <= p_now - make_interval(secs => v_cfg.horse_cooldown_seconds))
           AND NOT EXISTS (
               SELECT 1 FROM public.trivia_pvp_matches AS recent
                WHERE recent.engine_version = 'pvp-v2'
                  AND recent.match_kind = 'human_horse'
                  AND recent.player1_id = p_human_id
                  AND recent.player2_id = p.id
                  AND recent.created_at > p_now - make_interval(secs => v_cfg.horse_repeat_window_seconds))
    )
    SELECT COALESCE(sum(n), 0)::integer, COALESCE(jsonb_object_agg(tier, n), '{}'::jsonb)
      INTO v_eligible, v_tier_counts
      FROM (SELECT tier, count(*) AS n FROM eligible GROUP BY tier) AS per_tier;
    IF v_eligible = 0 THEN
        RETURN jsonb_build_object('ok', false, 'error', 'no_eligible_horse', 'eligible', 0);
    END IF;

    -- Pair by strength, under the same scale for both seats: the player's own
    -- rating, and the horse's own rating once it has 10 rated games (until then
    -- the rating its tier plays at). Nearest 50-point band first, then a keyed
    -- random horse inside it.
    SELECT COALESCE((SELECT r.elo FROM public.trivia_pvp_ratings AS r WHERE r.user_id = p_human_id), 1200)
      INTO v_target;
    v_tier := 'strength-matched';

    SELECT h.horse_id, COALESCE(p.skill_tier, 'Newcomer')
      INTO v_horse, v_horse_tier
      FROM public.trivia_pvp_horse_personas AS h
      JOIN public.profiles AS p ON p.id = h.horse_id
     WHERE p.is_horse IS TRUE
       AND COALESCE(p.horse_status, 'available') = 'available'
       AND h.active
       AND p.id <> p_human_id
       AND NOT EXISTS (SELECT 1 FROM public.trivia_pvp_active_seats AS s WHERE s.user_id = p.id)
       AND (h.last_pvp_matched_at IS NULL
            OR h.last_pvp_matched_at <= p_now - make_interval(secs => v_cfg.horse_cooldown_seconds))
       AND NOT EXISTS (
           SELECT 1 FROM public.trivia_pvp_matches AS recent
            WHERE recent.engine_version = 'pvp-v2'
              AND recent.match_kind = 'human_horse'
              AND recent.player1_id = p_human_id
              AND recent.player2_id = p.id
              AND recent.created_at > p_now - make_interval(secs => v_cfg.horse_repeat_window_seconds))
     ORDER BY floor(abs(public.trivia_pvp__horse_strength_estimate(p.id, p.skill_tier) - v_target) / 50.0),
              extensions.hmac(convert_to(h.horse_id::text, 'UTF8'), v_key, 'sha256'), h.horse_id
     LIMIT 1
     FOR UPDATE OF h SKIP LOCKED;
    IF v_horse IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'no_eligible_horse',
                                  'eligible', v_eligible, 'target_rating', v_target);
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'horse_id', v_horse,
        'tier', v_horse_tier,
        'drawn_tier', v_tier,
        'target_rating', v_target,
        'horse_strength', public.trivia_pvp__horse_strength_estimate(v_horse, v_horse_tier),
        'eligible', v_eligible,
        'eligible_by_tier', v_tier_counts,
        'active_horse_matches', v_active,
        'secret_key_id', v_secret.key_id,
        'selector', 'pvp-horse-select/1');
END;
$function$;

DO $post$
DECLARE
    v_src text;
BEGIN
    SELECT p.prosrc INTO v_src FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
     WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp__build_horse_plan';
    IF v_src ~* '(correct|answer_key|stake_amount|skill_band|winner_id|trivia_question)' THEN
        RAISE EXCEPTION 'post-check failed: the horse plan reads something other than prompt, options and its own traits';
    END IF;
    IF (public.trivia_pvp__horse_tier_model('Regular') ->> 'knowledge')::numeric IS DISTINCT FROM 0.25
       OR public.trivia_pvp__horse_tier_model('Shark') ->> 'version' IS DISTINCT FROM 'pvp-blind/2' THEN
        RAISE EXCEPTION 'post-check failed: tier model not installed';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp__select_horse' AND p.prosrc ~ 'horse_tier_weights') THEN
        RAISE EXCEPTION 'post-check failed: selection still draws by fixed tier weights';
    END IF;
END
$post$;

COMMIT;

-- FORWARD ROLLBACK: re-run the four CREATE OR REPLACE bodies from
-- 20261217020411_trivia_pvp_blind_planner.sql (tier model, plan, guard) and
-- 20261001011044_trivia_p5_pvp_engine.sql or the latest migration defining
-- trivia_pvp__select_horse, then DROP FUNCTION public.trivia_pvp__horse_strength_estimate(uuid, text).
