-- =============================================================================
-- 20261216164100_training_cache_drift_audit_fast_sweep_and_timeout.sql
-- =============================================================================
-- TIER:        2
-- AUTHOR:      Antigravity (OpenClawFleetLongSilence event 456741, Dec 13-16
--              2026: /api/cron/training-cache-drift-audit silent 4,765+ min
--              after 7 consecutive PostgREST 8s statement timeouts)
-- AFFECTS:     public.fn_training_cache_run_drift_audit(date)
-- IRREVERSIBLE: no (replaceable PL/pgSQL function; zero data mutation)
--
-- WHY:
--   1. fn_training_cache_run_drift_audit(date) had no explicit function-level
--      statement_timeout, inheriting PostgREST service_role's 8 s timeout even
--      though pages/api/cron/training-cache-drift-audit.js sets maxDuration=30.
--   2. The active/fallback summary count scanned the entire 85,481-row heap
--      unfiltered (`FROM public.training_question_cache`) instead of filtering
--      `WHERE quality_status IN ('active', 'active_fallback')` onto the partial
--      active indexes.
--   3. Combined with the three covering/partial indexes in 20261216164000,
--      dirty_candidates, solved_spots_gold checksum verification, and the
--      26-hour + inspected counter sweep execute as index-only/index scans
--      while keeping all existing row caps (2400 / 1200 / 1500) intact.
-- =============================================================================

BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';

-- ─── 1. PRE-FLIGHT: verify installed body before replacing ──────────────────
DO $pre$
DECLARE
  v_md5 text := md5(pg_get_functiondef(
    'public.fn_training_cache_run_drift_audit(date)'::regprocedure));
BEGIN
  IF v_md5 IS DISTINCT FROM 'bf97dfb1850ab3783a18e8df82842fec' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_training_cache_run_drift_audit changed since it was read (got %); re-read the installed body before replacing it', v_md5
      USING ERRCODE = '55000';
  END IF;
END $pre$;

-- ─── 2. THE CHANGE ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.fn_training_cache_run_drift_audit(
    p_run_date date DEFAULT (now() AT TIME ZONE 'utc')::date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
SET statement_timeout = '25s'
AS $$
DECLARE
    v_started timestamptz := clock_timestamp();
    v_recent_cutoff timestamptz := now() - interval '26 hours';
    -- ROW CAPS (2026-12-06, incident 46645774; hardened 2026-12-16, event 456741).
    -- One call finishes well inside 8 s warm and carries a 25 s function-level
    -- statement_timeout (strictly below the route's 30 s maxDuration) so cold
    -- buffer reads never trip PostgREST's 8 s default timeout.
    v_inspection_cap constant integer := 2400;
    v_dirty_cap constant integer := 1200;
    v_recent_counter_cap constant integer := 1500;
    v_audited_qids text[] := ARRAY[]::text[];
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

    -- BOUNDED INSPECTION. Dirty rows first (hits partial index
    -- training_question_cache_dirty_pending_idx), then the least recently
    -- audited clean rows fill the rest of the cap. Every inspected row is
    -- stamped contract_audited_at, so the rotation always moves on.
    WITH dirty_candidates AS MATERIALIZED (
        SELECT c.id
        FROM public.training_question_cache c
        WHERE c.quality_status IN ('active', 'active_fallback')
          AND (
              c.contract_audited_at IS NULL
              OR c.contract_stamped_at > c.contract_audited_at
          )
        ORDER BY c.contract_audited_at NULLS FIRST, c.id
        LIMIT v_dirty_cap
    ), rotation_candidates AS MATERIALIZED (
        SELECT c.id
        FROM public.training_question_cache c
        WHERE c.quality_status IN ('active', 'active_fallback')
          AND c.contract_audited_at IS NOT NULL
          AND c.contract_stamped_at <= c.contract_audited_at
        ORDER BY c.contract_audited_at, c.id
        LIMIT greatest(
            v_inspection_cap - (SELECT count(*) FROM dirty_candidates), 0
        )
    ), candidate_ids AS MATERIALIZED (
        SELECT id FROM dirty_candidates
        UNION ALL
        SELECT id FROM rotation_candidates
    ), inspected AS MATERIALIZED (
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
        FROM candidate_ids ci
        JOIN public.training_question_cache c ON c.id = ci.id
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
        count(*) FILTER (WHERE lineage_gap)::integer,
        coalesce(array_agg(question_id), ARRAY[]::text[])
    INTO
        v_inspected, v_content_drift, v_policy_drift,
        v_classification_drift, v_source_drift,
        v_chart_source_missing, v_lineage_gaps,
        v_audited_qids
    FROM inspected
    CROSS JOIN (SELECT count(*) FROM marked) AS force_marked
    CROSS JOIN (SELECT count(*) FROM audited) AS force_audited;

    v_quarantined := v_quarantined
        + public.fn_training_cache_quarantine_invalid();

    -- BOUNDED COUNTER SWEEP. Reconcile the rows inspected above plus the
    -- rows touched in the last 26 hours; index-only scan via
    -- training_question_events_question_counters_cover_idx eliminates the
    -- 220 MB random heap fetch storm.
    WITH recent_events AS MATERIALIZED (
        SELECT e.question_id, max(e.occurred_at) AS last_at
        FROM public.training_question_events e
        WHERE e.occurred_at >= v_recent_cutoff
        GROUP BY e.question_id
    ), recent_due AS MATERIALIZED (
        SELECT q.question_id
        FROM (
            SELECT c.question_id, r.last_at AS touched_at, 0 AS priority
            FROM recent_events r
            JOIN public.training_question_cache c
              ON c.question_id = r.question_id
            WHERE c.quality_status IN ('active', 'active_fallback')
            UNION ALL
            SELECT c.question_id, c.contract_stamped_at, 1
            FROM public.training_question_cache c
            WHERE c.quality_status IN ('active', 'active_fallback')
              AND c.contract_stamped_at >= v_recent_cutoff
        ) q
        ORDER BY q.priority, q.touched_at DESC
        LIMIT v_recent_counter_cap
    ), due AS MATERIALIZED (
        SELECT c.question_id
        FROM public.training_question_cache c
        WHERE c.question_id = ANY(v_audited_qids)
          AND c.quality_status IN ('active', 'active_fallback')
        UNION
        SELECT r.question_id FROM recent_due r
    ), expected AS MATERIALIZED (
        SELECT
            d.question_id,
            count(e.question_id) FILTER (WHERE e.event_type = 'served')::bigint AS served,
            count(e.question_id) FILTER (WHERE e.event_type = 'answered')::bigint AS answered,
            count(e.question_id) FILTER (
                WHERE e.event_type = 'answered' AND e.is_correct
            )::bigint AS correct,
            count(e.question_id) FILTER (WHERE e.event_type = 'completed')::bigint AS completed,
            max(e.occurred_at) FILTER (WHERE e.event_type = 'served') AS last_served,
            max(e.occurred_at) FILTER (WHERE e.event_type = 'answered') AS last_answered,
            max(e.occurred_at) FILTER (WHERE e.event_type = 'completed') AS last_completed
        FROM due d
        LEFT JOIN public.training_question_events e ON e.question_id = d.question_id
        GROUP BY d.question_id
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

    -- Filter onto active/active_fallback so Postgres can use index-only scans
    -- instead of a full heap scan of all retired/quarantined/active JSONB rows.
    SELECT count(*) FILTER (WHERE quality_status = 'active'),
           count(*) FILTER (WHERE quality_status = 'active_fallback')
    INTO v_active, v_fallback
    FROM public.training_question_cache
    WHERE quality_status IN ('active', 'active_fallback');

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
        'inspectionRowCap', v_inspection_cap,
        'inspectionRotation', 'dirty_first_then_least_recently_audited',
        'recentCounterRowCap', v_recent_counter_cap,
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

-- ─── 3. POST-APPLY ASSERTIONS ───────────────────────────────────────────────
DO $post$
DECLARE
  v_def text := pg_get_functiondef(
    'public.fn_training_cache_run_drift_audit(date)'::regprocedure);
  v_cfg text[];
BEGIN
  SELECT proconfig INTO v_cfg
  FROM pg_proc
  WHERE oid = 'public.fn_training_cache_run_drift_audit(date)'::regprocedure;
  IF NOT (v_cfg @> ARRAY['statement_timeout=25s']) THEN
    RAISE EXCEPTION 'post-apply verify failed: missing statement_timeout=25s on fn_training_cache_run_drift_audit (got %)', v_cfg;
  END IF;
  IF position('dirty_candidates' IN v_def) = 0
     OR position('rotation_candidates' IN v_def) = 0
     OR position('LIMIT v_dirty_cap' IN v_def) = 0
     OR position('LIMIT v_recent_counter_cap' IN v_def) = 0
     OR position('v_inspection_cap constant integer := 2400' IN v_def) = 0
     OR position('WHERE quality_status IN (''active'', ''active_fallback'')' IN v_def) = 0 THEN
    RAISE EXCEPTION 'post-apply verify failed: fn_training_cache_run_drift_audit missing cap or active filter';
  END IF;
  IF position('OR c.source_classification IN' IN v_def) > 0 THEN
    RAISE EXCEPTION 'post-apply verify failed: whole-table solver clause returned';
  END IF;
END $post$;

-- ─── 4. BUDGET PROBE: prove one real run completes well inside 8 s, unwound ─
DO $probe$
DECLARE
  v_r jsonb;
  v_t timestamptz := clock_timestamp();
BEGIN
  SET LOCAL statement_timeout = '8s';
  v_r := public.fn_training_cache_run_drift_audit((now() AT TIME ZONE 'utc')::date);
  IF v_r IS NULL
     OR v_r ->> 'status' NOT IN ('healthy', 'warning', 'critical')
     OR coalesce((v_r #>> '{metrics,rowsInspected}')::integer, 999999) > 2400 THEN
    RAISE EXCEPTION 'probe expected a bounded audit result (<= 2400 rows), got %', v_r
      USING ERRCODE = '55000';
  END IF;
  IF clock_timestamp() - v_t > interval '6 seconds' THEN
    RAISE EXCEPTION 'probe: the audit took %, too close to the 8 s warm budget', clock_timestamp() - v_t
      USING ERRCODE = '55000';
  END IF;
  RAISE EXCEPTION 'probe-unwind';
EXCEPTION WHEN raise_exception THEN
  IF SQLERRM <> 'probe-unwind' THEN RAISE; END IF;
END $probe$;

COMMIT;
