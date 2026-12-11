-- ═══════════════════════════════════════════════════════════════════════
-- 20261206170000_training_cache_stamp_hydrates_event_counters.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Antigravity (reliability incident 46645774-29cb-405b-8907-da5177f6c17c,
--              scope /api/cron/training-cache-drift-audit)
-- AFFECTS:     fn_training_cache_stamp_row, fn_training_record_answer_cache_event_v1,
--              public.training_question_cache (49 drifted counter mirrors)
-- IRREVERSIBLE: no
--
-- WHY:
--   On 2026-11-30 fn_training_cache_quarantine_invalid deleted unbacked
--   curated_* rows from public.training_question_cache while their immutable
--   delivery/answer receipts remained in public.training_question_events.
--   When players later opened those games (2026-12-02..05), batch-preload /
--   get-question regenerated the same deterministic question_id and INSERTed
--   a fresh row with served_count = 0. Because fn_training_cache_stamp_row()
--   never hydrated counter mirrors from training_question_events on INSERT
--   (nor preserved OLD.* counters on content/policy UPDATE), every re-inserted
--   row immediately drifted from training_question_events (49/49 drifted rows
--   on 2026-12-06 had multi-policy-checksum history from prior quarantine).
--   In addition, fn_training_record_answer_cache_event_v1's snapshot-recovery
--   branch inserted an 'answered' event directly without incrementing the
--   active cache row when a newer policy_checksum had replaced the original.
--   fn_training_cache_run_drift_audit repaired 1-3 dirty rows per run and
--   returned status='warning' -> HTTP 503 -> OpenClawOperationalAlert.
--
-- HOW:
--   1. fn_training_cache_stamp_row() hydrates all 8 counter/timestamp mirrors
--      from public.training_question_events on INSERT (indexed by question_id),
--      and preserves OLD.* counter/timestamp mirrors on content/policy UPDATE.
--   2. fn_training_record_answer_cache_event_v1() increments answered_count,
--      correct_count and last_answered_at on the active cache row when the
--      snapshot-recovery branch inserts a new 'answered' event.
--   3. One-time reconciliation of the 49 currently drifted rows (~310 ms).
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '10s';

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_training_cache_stamp_row()'::regprocedure))
     IS DISTINCT FROM '76bb2c3fb4ba60df7777c3be2798e81d' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_training_cache_stamp_row changed since it was read';
  END IF;
  IF md5(pg_get_functiondef('public.fn_training_record_answer_cache_event_v1(public.training_answers)'::regprocedure))
     IS DISTINCT FROM '8a145fcbcf1910084ee77780b5575737' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_training_record_answer_cache_event_v1 changed since it was read';
  END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_stamp_row()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_policy jsonb;
    v_source jsonb;
    v_provenance jsonb;
    v_scenario jsonb;
    v_classification text;
    v_served bigint;
    v_answered bigint;
    v_correct bigint;
    v_completed bigint;
    v_last_served timestamptz;
    v_last_answered timestamptz;
    v_last_completed timestamptz;
BEGIN
    NEW.question_data := coalesce(NEW.question_data, '{}'::jsonb);
    NEW.question_data := jsonb_set(
        NEW.question_data, '{id}', to_jsonb(NEW.question_id), true
    );
    NEW.question_kind := coalesce(nullif(NEW.question_kind, ''), NEW.engine_type);
    v_policy := coalesce(
        CASE WHEN jsonb_typeof(NEW.canonical_policy) = 'object' THEN NEW.canonical_policy END,
        CASE WHEN jsonb_typeof(NEW.question_data -> 'solverPolicy') = 'object'
            THEN NEW.question_data -> 'solverPolicy' END
    );
    NEW.canonical_policy := v_policy;
    IF jsonb_typeof(v_policy) = 'object' THEN
        -- canonical_policy is the database grading authority. Keep the embedded
        -- response envelope byte-identical so APIs cannot serve one policy
        -- while counters and answers bind to another.
        NEW.question_data := jsonb_set(
            NEW.question_data, '{solverPolicy}', v_policy, true
        );
    END IF;
    v_source := coalesce(v_policy -> 'sourceArtifact', '{}'::jsonb);
    v_provenance := coalesce(NEW.question_data -> 'solverProvenance', '{}'::jsonb);
    v_scenario := coalesce(NEW.question_data -> 'scenario', '{}'::jsonb);

    v_classification := public.fn_training_cache_derive_classification(
        NEW.question_kind, NEW.question_data, v_policy
    );
    NEW.source_classification := v_classification;
    NEW.question_data := jsonb_set(
        jsonb_set(NEW.question_data, '{sourceClassification}', to_jsonb(v_classification), true),
        '{dataQuality}', to_jsonb(v_classification), true
    );

    NEW.scenario_hash := coalesce(
        nullif(v_source ->> 'scenarioHash', ''),
        nullif(v_provenance ->> 'scenarioHash', ''),
        nullif(v_scenario ->> 'scenarioHash', ''),
        nullif(NEW.question_data ->> 'scenarioHash', '')
    );
    NEW.exact_node := CASE WHEN jsonb_typeof(v_policy -> 'node') = 'object'
        THEN v_policy -> 'node' END;
    NEW.public_action_history := CASE
        WHEN jsonb_typeof(v_policy #> '{key,publicActionHistory}') = 'object'
            THEN v_policy #> '{key,publicActionHistory}'
        ELSE NULL
    END;
    NEW.policy_version := nullif(v_policy ->> 'policyVersion', '');
    NEW.solver_version := coalesce(
        nullif(v_source ->> 'solverVersion', ''),
        nullif(v_provenance ->> 'solverVersion', ''),
        NULL
    );
    NEW.solver_binary_checksum := coalesce(
        nullif(v_source ->> 'solverBinaryChecksum', ''),
        nullif(v_provenance ->> 'solverBinaryChecksum', ''),
        NULL
    );
    NEW.manifest_version := coalesce(
        nullif(v_source ->> 'manifestVersion', ''),
        nullif(v_provenance ->> 'manifestVersion', ''),
        NULL
    );
    NEW.manifest_checksum := coalesce(
        nullif(v_source ->> 'manifestChecksum', ''),
        nullif(v_provenance ->> 'manifestChecksum', ''),
        NULL
    );
    NEW.source_checksum := coalesce(
        nullif(v_source ->> 'sourceArtifactChecksum', ''),
        nullif(v_provenance ->> 'sourceArtifactChecksum', ''),
        NULL
    );
    NEW.pipeline_commit := coalesce(
        nullif(v_source ->> 'pipelineCommit', ''),
        nullif(v_provenance ->> 'pipelineCommit', ''),
        NULL
    );
    NEW.machine_id := coalesce(
        nullif(v_source ->> 'machineId', ''),
        nullif(v_provenance ->> 'machineId', ''),
        NULL
    );
    NEW.source_created_at := coalesce(NEW.source_created_at, NEW.generated_at, now());
    NEW.source_audited_at := coalesce(
        public.fn_training_cache_try_timestamptz(v_source ->> 'auditedAt'),
        public.fn_training_cache_try_timestamptz(v_provenance ->> 'auditedAt'),
        NULL
    );
    NEW.generator_version := coalesce(
        nullif(NEW.question_data ->> 'generatorVersion', ''),
        nullif(NEW.question_data ->> 'engineVersion', ''),
        NEW.generator_version,
        'training-cache-contract.1:' || lower(v_classification)
    );
    NEW.lineage := jsonb_strip_nulls(jsonb_build_object(
        'contractVersion', 'smarter-poker.training-cache-lineage.v1',
        'sourceClassification', v_classification,
        'policyVersion', NEW.policy_version,
        'scenarioHash', NEW.scenario_hash,
        'exactNode', NEW.exact_node,
        'publicActionHistory', NEW.public_action_history,
        'sourceArtifact', v_source,
        'sourceCreatedAt', NEW.source_created_at,
        'sourceAuditedAt', NEW.source_audited_at,
        'generatorVersion', NEW.generator_version
    ));
    NEW.content_checksum := encode(extensions.digest(NEW.question_data::text, 'sha256'), 'hex');
    NEW.policy_checksum := CASE
        WHEN jsonb_typeof(NEW.canonical_policy) = 'object'
            THEN encode(extensions.digest(NEW.canonical_policy::text, 'sha256'), 'hex')
        ELSE NULL
    END;
    -- HYDRATE / PRESERVE EVENT-DERIVED COUNTERS (2026-12-06, incident 46645774):
    -- Re-inserting a previously quarantined deterministic question_id must
    -- inherit its immutable event counts from training_question_events, and a
    -- content/policy UPDATE must never reset existing event-derived counters.
    IF TG_OP = 'INSERT' THEN
        SELECT
            count(*) FILTER (WHERE e.event_type = 'served')::bigint,
            count(*) FILTER (WHERE e.event_type = 'answered')::bigint,
            count(*) FILTER (WHERE e.event_type = 'answered' AND e.is_correct)::bigint,
            count(*) FILTER (WHERE e.event_type = 'completed')::bigint,
            max(e.occurred_at) FILTER (WHERE e.event_type = 'served'),
            max(e.occurred_at) FILTER (WHERE e.event_type = 'answered'),
            max(e.occurred_at) FILTER (WHERE e.event_type = 'completed')
        INTO
            v_served, v_answered, v_correct, v_completed,
            v_last_served, v_last_answered, v_last_completed
        FROM public.training_question_events e
        WHERE e.question_id = NEW.question_id;

        IF coalesce(v_served, 0) + coalesce(v_answered, 0) + coalesce(v_completed, 0) > 0 THEN
            NEW.served_count := v_served;
            NEW.answered_count := v_answered;
            NEW.correct_count := v_correct;
            NEW.completed_count := v_completed;
            NEW.times_used := least(2147483647, v_served)::integer;
            NEW.last_served_at := v_last_served;
            NEW.last_answered_at := v_last_answered;
            NEW.last_completed_at := v_last_completed;
        ELSIF NEW.served_count = 0 AND coalesce(NEW.times_used, 0) > 0 THEN
            NEW.served_count := NEW.times_used;
        END IF;
    ELSIF TG_OP = 'UPDATE' THEN
        NEW.served_count := OLD.served_count;
        NEW.answered_count := OLD.answered_count;
        NEW.correct_count := OLD.correct_count;
        NEW.completed_count := OLD.completed_count;
        NEW.times_used := OLD.times_used;
        NEW.last_served_at := OLD.last_served_at;
        NEW.last_answered_at := OLD.last_answered_at;
        NEW.last_completed_at := OLD.last_completed_at;
    END IF;
    NEW.quality_status := CASE
        WHEN public.fn_training_cache_row_is_valid(
            v_classification, NEW.question_data, v_policy, NEW.scenario_hash,
            NEW.exact_node, NEW.public_action_history, NEW.policy_version,
            NEW.solver_version, NEW.solver_binary_checksum, NEW.manifest_checksum,
            NEW.source_checksum, NEW.pipeline_commit, NEW.machine_id
        ) THEN CASE WHEN v_classification = 'LEGACY_UNVERIFIED'
            THEN 'active_fallback' ELSE 'active' END
        ELSE 'quarantined'
    END;
    RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_training_record_answer_cache_event_v1(p_answer public.training_answers)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_cache public.training_question_cache%ROWTYPE;
  v_snapshot public.training_question_snapshots%ROWTYPE;
  v_attempt public.training_attempts%ROWTYPE;
  v_delivery public.training_question_events%ROWTYPE;
  v_checksum text := lower(nullif(p_answer.evidence_metadata ->> 'policyChecksum', ''));
  v_policy jsonb;
  v_source_classification text;
  v_policy_version text;
  v_grade jsonb;
  v_expected_verified boolean;
  v_expected_ev_measured boolean;
  v_snapshot_recovery boolean := false;
  v_existing public.training_question_events%ROWTYPE;
  v_event_key text := 'training-answer:' || p_answer.id::text;
  v_event_metadata jsonb;
  v_delivery_key text;
  v_difficulty text;
  v_rng jsonb;
BEGIN
  IF v_checksum !~ '^[0-9a-f]{64}$' THEN
    RAISE EXCEPTION 'training_answer_missing_policy_checksum';
  END IF;

  SELECT * INTO v_cache
  FROM public.training_question_cache c
  WHERE c.question_id = p_answer.question_id
    AND c.quality_status IN ('active', 'active_fallback');

  IF p_answer.attempt_id IS NULL THEN
    IF v_cache.id IS NULL THEN
      RAISE EXCEPTION 'training_answer_question_not_active';
    END IF;
    IF v_cache.policy_checksum <> v_checksum THEN
      RAISE EXCEPTION 'training_answer_stale_policy';
    END IF;
    v_policy := v_cache.canonical_policy;
    v_source_classification := v_cache.source_classification;
    v_policy_version := v_cache.policy_version;
  ELSE
    IF p_answer.hand_ordinal IS NULL
       OR p_answer.decision_ordinal IS NULL
       OR p_answer.snapshot_key IS NULL THEN
      RAISE EXCEPTION 'training_answer_immutable_snapshot_mismatch';
    END IF;
    SELECT * INTO v_attempt
    FROM public.training_attempts attempt
    WHERE attempt.id = p_answer.attempt_id
      AND attempt.user_id = p_answer.user_id
      AND attempt.game_id = p_answer.game_id
      AND attempt.level = p_answer.level;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'training_answer_attempt_mismatch';
    END IF;

    SELECT * INTO v_snapshot
    FROM public.training_question_snapshots s
    WHERE s.snapshot_key = p_answer.snapshot_key
      AND s.game_id = p_answer.game_id
      AND s.level = p_answer.level
      AND (
        s.source_question_id = p_answer.question_id
        OR s.question_data ->> 'id' = p_answer.question_id
      );
    IF NOT FOUND THEN
      RAISE EXCEPTION 'training_answer_immutable_snapshot_mismatch';
    END IF;

    v_policy := v_snapshot.question_data -> 'solverPolicy';
    v_source_classification := coalesce(
      nullif(v_snapshot.question_data ->> 'sourceClassification', ''),
      nullif(v_snapshot.question_data ->> 'dataQuality', '')
    );
    v_policy_version := v_policy ->> 'policyVersion';
    IF jsonb_typeof(v_policy) <> 'object'
       OR encode(extensions.digest(v_policy::text, 'sha256'), 'hex') <> v_checksum THEN
      RAISE EXCEPTION 'training_answer_immutable_policy_mismatch';
    END IF;

    v_delivery_key := 'training-attempt:' || p_answer.attempt_id::text
      || ':hand:' || p_answer.hand_ordinal::text
      || ':decision:' || p_answer.decision_ordinal::text;
    SELECT * INTO v_delivery
    FROM public.training_question_events delivered
    WHERE delivered.event_type = 'served'
      AND delivered.event_key = v_delivery_key
      AND delivered.question_id = p_answer.question_id
      AND delivered.user_id = p_answer.user_id
      AND delivered.policy_checksum = v_checksum
      AND delivered.metadata ->> 'attemptId' = p_answer.attempt_id::text
      AND delivered.metadata ->> 'handOrdinal' = p_answer.hand_ordinal::text
      AND delivered.metadata ->> 'decisionOrdinal' = p_answer.decision_ordinal::text
      AND delivered.metadata ->> 'snapshotKey' = p_answer.snapshot_key
      AND (
        NOT (to_jsonb(delivered) ? 'binding_status')
        OR to_jsonb(delivered) ->> 'binding_status' = 'CHECKSUM_BOUND'
      );
    IF NOT FOUND THEN
      RAISE EXCEPTION 'training_answer_immutable_delivery_mismatch';
    END IF;
    v_difficulty := v_attempt.difficulty;
    IF coalesce(p_answer.evidence_metadata ->> 'difficultyMode', '') <> v_difficulty
       OR (
         v_delivery.metadata ? 'difficultyMode'
         AND v_delivery.metadata ->> 'difficultyMode' <> v_difficulty
       ) THEN
      RAISE EXCEPTION 'training_answer_difficulty_mismatch';
    END IF;
    IF jsonb_typeof(p_answer.evidence_metadata -> 'rng') = 'object' THEN
      IF p_answer.evidence_metadata ->> 'gradeMode' <> 'rng-adherence'
         OR lower(coalesce(p_answer.evidence_metadata #>> '{rng,mode}', '')) NOT IN ('low', 'high')
         OR jsonb_typeof(p_answer.evidence_metadata #> '{rng,roll}') <> 'number'
         OR jsonb_typeof(v_delivery.metadata -> 'rngRolls') <> 'object'
         OR jsonb_typeof(v_delivery.metadata #> ARRAY['rngRolls', lower(p_answer.evidence_metadata #>> '{rng,mode}')]) <> 'number'
         OR (p_answer.evidence_metadata #>> '{rng,roll}')::numeric
              <> (v_delivery.metadata #>> ARRAY['rngRolls', lower(p_answer.evidence_metadata #>> '{rng,mode}')])::numeric THEN
        RAISE EXCEPTION 'training_answer_rng_authority_mismatch';
      END IF;
      v_rng := jsonb_build_object(
        'mode', lower(p_answer.evidence_metadata #>> '{rng,mode}'),
        'roll', (v_delivery.metadata #>> ARRAY['rngRolls', lower(p_answer.evidence_metadata #>> '{rng,mode}')])::integer
      );
    ELSIF p_answer.evidence_metadata ->> 'gradeMode' IS DISTINCT FROM 'solver-decision' THEN
      RAISE EXCEPTION 'training_answer_rng_authority_mismatch';
    END IF;
    v_snapshot_recovery := v_cache.id IS NULL OR v_cache.policy_checksum <> v_checksum;
  END IF;

  v_grade := CASE WHEN p_answer.attempt_id IS NULL
    THEN public.fn_training_cache_grade(v_policy, p_answer.answer_id)
    ELSE public.fn_training_grade_delivered_policy_v1(
      v_policy, v_snapshot.question_data, p_answer.answer_id, v_difficulty, v_rng
    ) END;
  IF coalesce((v_grade ->> 'valid')::boolean, false) = false THEN
    RAISE EXCEPTION 'training_answer_not_in_canonical_policy';
  END IF;
  v_expected_verified := (v_grade ->> 'solverVerified')::boolean;
  v_expected_ev_measured := (v_grade ->> 'evLossMeasured')::boolean;
  IF v_rng IS NOT NULL AND NOT v_expected_verified THEN
    RAISE EXCEPTION 'training_answer_rng_requires_verified_solver';
  END IF;

  IF p_answer.is_correct IS DISTINCT FROM (v_grade ->> 'isCorrect')::boolean
     OR lower(coalesce(p_answer.classification, '')) <> v_grade ->> 'classification'
     OR p_answer.solver_verified IS DISTINCT FROM v_expected_verified THEN
    RAISE EXCEPTION 'training_answer_grade_mismatch';
  END IF;
  IF v_expected_verified THEN
    IF p_answer.selected_frequency IS NULL OR p_answer.optimal_frequency IS NULL
       OR abs(p_answer.selected_frequency - (v_grade ->> 'selectedFrequency')::numeric) > 0.000001
       OR abs(p_answer.optimal_frequency - (v_grade ->> 'optimalFrequency')::numeric) > 0.000001
       OR coalesce(p_answer.solver_source, '') <> coalesce(v_grade ->> 'solverSource', '') THEN
      RAISE EXCEPTION 'training_answer_solver_evidence_mismatch';
    END IF;
  ELSIF p_answer.selected_frequency IS NOT NULL
     OR p_answer.optimal_frequency IS NOT NULL
     OR p_answer.solver_source IS NOT NULL THEN
    RAISE EXCEPTION 'training_answer_fallback_claims_solver_evidence';
  END IF;
  IF p_answer.ev_loss_measured IS DISTINCT FROM v_expected_ev_measured
     OR (v_expected_ev_measured AND (
          p_answer.ev_loss IS NULL
          OR abs(p_answer.ev_loss - (v_grade ->> 'evLoss')::numeric) > 0.000001
     ))
     OR (NOT v_expected_ev_measured AND coalesce(p_answer.ev_loss, 0) <> 0) THEN
    RAISE EXCEPTION 'training_answer_ev_evidence_mismatch';
  END IF;
  IF coalesce(p_answer.evidence_metadata ->> 'policyVersion', '')
          <> coalesce(v_policy_version, '')
     OR coalesce(p_answer.evidence_metadata ->> 'dataQuality', '')
          <> coalesce(v_source_classification, '')
     OR (
          v_expected_verified
          AND coalesce(p_answer.evidence_metadata ->> 'sourceChecksum', '')
              <> coalesce(v_grade ->> 'sourceChecksum', '')
     ) THEN
    RAISE EXCEPTION 'training_answer_lineage_mismatch';
  END IF;
  IF p_answer.attempt_id IS NOT NULL AND (
       coalesce(p_answer.evidence_metadata ->> 'canonicalSolverClassification', '')
         <> coalesce(v_grade ->> 'canonicalClassification', '')
       OR jsonb_typeof(p_answer.evidence_metadata -> 'canonicalSolverIsCorrect') <> 'boolean'
       OR (p_answer.evidence_metadata ->> 'canonicalSolverIsCorrect')::boolean
         IS DISTINCT FROM (v_grade ->> 'canonicalIsCorrect')::boolean
       OR (
         v_rng IS NOT NULL
         AND coalesce(p_answer.evidence_metadata #>> '{rng,targetActionId}', '')
           <> coalesce(v_grade ->> 'rngTargetAction', '')
       )
     ) THEN
    RAISE EXCEPTION 'training_answer_attempt_grade_metadata_mismatch';
  END IF;

  v_event_metadata := jsonb_strip_nulls(jsonb_build_object(
    'answerId', p_answer.id,
    'selectedAnswer', p_answer.answer_id,
    'submissionId', p_answer.submission_id,
    'classification', v_grade ->> 'classification',
    'solverVerified', v_expected_verified,
    'selectedFrequency', v_grade -> 'selectedFrequency',
    'optimalFrequency', v_grade -> 'optimalFrequency',
    'evLossMeasured', v_expected_ev_measured,
    'evLoss', v_grade -> 'evLoss',
    'policyChecksum', v_checksum
  ));
  IF p_answer.attempt_id IS NOT NULL THEN
    v_event_metadata := v_event_metadata || jsonb_strip_nulls(jsonb_build_object(
      'gradeMode', CASE WHEN v_rng IS NULL THEN 'solver-decision' ELSE 'rng-adherence' END,
      'difficultyMode', v_difficulty,
      'canonicalSolverClassification', v_grade ->> 'canonicalClassification',
      'canonicalSolverIsCorrect', (v_grade ->> 'canonicalIsCorrect')::boolean,
      'rng', CASE WHEN v_rng IS NULL THEN NULL ELSE v_rng || jsonb_build_object(
        'targetActionId', v_grade ->> 'rngTargetAction'
      ) END
    ));
  END IF;
  IF v_snapshot_recovery THEN
    v_event_metadata := v_event_metadata || jsonb_build_object(
      'immutableSnapshotRecovery', true,
      'snapshotKey', p_answer.snapshot_key,
      'attemptId', p_answer.attempt_id,
      'handOrdinal', p_answer.hand_ordinal,
      'decisionOrdinal', p_answer.decision_ordinal
    );
  END IF;

  SELECT * INTO v_existing
  FROM public.training_question_events e
  WHERE e.event_type = 'answered' AND e.event_key = v_event_key;
  IF FOUND THEN
    IF v_existing.question_id <> p_answer.question_id
       OR v_existing.user_id IS DISTINCT FROM p_answer.user_id
       OR v_existing.is_correct IS DISTINCT FROM (v_grade ->> 'isCorrect')::boolean
       OR v_existing.policy_checksum <> v_checksum
       OR (
         to_jsonb(v_existing) ? 'binding_status'
         AND to_jsonb(v_existing) ->> 'binding_status' <> 'CHECKSUM_BOUND'
       )
       OR v_existing.metadata IS DISTINCT FROM v_event_metadata THEN
      RAISE EXCEPTION 'training_cache_event_binding_mismatch';
    END IF;
    RETURN;
  END IF;

  IF NOT v_snapshot_recovery THEN
    PERFORM public.fn_training_cache_record_event(
      'answered', v_event_key, p_answer.question_id, p_answer.user_id,
      (v_grade ->> 'isCorrect')::boolean, v_event_metadata,
      coalesce(p_answer.answered_at, now()), v_checksum
    );
    RETURN;
  END IF;

  INSERT INTO public.training_question_events (
    event_type, event_key, question_id, user_id, is_correct,
    policy_checksum, metadata, occurred_at
  ) VALUES (
    'answered', v_event_key, p_answer.question_id, p_answer.user_id,
    (v_grade ->> 'isCorrect')::boolean, v_checksum, v_event_metadata,
    coalesce(p_answer.answered_at, now())
  ) ON CONFLICT (event_type, event_key) DO NOTHING;
  IF NOT FOUND THEN
    SELECT * INTO v_existing FROM public.training_question_events e
    WHERE e.event_type = 'answered' AND e.event_key = v_event_key;
    IF NOT FOUND OR v_existing.question_id <> p_answer.question_id
       OR v_existing.user_id IS DISTINCT FROM p_answer.user_id
       OR v_existing.is_correct IS DISTINCT FROM (v_grade ->> 'isCorrect')::boolean
       OR v_existing.policy_checksum <> v_checksum
       OR (
         to_jsonb(v_existing) ? 'binding_status'
         AND to_jsonb(v_existing) ->> 'binding_status' <> 'CHECKSUM_BOUND'
       )
       OR v_existing.metadata IS DISTINCT FROM v_event_metadata THEN
      RAISE EXCEPTION 'training_cache_event_binding_mismatch';
    END IF;
  ELSIF v_cache.id IS NOT NULL THEN
    -- Keep the active cache row's answer counter mirrors synchronized even
    -- when the immutable snapshot was graded under an earlier policy_checksum.
    UPDATE public.training_question_cache c
    SET answered_count = coalesce(c.answered_count, 0) + 1,
        correct_count = coalesce(c.correct_count, 0)
          + CASE WHEN (v_grade ->> 'isCorrect')::boolean THEN 1 ELSE 0 END,
        last_answered_at = greatest(
          coalesce(c.last_answered_at, '-infinity'::timestamptz),
          coalesce(p_answer.answered_at, now())
        )
    WHERE c.id = v_cache.id;
  END IF;
  RETURN;
END;
$function$;

-- Reconcile existing counter mirrors that drifted before this trigger fix
-- (~49 previously quarantined rows; measured ~310 ms on production).
WITH event_totals AS MATERIALIZED (
    SELECT
        e.question_id,
        count(*) FILTER (WHERE e.event_type = 'served')::bigint AS served,
        count(*) FILTER (WHERE e.event_type = 'answered')::bigint AS answered,
        count(*) FILTER (WHERE e.event_type = 'answered' AND e.is_correct)::bigint AS correct,
        count(*) FILTER (WHERE e.event_type = 'completed')::bigint AS completed,
        max(e.occurred_at) FILTER (WHERE e.event_type = 'served') AS last_served,
        max(e.occurred_at) FILTER (WHERE e.event_type = 'answered') AS last_answered,
        max(e.occurred_at) FILTER (WHERE e.event_type = 'completed') AS last_completed
    FROM public.training_question_events e
    GROUP BY e.question_id
)
UPDATE public.training_question_cache c
SET served_count = x.served,
    answered_count = x.answered,
    correct_count = x.correct,
    completed_count = x.completed,
    times_used = least(2147483647, x.served)::integer,
    last_served_at = x.last_served,
    last_answered_at = x.last_answered,
    last_completed_at = x.last_completed
FROM event_totals x
WHERE c.question_id = x.question_id
  AND (c.served_count, c.answered_count, c.correct_count, c.completed_count)
      IS DISTINCT FROM (x.served, x.answered, x.correct, x.completed);

COMMIT;
