-- ═══════════════════════════════════════════════════════════════════════
-- 20261207005800_training_cache_stamp_hydrates_on_reactivation.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Antigravity (forensic audit fix — World Hub crash triage
--              & training cache reactivation hardening)
-- AFFECTS:     public.fn_training_cache_stamp_row()
-- IRREVERSIBLE: no
--
-- WHY:
--   When a training_question_cache row is soft-retired (quality_status =
--   'retired') by fn_training_cache_quarantine_invalid(), an in-flight player
--   hand can still finish via snapshot-recovery in
--   fn_training_record_answer_cache_event_v1(). Because v_cache only looks up
--   rows with quality_status IN ('active', 'active_fallback'), that answer
--   appends an immutable 'answered' event to public.training_question_events
--   without incrementing the retired cache row's counters.
--   When batch-preload / get-question later re-upserts (ON CONFLICT DO UPDATE)
--   that question_id, fn_training_cache_stamp_row() ran with TG_OP = 'UPDATE'
--   and blindly copied OLD.* counters instead of re-hydrating from
--   public.training_question_events, immediately introducing counter drift on
--   the newly reactivated row.
--
-- HOW:
--   Extend the hydration branch in public.fn_training_cache_stamp_row() from:
--     IF TG_OP = 'INSERT' THEN
--   to:
--     IF TG_OP = 'INSERT'
--        OR (TG_OP = 'UPDATE' AND OLD.quality_status NOT IN ('active', 'active_fallback')) THEN
--   while preserving OLD.* counters if a non-active row has zero events, and
--   preserving all existing behavior from 20261206170000 and 20261206203317.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '10s';

DO $pre$
DECLARE
  v_md5 text := md5(pg_get_functiondef('public.fn_training_cache_stamp_row()'::regprocedure));
BEGIN
  IF v_md5 IS DISTINCT FROM 'a577fdad3d9af2bd0ddce7c1d2de65cf' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_training_cache_stamp_row changed since it was read (got %)', v_md5
      USING ERRCODE = '55000';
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
    -- HYDRATE / PRESERVE EVENT-DERIVED COUNTERS (2026-12-06..07):
    -- Re-inserting a deterministic question_id OR reactivating a non-active
    -- row (e.g. 'retired' -> 'active' via ON CONFLICT DO UPDATE after an
    -- in-flight snapshot-recovery answer landed while retired) must hydrate
    -- its immutable event counts from training_question_events. An active
    -- content/policy UPDATE preserves OLD.* counters.
    IF TG_OP = 'INSERT'
       OR (TG_OP = 'UPDATE' AND OLD.quality_status NOT IN ('active', 'active_fallback')) THEN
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
        ELSIF TG_OP = 'UPDATE' THEN
            NEW.served_count := OLD.served_count;
            NEW.answered_count := OLD.answered_count;
            NEW.correct_count := OLD.correct_count;
            NEW.completed_count := OLD.completed_count;
            NEW.times_used := OLD.times_used;
            NEW.last_served_at := OLD.last_served_at;
            NEW.last_answered_at := OLD.last_answered_at;
            NEW.last_completed_at := OLD.last_completed_at;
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

COMMIT;
