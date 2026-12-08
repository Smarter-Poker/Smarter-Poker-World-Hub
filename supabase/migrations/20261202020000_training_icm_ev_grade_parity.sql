-- Parity fix: support measured tournamentUtilityEv (ICM BB-equivalent payout equity)
-- alongside chipEv in Postgres's canonical answer grading functions so sealed
-- SOLVER_EXACT ICM questions (e.g. mtt-002, mtt-003, mtt-004, mtt-006, mtt-013,
-- spins-002, spins-009) grade and persist cleanly through POST /api/training/record-question.

CREATE OR REPLACE FUNCTION public.fn_training_cache_grade(p_policy jsonb, p_answer_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_answer text := lower(nullif(btrim(p_answer_id), ''));
    v_selected numeric;
    v_optimal numeric;
    v_optimal_action text;
    v_nonzero integer;
    v_classification text;
    v_is_correct boolean;
    v_solver_verified boolean;
    v_ev_key text := CASE
        WHEN p_policy #>> '{chipEv,measuredByAction}' = 'true' THEN 'chipEv'
        WHEN p_policy #>> '{tournamentUtilityEv,measuredByAction}' = 'true' THEN 'tournamentUtilityEv'
        ELSE NULL
    END;
    v_selected_ev numeric;
    v_optimal_ev numeric;
    v_ev_measured boolean := false;
    v_ev_loss numeric;
BEGIN
    IF NOT public.fn_training_cache_policy_seal_is_valid(p_policy)
       OR v_answer IS NULL
       OR jsonb_typeof(p_policy -> 'distribution' -> v_answer) <> 'number' THEN
        RETURN jsonb_build_object('valid', false);
    END IF;

    v_selected := (p_policy -> 'distribution' ->> v_answer)::numeric;
    SELECT
        (entry.value #>> '{}')::numeric,
        entry.key
    INTO v_optimal, v_optimal_action
    FROM jsonb_each(p_policy -> 'distribution') AS entry(key, value)
    ORDER BY (entry.value #>> '{}')::numeric DESC, entry.key ASC
    LIMIT 1;
    SELECT count(*)::integer INTO v_nonzero
    FROM jsonb_each(p_policy -> 'distribution') AS entry(key, value)
    WHERE (entry.value #>> '{}')::numeric > 0;

    v_classification := CASE
        WHEN v_selected >= v_optimal - 0.000000001 THEN 'best'
        WHEN v_selected >= 0.20 THEN 'best'
        WHEN v_selected >= 0.05 THEN 'correct'
        WHEN v_selected >= 0.01 THEN 'inaccuracy'
        WHEN v_optimal >= 0.80 OR v_nonzero <= 1 THEN 'blunder'
        ELSE 'wrong'
    END;
    v_is_correct := v_classification IN ('best', 'correct');
    v_solver_verified := upper(p_policy ->> 'qualitySeal') IN (
        'SOLVER_EXACT', 'SOLVER_AGGREGATED',
        'SOLVER_DERIVED_RESPONSE', 'CHART_AUDITED'
    );

    IF v_ev_key IS NOT NULL
       AND NOT EXISTS (
           SELECT 1
           FROM jsonb_object_keys(p_policy -> 'distribution') AS action_id(id)
           WHERE jsonb_typeof(p_policy #> ARRAY[v_ev_key, 'byAction', action_id.id]) <> 'number'
       ) THEN
        v_selected_ev := (p_policy #>> ARRAY[v_ev_key, 'byAction', v_answer])::numeric;
        SELECT max((entry.value #>> '{}')::numeric) INTO v_optimal_ev
        FROM jsonb_each(p_policy #> ARRAY[v_ev_key, 'byAction']) AS entry(key, value);
        v_ev_measured := v_selected_ev IS NOT NULL AND v_optimal_ev IS NOT NULL;
        IF v_ev_measured THEN
            v_ev_loss := greatest(0, v_optimal_ev - v_selected_ev);
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'valid', true,
        'classification', v_classification,
        'isCorrect', v_is_correct,
        'solverVerified', v_solver_verified,
        'selectedFrequency', round(v_selected * 100, 2),
        'optimalFrequency', round(v_optimal * 100, 2),
        'optimalAction', v_optimal_action,
        'evLossMeasured', v_ev_measured,
        'evLoss', CASE WHEN v_ev_measured THEN round(v_ev_loss, 3) ELSE NULL END,
        'policyVersion', p_policy ->> 'policyVersion',
        'solverSource', p_policy #>> '{sourceArtifact,system}',
        'sourceChecksum', p_policy #>> '{sourceArtifact,sourceArtifactChecksum}'
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_training_grade_delivered_policy_v1(p_policy jsonb, p_question jsonb, p_answer_id text, p_difficulty text, p_rng jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_distribution jsonb := '{}'::jsonb;
  v_mapping jsonb := '{}'::jsonb;
  v_ordered_passthrough text[] := ARRAY[]::text[];
  v_ordered_raw text[] := ARRAY[]::text[];
  v_ordered_effective text[] := ARRAY[]::text[];
  v_selected_effective text[] := ARRAY[]::text[];
  v_ev_weighted jsonb := '{}'::jsonb;
  v_ev_max jsonb := '{}'::jsonb;
  v_ev_key text := CASE
    WHEN p_policy #>> '{chipEv,measuredByAction}' = 'true' THEN 'chipEv'
    WHEN p_policy #>> '{tournamentUtilityEv,measuredByAction}' = 'true' THEN 'tournamentUtilityEv'
    ELSE NULL
  END;
  v_ev_complete boolean := (
    p_policy #>> '{chipEv,measuredByAction}' = 'true'
    OR p_policy #>> '{tournamentUtilityEv,measuredByAction}' = 'true'
  );
  v_grouped_applied boolean := false;
  v_entry record;
  v_option jsonb;
  v_policy_action jsonb;
  v_option_ordinal bigint;
  v_raw_id text;
  v_family text;
  v_effective_id text;
  v_pct numeric;
  v_frequency numeric;
  v_raw_ev numeric;
  v_previous numeric;
  v_selected numeric;
  v_optimal numeric;
  v_optimal_action text;
  v_correct_effective text;
  v_nonzero integer;
  v_classification text;
  v_is_correct boolean;
  v_canonical_classification text;
  v_canonical_is_correct boolean;
  v_solver_verified boolean;
  v_selected_ev numeric;
  v_optimal_ev numeric;
  v_ev_loss numeric;
  v_rng_mode text;
  v_rng_roll integer;
  v_rng_target text;
  v_total numeric := 0;
  v_cumulative numeric := 0;
  v_previous_end integer := 0;
  v_range_end integer;
  v_range_start integer;
  v_id text;
BEGIN
  IF NOT public.fn_training_cache_policy_seal_is_valid(p_policy)
     OR jsonb_typeof(p_question) <> 'object'
     OR jsonb_typeof(p_question -> 'options') <> 'array'
     OR jsonb_typeof(p_policy -> 'actions') <> 'array'
     OR jsonb_typeof(p_policy -> 'distribution') <> 'object'
     OR p_difficulty NOT IN ('simple', 'grouped', 'exact')
     OR nullif(lower(btrim(p_answer_id)), '') IS NULL THEN
    RETURN jsonb_build_object('valid', false);
  END IF;

  FOR v_entry IN SELECT key, value FROM jsonb_each(p_policy -> 'distribution') LOOP
    v_raw_id := lower(v_entry.key);
    v_frequency := (v_entry.value #>> '{}')::numeric;
    SELECT option.value, option.ordinality
    INTO v_option, v_option_ordinal
    FROM jsonb_array_elements(p_question -> 'options') WITH ORDINALITY AS option(value, ordinality)
    WHERE lower(coalesce(option.value ->> 'id', option.value #>> '{}')) = v_raw_id
    LIMIT 1;
    IF NOT FOUND OR v_raw_id = ANY(v_ordered_raw) THEN
      RETURN jsonb_build_object('valid', false);
    END IF;
    SELECT action.value INTO v_policy_action
    FROM jsonb_array_elements(p_policy -> 'actions') AS action(value)
    WHERE lower(action.value ->> 'id') = v_raw_id
    LIMIT 1;
    IF NOT FOUND OR v_policy_action ->> 'legal' <> 'true' THEN
      RETURN jsonb_build_object('valid', false);
    END IF;
    v_ordered_raw := array_append(v_ordered_raw, v_raw_id);
    v_family := lower(coalesce(v_policy_action ->> 'family', 'other'));
    v_effective_id := v_raw_id;
    IF p_difficulty IN ('simple', 'grouped') AND v_family IN ('bet', 'raise') THEN
      IF jsonb_typeof(v_policy_action #> '{size,potFraction}') = 'number' THEN
        v_pct := (v_policy_action #>> '{size,potFraction}')::numeric * 100;
        v_effective_id := CASE
          WHEN v_pct <= 40 THEN 'grouped_small'
          WHEN v_pct <= 80 THEN 'grouped_medium'
          WHEN v_pct <= 100 THEN 'grouped_large'
          ELSE 'grouped_overbet'
        END;
      END IF;
    END IF;
    v_mapping := v_mapping || jsonb_build_object(v_raw_id, v_effective_id);
    v_previous := coalesce((v_distribution ->> v_effective_id)::numeric, 0);
    v_distribution := v_distribution
      || jsonb_build_object(v_effective_id, v_previous + v_frequency);
    IF v_ev_complete THEN
      IF v_ev_key IS NULL OR jsonb_typeof(p_policy #> ARRAY[v_ev_key, 'byAction', v_raw_id]) <> 'number' THEN
        v_ev_complete := false;
      ELSE
        v_raw_ev := (p_policy #>> ARRAY[v_ev_key, 'byAction', v_raw_id])::numeric;
        v_ev_weighted := v_ev_weighted || jsonb_build_object(
          v_effective_id,
          coalesce((v_ev_weighted ->> v_effective_id)::numeric, 0)
            + (v_raw_ev * v_frequency)
        );
        v_ev_max := v_ev_max || jsonb_build_object(
          v_effective_id,
          greatest(coalesce((v_ev_max ->> v_effective_id)::numeric, v_raw_ev), v_raw_ev)
        );
      END IF;
    END IF;
  END LOOP;

  SELECT array_agg(
    lower(coalesce(option.value ->> 'id', option.value #>> '{}'))
    ORDER BY option.ordinality
  )
  INTO v_ordered_raw
  FROM jsonb_array_elements(p_question -> 'options') WITH ORDINALITY AS option(value, ordinality)
  WHERE v_mapping ? lower(coalesce(option.value ->> 'id', option.value #>> '{}'));
  IF coalesce(cardinality(v_ordered_raw), 0)
       <> (SELECT count(*) FROM jsonb_object_keys(v_mapping)) THEN
    RETURN jsonb_build_object('valid', false);
  END IF;
  FOREACH v_raw_id IN ARRAY v_ordered_raw LOOP
    IF v_mapping ->> v_raw_id = v_raw_id THEN
      v_ordered_passthrough := array_append(v_ordered_passthrough, v_raw_id);
    END IF;
  END LOOP;

  -- applyDifficultyToQuestion deliberately falls back to the original exact
  -- options when grouping would provide fewer than the four-choice contract.
  IF p_difficulty IN ('simple', 'grouped')
     AND (SELECT count(*) FROM jsonb_object_keys(v_distribution)) < 4 THEN
    v_distribution := p_policy -> 'distribution';
    v_mapping := '{}'::jsonb;
    v_ev_weighted := '{}'::jsonb;
    v_ev_max := '{}'::jsonb;
    FOREACH v_raw_id IN ARRAY v_ordered_raw LOOP
      v_mapping := v_mapping || jsonb_build_object(v_raw_id, v_raw_id);
      IF v_ev_complete THEN
        v_raw_ev := (p_policy #>> ARRAY[v_ev_key, 'byAction', v_raw_id])::numeric;
        v_ev_weighted := v_ev_weighted || jsonb_build_object(
          v_raw_id, v_raw_ev * (v_distribution ->> v_raw_id)::numeric
        );
        v_ev_max := v_ev_max || jsonb_build_object(v_raw_id, v_raw_ev);
      END IF;
    END LOOP;
    v_ordered_effective := v_ordered_raw;
  ELSIF p_difficulty IN ('simple', 'grouped') THEN
    v_grouped_applied := true;
    v_ordered_effective := v_ordered_passthrough;
    FOREACH v_id IN ARRAY ARRAY['grouped_small','grouped_medium','grouped_large','grouped_overbet'] LOOP
      IF v_distribution ? v_id THEN
        v_ordered_effective := array_append(v_ordered_effective, v_id);
      END IF;
    END LOOP;
  ELSE
    v_ordered_effective := v_ordered_raw;
  END IF;

  v_correct_effective := v_mapping ->> lower(coalesce(p_question ->> 'correctAnswer', ''));

  -- enforceTrainingQuestionContract deterministically retains four options
  -- when a valid grouping produces more than the product's four-choice
  -- contract: the bucket containing the declared best action first, then the
  -- highest-frequency buckets, with the original simplified ordering as the
  -- stable tie-breaker. Reproduce that exact served subset in Postgres so an
  -- unserved fifth bucket cannot be persisted by a privileged caller.
  IF v_grouped_applied AND cardinality(v_ordered_effective) > 4 THEN
    SELECT array_agg(candidate.id ORDER BY candidate.ordinality)
    INTO v_selected_effective
    FROM (
      SELECT ordered.id, ordered.ordinality
      FROM unnest(v_ordered_effective) WITH ORDINALITY AS ordered(id, ordinality)
      ORDER BY
        (ordered.id = v_correct_effective) DESC,
        (v_distribution ->> ordered.id)::numeric DESC,
        ordered.ordinality ASC
      LIMIT 4
    ) AS candidate;
    v_ordered_effective := v_selected_effective;
    SELECT coalesce(jsonb_object_agg(entry.key, entry.value), '{}'::jsonb)
    INTO v_distribution
    FROM jsonb_each(v_distribution) AS entry(key, value)
    WHERE entry.key = ANY(v_ordered_effective);
    SELECT coalesce(jsonb_object_agg(entry.key, entry.value), '{}'::jsonb)
    INTO v_ev_weighted
    FROM jsonb_each(v_ev_weighted) AS entry(key, value)
    WHERE entry.key = ANY(v_ordered_effective);
    SELECT coalesce(jsonb_object_agg(entry.key, entry.value), '{}'::jsonb)
    INTO v_ev_max
    FROM jsonb_each(v_ev_max) AS entry(key, value)
    WHERE entry.key = ANY(v_ordered_effective);
  END IF;

  v_id := lower(btrim(p_answer_id));
  IF jsonb_typeof(v_distribution -> v_id) IS DISTINCT FROM 'number' THEN
    RETURN jsonb_build_object('valid', false);
  END IF;
  v_selected := (v_distribution ->> v_id)::numeric;
  IF v_grouped_applied THEN
    SELECT (v_distribution ->> ordered.id)::numeric, ordered.id
    INTO v_optimal, v_optimal_action
    FROM unnest(v_ordered_effective) WITH ORDINALITY AS ordered(id, ordinality)
    ORDER BY (v_distribution ->> ordered.id)::numeric DESC, ordered.ordinality ASC
    LIMIT 1;
  ELSE
    SELECT (entry.value #>> '{}')::numeric, entry.key
    INTO v_optimal, v_optimal_action
    FROM jsonb_each(v_distribution) AS entry(key, value)
    ORDER BY (entry.value #>> '{}')::numeric DESC, entry.key ASC
    LIMIT 1;
  END IF;
  SELECT count(*)::integer INTO v_nonzero
  FROM jsonb_each(v_distribution) AS entry(key, value)
  WHERE (entry.value #>> '{}')::numeric > 0;
  v_classification := CASE
    -- Grouped grading takes the same fallback path as
    -- gradeSolverDecision(): the bucket containing the canonical declared
    -- answer remains Best (or Correct only for a zero-frequency anomaly).
    WHEN v_grouped_applied AND v_id = v_correct_effective
      THEN CASE WHEN v_selected = 0 AND v_optimal > 0 THEN 'correct' ELSE 'best' END
    WHEN v_selected >= v_optimal - 0.000000001 THEN 'best'
    WHEN v_selected >= 0.20 THEN 'best'
    WHEN v_selected >= 0.05 THEN 'correct'
    WHEN v_selected >= 0.01 THEN 'inaccuracy'
    WHEN v_optimal >= 0.80 OR v_nonzero <= 1 THEN 'blunder'
    ELSE 'wrong'
  END;
  v_is_correct := v_classification IN ('best', 'correct');
  v_canonical_classification := v_classification;
  v_canonical_is_correct := v_is_correct;
  v_solver_verified := upper(p_policy ->> 'qualitySeal') IN (
    'SOLVER_EXACT', 'SOLVER_AGGREGATED',
    'SOLVER_DERIVED_RESPONSE', 'CHART_AUDITED'
  );

  IF v_ev_complete THEN
    v_selected_ev := CASE WHEN (v_distribution ->> v_id)::numeric > 0
      THEN (v_ev_weighted ->> v_id)::numeric / (v_distribution ->> v_id)::numeric
      ELSE (v_ev_max ->> v_id)::numeric END;
    IF v_grouped_applied THEN
      -- difficultyQuestionContract rounds each aggregate action EV to two
      -- decimals, then the grouped fallback compares with the most-frequent
      -- action rather than silently inventing a maximum-EV solver claim.
      v_selected_ev := round(v_selected_ev, 2);
      v_optimal_ev := CASE WHEN (v_distribution ->> v_optimal_action)::numeric > 0
        THEN round(
          (v_ev_weighted ->> v_optimal_action)::numeric
            / (v_distribution ->> v_optimal_action)::numeric,
          2
        )
        ELSE round((v_ev_max ->> v_optimal_action)::numeric, 2) END;
    ELSE
      SELECT max(CASE WHEN (v_distribution ->> ev.key)::numeric > 0
        THEN (v_ev_weighted ->> ev.key)::numeric / (v_distribution ->> ev.key)::numeric
        ELSE (v_ev_max ->> ev.key)::numeric END)
      INTO v_optimal_ev
      FROM jsonb_each(v_distribution) AS ev(key, value);
    END IF;
    v_ev_loss := greatest(0, v_optimal_ev - v_selected_ev);
  END IF;

  IF p_rng IS NOT NULL AND jsonb_typeof(p_rng) <> 'null' THEN
    IF jsonb_typeof(p_rng) <> 'object'
       OR lower(coalesce(p_rng ->> 'mode', '')) NOT IN ('low', 'high')
       OR jsonb_typeof(p_rng -> 'roll') <> 'number'
       OR trunc((p_rng ->> 'roll')::numeric) <> (p_rng ->> 'roll')::numeric
       OR (p_rng ->> 'roll')::integer NOT BETWEEN 1 AND 100 THEN
      RETURN jsonb_build_object('valid', false);
    END IF;
    v_rng_mode := lower(p_rng ->> 'mode');
    v_rng_roll := (p_rng ->> 'roll')::integer;
    SELECT sum((entry.value #>> '{}')::numeric) INTO v_total
    FROM jsonb_each(v_distribution) AS entry(key, value)
    WHERE (entry.value #>> '{}')::numeric > 0;
    IF coalesce(v_total, 0) <= 0 THEN RETURN jsonb_build_object('valid', false); END IF;
    FOREACH v_effective_id IN ARRAY v_ordered_effective LOOP
      v_frequency := coalesce((v_distribution ->> v_effective_id)::numeric, 0);
      IF v_frequency <= 0 THEN CONTINUE; END IF;
      v_cumulative := v_cumulative + v_frequency;
      v_range_end := CASE
        WHEN v_cumulative >= v_total THEN 100
        ELSE greatest(v_previous_end, least(100, round(v_cumulative / v_total * 100)::integer))
      END;
      v_range_start := v_previous_end + 1;
      IF v_rng_mode = 'high' THEN
        IF v_rng_roll BETWEEN 101 - v_range_end AND 101 - v_range_start THEN
          v_rng_target := v_effective_id;
        END IF;
      ELSIF v_rng_roll BETWEEN v_range_start AND v_range_end THEN
        v_rng_target := v_effective_id;
      END IF;
      v_previous_end := v_range_end;
    END LOOP;
    IF v_rng_target IS NULL THEN RETURN jsonb_build_object('valid', false); END IF;
    v_is_correct := v_id = v_rng_target;
    v_classification := CASE WHEN v_is_correct THEN 'best' ELSE 'wrong' END;
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'classification', v_classification,
    'isCorrect', v_is_correct,
    'canonicalClassification', v_canonical_classification,
    'canonicalIsCorrect', v_canonical_is_correct,
    'solverVerified', v_solver_verified,
    'selectedFrequency', round(v_selected * 100, 2),
    'optimalFrequency', round(v_optimal * 100, 2),
    'optimalAction', v_optimal_action,
    'evLossMeasured', v_ev_complete,
    'evLoss', CASE WHEN v_ev_complete THEN round(v_ev_loss, 3) ELSE NULL END,
    'policyVersion', p_policy ->> 'policyVersion',
    'solverSource', p_policy #>> '{sourceArtifact,system}',
    'sourceChecksum', p_policy #>> '{sourceArtifact,sourceArtifactChecksum}',
    'rngTargetAction', v_rng_target
  );
END;
$function$;
