-- ═══════════════════════════════════════════════════════════════════════
-- 20261206190500_training_cache_soft_quarantine_and_fast_drift_audit.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Antigravity (Lane C hardening following incident 46645774-29cb-405b-8907-da5177f6c17c,
--              scope /api/cron/training-cache-drift-audit)
-- AFFECTS:     public.training_question_cache (quality_status check + recent index),
--              public.training_question_events (occurred_at index),
--              public.fn_training_cache_quarantine_invalid,
--              public.fn_training_cache_run_drift_audit
-- IRREVERSIBLE: no
--
-- WHY:
--   1. fn_training_cache_quarantine_invalid() previously hard-deleted every
--      quarantined/drifted row from public.training_question_cache, even when
--      immutable delivery/answer receipts existed in public.training_question_events.
--      Soft-deactivating rows with event receipts (quality_status = 'retired')
--      preserves counter mirrors and policy lineage natively in place while
--      still excluding them from serving and archiving their snapshot in
--      public.training_question_cache_quarantine. Zero-event invalid rows are
--      still hard-deleted to avoid table bloat.
--   2. fn_training_cache_run_drift_audit() previously checked counter drift
--      only on dirty rows and 1/32 rotating shard per day, so counter drift on
--      a non-dirty row could wait up to 32 days to be detected. Adding a
--      bounded 26-hour recent-activity sweep (rows with events in
--      training_question_events.occurred_at >= now() - interval '26 hours' or
--      training_question_cache.contract_stamped_at >= now() - interval '26 hours')
--      catches fresh drift within a single daily cycle while remaining well
--      within PostgREST's 8-second statement budget.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '10s';

DO $pre$
BEGIN
  IF to_regclass('public.training_question_cache') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.training_question_cache does not exist';
  END IF;
  IF to_regclass('public.training_question_events') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.training_question_events does not exist';
  END IF;
  IF to_regclass('public.training_question_cache_quarantine') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.training_question_cache_quarantine does not exist';
  END IF;
END $pre$;

ALTER TABLE public.training_question_cache
    DROP CONSTRAINT IF EXISTS training_question_cache_quality_status_check;

ALTER TABLE public.training_question_cache
    ADD CONSTRAINT training_question_cache_quality_status_check
    CHECK (quality_status = ANY (ARRAY[
        'active'::text,
        'active_fallback'::text,
        'quarantined'::text,
        'drifted'::text,
        'retired'::text
    ]));

CREATE INDEX IF NOT EXISTS training_question_events_occurred_at_idx
    ON public.training_question_events (occurred_at DESC, question_id);

CREATE INDEX IF NOT EXISTS training_question_cache_recent_stamped_idx
    ON public.training_question_cache (contract_stamped_at DESC)
    WHERE (quality_status = ANY (ARRAY['active'::text, 'active_fallback'::text]));

CREATE OR REPLACE FUNCTION public.fn_training_cache_quarantine_invalid()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
    v_soft_retired integer := 0;
    v_deleted integer := 0;
BEGIN
    -- A BULK QUARANTINE NEVER STALLS THE DRIFT AUDIT (2026-11-30, incident
    -- 997045a4) AND ROWS WITH IMMUTABLE EVENT RECEIPTS ARE SOFT-RETIRED
    -- RATHER THAN HARD-DELETED (2026-12-06, incident 46645774).
    -- Each call processes at most 200 held rows (well inside PostgREST's 8 s
    -- budget). Every held row is snapshotted into training_question_cache_quarantine.
    -- Rows that already have receipts in training_question_events are transitioned
    -- to quality_status = 'retired' (out of serving, counters & lineage preserved);
    -- zero-event invalid rows are hard-deleted.
    WITH batch AS MATERIALIZED (
        SELECT c.id
        FROM public.training_question_cache c
        WHERE c.quality_status IN ('quarantined', 'drifted')
        ORDER BY c.id
        LIMIT 200
    ), moved AS MATERIALIZED (
        INSERT INTO public.training_question_cache_quarantine (
            original_id, question_id, game_id, source_classification,
            quarantine_reason, original_row, quarantined_at
        )
        SELECT
            c.id,
            c.question_id,
            c.game_id,
            c.source_classification,
            CASE WHEN c.quality_status = 'drifted' THEN 'source_or_cache_drift'
                ELSE public.fn_training_cache_quarantine_reason(
                    c.source_classification, c.question_data, c.canonical_policy
                ) END,
            to_jsonb(c),
            now()
        FROM public.training_question_cache c
        JOIN batch b ON b.id = c.id
        ON CONFLICT (original_id) DO UPDATE
        SET quarantine_reason = EXCLUDED.quarantine_reason,
            original_row = EXCLUDED.original_row,
            quarantined_at = EXCLUDED.quarantined_at
        RETURNING original_id
    ), soft_retired AS (
        UPDATE public.training_question_cache c
        SET quality_status = 'retired'
        FROM moved m
        WHERE c.id = m.original_id
          AND EXISTS (
              SELECT 1
              FROM public.training_question_events e
              WHERE e.question_id = c.question_id
          )
        RETURNING c.id
    ), deleted AS (
        DELETE FROM public.training_question_cache c
        USING moved m
        WHERE c.id = m.original_id
          AND NOT EXISTS (
              SELECT 1
              FROM public.training_question_events e
              WHERE e.question_id = c.question_id
          )
        RETURNING c.id
    )
    SELECT
        (SELECT count(*)::integer FROM soft_retired),
        (SELECT count(*)::integer FROM deleted)
    INTO v_soft_retired, v_deleted;

    RETURN coalesce(v_soft_retired, 0) + coalesce(v_deleted, 0);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_training_cache_run_drift_audit(
    p_run_date date DEFAULT (now() AT TIME ZONE 'utc')::date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
    v_started timestamptz := clock_timestamp();
    v_recent_cutoff timestamptz := now() - interval '26 hours';
    v_shard smallint := mod((p_run_date - DATE '2000-01-01')::integer, 32)::smallint;
    v_storage_shard smallint := mod(v_shard, 16)::smallint;
    v_shard_half smallint := (v_shard / 16)::smallint;
    v_inspected integer := 0;
    v_counter_inspected integer := 0;
    v_content_drift integer := 0;
    v_policy_drift integer := 0;
    v_classification_drift integer := 0;
    v_source_drift integer := 0;
    v_chart_source_missing integer := 0;
    v_lineage_gaps integer := 0;
    v_counter_drift integer := 0;
    v_counter_repaired integer := 0;
    v_quarantined integer := 0;
    v_active integer := 0;
    v_fallback integer := 0;
    v_status text;
    v_metrics jsonb;
    v_findings jsonb := '[]'::jsonb;
    v_result jsonb;
BEGIN
    IF p_run_date IS NULL THEN
        RAISE EXCEPTION 'training_cache_audit_run_date_required';
    END IF;

    -- Process previously held rows first (bounded batch; rows with event
    -- receipts are soft-retired rather than hard-deleted).
    v_quarantined := public.fn_training_cache_quarantine_invalid();

    WITH inspected AS MATERIALIZED (
        SELECT
            c.id,
            c.question_id,
            (
                c.contract_audited_at IS NULL
                OR c.contract_stamped_at > c.contract_audited_at
            ) AS is_dirty,
            c.content_checksum
                <> encode(extensions.digest(c.question_data::text, 'sha256'), 'hex')
                AS content_drift,
            c.policy_checksum
                <> encode(extensions.digest(c.canonical_policy::text, 'sha256'), 'hex')
                AS policy_drift,
            c.source_classification
                <> public.fn_training_cache_attested_classification(
                    c.question_kind, c.question_data, c.canonical_policy
                ) AS classification_drift,
            c.source_classification IN (
                'SOLVER_EXACT', 'SOLVER_AGGREGATED', 'SOLVER_DERIVED_RESPONSE'
            ) AND (
                c.source_checksum IS NULL
                OR c.scenario_hash IS NULL
                OR NOT EXISTS (
                    SELECT 1 FROM public.solved_spots_gold s
                    WHERE s.scenario_hash = c.scenario_hash
                      AND s.source_artifact_checksum = c.source_checksum
                )
            ) AS source_drift,
            c.source_classification = 'CHART_AUDITED'
            AND (
                c.canonical_policy #>> '{sourceArtifact,system}'
                    <> 'memory_charts_gold'
                OR NOT EXISTS (
                    SELECT 1 FROM public.memory_charts_gold m
                    WHERE m.chart_id::text
                        = c.canonical_policy #>> '{sourceArtifact,artifactId}'
                )
            ) AS chart_source_missing,
            (
                c.canonical_policy IS NULL
                OR c.policy_version IS NULL
                OR c.generator_version IS NULL
                OR c.source_created_at IS NULL
                OR jsonb_typeof(c.lineage) IS DISTINCT FROM 'object'
                OR c.lineage ->> 'contractVersion'
                    IS DISTINCT FROM 'smarter-poker.training-cache-lineage.v1'
                OR c.lineage ->> 'sourceClassification'
                    IS DISTINCT FROM c.source_classification
                OR c.question_data -> 'solverPolicy'
                    IS DISTINCT FROM c.canonical_policy
                OR c.question_data ->> 'sourceClassification'
                    IS DISTINCT FROM c.source_classification
                OR c.question_data ->> 'dataQuality'
                    IS DISTINCT FROM c.source_classification
                OR c.policy_version
                    IS DISTINCT FROM c.canonical_policy ->> 'policyVersion'
                OR c.exact_node IS DISTINCT FROM c.canonical_policy -> 'node'
                OR c.public_action_history
                    IS DISTINCT FROM c.canonical_policy #> '{key,publicActionHistory}'
                OR c.canonical_policy ->> 'contractVersion'
                    IS DISTINCT FROM 'smarter-poker.solver-policy.v1'
                OR jsonb_typeof(c.canonical_policy -> 'actions') IS DISTINCT FROM 'array'
                OR CASE
                    WHEN jsonb_typeof(c.canonical_policy -> 'actions') = 'array'
                    THEN jsonb_array_length(c.canonical_policy -> 'actions') < 1
                    ELSE true
                END
                OR jsonb_typeof(c.canonical_policy -> 'distribution')
                    IS DISTINCT FROM 'object'
                OR NOT coalesce(
                    c.canonical_policy -> 'distribution'
                    ? lower(coalesce(c.question_data ->> 'correctAnswer', '')),
                    false
                )
                OR (
                    c.source_classification = 'SOLVER_EXACT'
                    AND (
                        c.scenario_hash IS NULL
                        OR c.exact_node IS NULL
                        OR c.public_action_history #>> '{complete}' <> 'true'
                        OR c.solver_version IS NULL
                        OR c.solver_binary_checksum IS NULL
                        OR c.manifest_checksum IS NULL
                        OR c.source_checksum IS NULL
                        OR c.pipeline_commit IS NULL
                        OR c.machine_id IS NULL
                    )
                )
            ) AS lineage_gap
        FROM public.training_question_cache c
        WHERE c.quality_status IN ('active', 'active_fallback')
          AND (
              c.contract_audited_at IS NULL
              OR c.contract_stamped_at > c.contract_audited_at
              OR c.contract_audited_at >= v_started
              OR (
                  c.audit_shard = v_storage_shard
                  AND mod(
                      get_byte(decode(md5(c.question_id), 'hex'), 1),
                      2
                  ) = v_shard_half
              )
              OR c.source_classification IN (
                  'SOLVER_EXACT', 'SOLVER_AGGREGATED',
                  'SOLVER_DERIVED_RESPONSE', 'CHART_AUDITED'
              )
          )
    ), marked AS (
        UPDATE public.training_question_cache c
        SET quality_status = 'drifted'
        FROM inspected i
        WHERE c.id = i.id
          AND (
              i.content_drift OR i.policy_drift OR i.classification_drift
              OR i.source_drift OR i.chart_source_missing OR i.lineage_gap
          )
        RETURNING c.id
    ), audited AS (
        UPDATE public.training_question_cache c
        SET contract_audited_at = clock_timestamp()
        FROM inspected i
        WHERE c.id = i.id
          AND i.is_dirty
          AND NOT (
              i.content_drift OR i.policy_drift OR i.classification_drift
              OR i.source_drift OR i.chart_source_missing OR i.lineage_gap
          )
        RETURNING c.id
    )
    SELECT
        count(*)::integer,
        count(*) FILTER (WHERE content_drift)::integer,
        count(*) FILTER (WHERE policy_drift)::integer,
        count(*) FILTER (WHERE classification_drift)::integer,
        count(*) FILTER (WHERE source_drift)::integer,
        count(*) FILTER (WHERE chart_source_missing)::integer,
        count(*) FILTER (WHERE lineage_gap)::integer
    INTO
        v_inspected, v_content_drift, v_policy_drift,
        v_classification_drift, v_source_drift,
        v_chart_source_missing, v_lineage_gaps
    FROM inspected
    CROSS JOIN (SELECT count(*) FROM marked) AS force_marked
    CROSS JOIN (SELECT count(*) FROM audited) AS force_audited;

    v_quarantined := v_quarantined
        + public.fn_training_cache_quarantine_invalid();

    -- Fast counter-drift sweep: always inspect today's rotating shard, dirty
    -- rows, AND every active/fallback row with events or cache stamps in the
    -- last 26 hours so counter drift is caught within 1 daily cycle instead
    -- of waiting up to 32 shards.
    WITH recent_events AS MATERIALIZED (
        SELECT DISTINCT e.question_id
        FROM public.training_question_events e
        WHERE e.occurred_at >= v_recent_cutoff
    ), due AS MATERIALIZED (
        SELECT c.question_id
        FROM public.training_question_cache c
        WHERE c.quality_status IN ('active', 'active_fallback')
          AND (
              c.contract_audited_at IS NULL
              OR c.contract_stamped_at > c.contract_audited_at
              OR c.contract_audited_at >= v_started
              OR c.contract_stamped_at >= v_recent_cutoff
              OR c.question_id IN (SELECT r.question_id FROM recent_events r)
              OR (
                  c.audit_shard = v_storage_shard
                  AND mod(
                      get_byte(decode(md5(c.question_id), 'hex'), 1),
                      2
                  ) = v_shard_half
              )
          )
    ), expected AS MATERIALIZED (
        SELECT
            c.question_id,
            count(e.id) FILTER (WHERE e.event_type = 'served')::bigint AS served,
            count(e.id) FILTER (WHERE e.event_type = 'answered')::bigint AS answered,
            count(e.id) FILTER (
                WHERE e.event_type = 'answered' AND e.is_correct
            )::bigint AS correct,
            count(e.id) FILTER (WHERE e.event_type = 'completed')::bigint AS completed,
            max(e.occurred_at) FILTER (WHERE e.event_type = 'served') AS last_served,
            max(e.occurred_at) FILTER (WHERE e.event_type = 'answered') AS last_answered,
            max(e.occurred_at) FILTER (WHERE e.event_type = 'completed') AS last_completed
        FROM due d
        JOIN public.training_question_cache c USING (question_id)
        LEFT JOIN public.training_question_events e ON e.question_id = c.question_id
        GROUP BY c.question_id
    ), drift AS MATERIALIZED (
        SELECT c.question_id
        FROM public.training_question_cache c
        JOIN expected x USING (question_id)
        WHERE (c.served_count, c.answered_count, c.correct_count, c.completed_count)
            IS DISTINCT FROM (x.served, x.answered, x.correct, x.completed)
    ), repaired AS (
        UPDATE public.training_question_cache c
        SET served_count = x.served,
            answered_count = x.answered,
            correct_count = x.correct,
            completed_count = x.completed,
            times_used = least(2147483647, x.served)::integer,
            last_served_at = x.last_served,
            last_answered_at = x.last_answered,
            last_completed_at = x.last_completed
        FROM expected x
        WHERE x.question_id = c.question_id
          AND EXISTS (
              SELECT 1 FROM drift d WHERE d.question_id = c.question_id
          )
        RETURNING c.id
    )
    SELECT
        (SELECT count(*)::integer FROM due),
        (SELECT count(*)::integer FROM drift),
        (SELECT count(*)::integer FROM repaired)
    INTO v_counter_inspected, v_counter_drift, v_counter_repaired;

    SELECT count(*) FILTER (WHERE quality_status = 'active'),
           count(*) FILTER (WHERE quality_status = 'active_fallback')
    INTO v_active, v_fallback
    FROM public.training_question_cache;

    IF v_content_drift + v_policy_drift + v_classification_drift + v_source_drift
       + v_chart_source_missing + v_lineage_gaps > 0 THEN
        v_status := 'critical';
    ELSIF v_counter_drift > 0 OR v_quarantined > 0 THEN
        v_status := 'warning';
    ELSE
        v_status := 'healthy';
    END IF;

    v_metrics := jsonb_build_object(
        'activeRows', v_active,
        'fallbackRows', v_fallback,
        'rowsInspected', v_inspected,
        'auditShard', v_shard,
        'auditShardCount', 32,
        'recentCounterWindowHours', 26,
        'contentDriftRows', v_content_drift,
        'policyDriftRows', v_policy_drift,
        'classificationDriftRows', v_classification_drift,
        'sourceDriftRows', v_source_drift,
        'missingChartSourceRows', v_chart_source_missing,
        'lineageGapRows', v_lineage_gaps,
        'counterRowsInspected', v_counter_inspected,
        'counterDriftRows', v_counter_drift,
        'counterRowsRepaired', v_counter_repaired,
        'rowsQuarantined', v_quarantined
    );
    IF v_content_drift > 0 THEN
        v_findings := v_findings || jsonb_build_array(jsonb_build_object(
            'severity', 'critical', 'code', 'content_checksum_drift',
            'count', v_content_drift
        ));
    END IF;
    IF v_policy_drift > 0 THEN
        v_findings := v_findings || jsonb_build_array(jsonb_build_object(
            'severity', 'critical', 'code', 'policy_checksum_drift',
            'count', v_policy_drift
        ));
    END IF;
    IF v_classification_drift > 0 THEN
        v_findings := v_findings || jsonb_build_array(jsonb_build_object(
            'severity', 'critical', 'code', 'classification_drift',
            'count', v_classification_drift
        ));
    END IF;
    IF v_source_drift + v_chart_source_missing > 0 THEN
        v_findings := v_findings || jsonb_build_array(jsonb_build_object(
            'severity', 'critical', 'code', 'source_artifact_drift',
            'count', v_source_drift + v_chart_source_missing
        ));
    END IF;
    IF v_lineage_gaps > 0 THEN
        v_findings := v_findings || jsonb_build_array(jsonb_build_object(
            'severity', 'critical', 'code', 'lineage_incomplete',
            'count', v_lineage_gaps
        ));
    END IF;
    IF v_counter_drift > 0 THEN
        v_findings := v_findings || jsonb_build_array(jsonb_build_object(
            'severity', 'warning', 'code', 'counter_reconciled',
            'count', v_counter_drift
        ));
    END IF;

    INSERT INTO public.training_cache_audit_runs (
        run_date, status, metrics, findings, run_count, started_at, completed_at
    ) VALUES (
        p_run_date, v_status, v_metrics, v_findings, 1, v_started, clock_timestamp()
    )
    ON CONFLICT (run_date) DO UPDATE
    SET status = EXCLUDED.status,
        metrics = EXCLUDED.metrics,
        findings = EXCLUDED.findings,
        run_count = public.training_cache_audit_runs.run_count + 1,
        started_at = EXCLUDED.started_at,
        completed_at = EXCLUDED.completed_at
    RETURNING jsonb_build_object(
        'runDate', run_date,
        'status', status,
        'metrics', metrics,
        'findings', findings,
        'runCount', run_count,
        'startedAt', started_at,
        'completedAt', completed_at
    ) INTO v_result;
    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_training_cache_run_drift_audit(date)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_training_cache_run_drift_audit(date)
    TO service_role;

DO $post$
DECLARE
  v_qdef text := pg_get_functiondef('public.fn_training_cache_quarantine_invalid()'::regprocedure);
  v_adef text := pg_get_functiondef('public.fn_training_cache_run_drift_audit(date)'::regprocedure);
BEGIN
  IF position('LIMIT 200' IN v_qdef) = 0
     OR position('quality_status = ''retired''' IN v_qdef) = 0
     OR position('training_question_events' IN v_qdef) = 0 THEN
    RAISE EXCEPTION 'post-apply verify failed: fn_training_cache_quarantine_invalid missing soft-retire or batch bound';
  END IF;
  IF position('recent_events' IN v_adef) = 0
     OR position('26 hours' IN v_adef) = 0 THEN
    RAISE EXCEPTION 'post-apply verify failed: fn_training_cache_run_drift_audit missing 26-hour fast counter sweep';
  END IF;
END $post$;

COMMIT;
