-- =============================================================================
-- Smarter.Poker Trivia — Wave K Server-Side RPCs
-- 100% additive CREATE FUNCTION definitions (zero CREATE OR REPLACE, zero DDL
-- on live tables) with explicit service_role enforcement and locked search_path.
-- =============================================================================

-- 1. O(1) Community Split Reader backed by trivia_question_stats_rollup
CREATE FUNCTION public.trivia_question_community_split_v2(p_question_ids uuid[])
RETURNS TABLE(
    question_id uuid,
    total_answers integer,
    correct_pct numeric,
    human_answers integer,
    human_correct_pct numeric,
    option_pcts jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    RETURN QUERY
    SELECT
        r.question_id,
        r.total_answers,
        ROUND((r.correct_answers::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1) AS correct_pct,
        r.human_answers,
        CASE
            WHEN r.human_answers > 0 THEN ROUND((r.human_correct_answers::numeric / NULLIF(r.human_answers, 0)) * 100.0, 1)
            ELSE NULL
        END AS human_correct_pct,
        CASE
            WHEN jsonb_typeof(q.options) = 'array' AND jsonb_array_length(q.options) <= 2 THEN
                jsonb_build_array(
                    ROUND((r.c0::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1),
                    ROUND((r.c1::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1)
                )
            WHEN jsonb_typeof(q.options) = 'array' AND jsonb_array_length(q.options) = 3 THEN
                jsonb_build_array(
                    ROUND((r.c0::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1),
                    ROUND((r.c1::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1),
                    ROUND((r.c2::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1)
                )
            ELSE
                jsonb_build_array(
                    ROUND((r.c0::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1),
                    ROUND((r.c1::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1),
                    ROUND((r.c2::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1),
                    ROUND((r.c3::numeric / NULLIF(r.total_answers, 0)) * 100.0, 1)
                )
        END AS option_pcts
    FROM public.trivia_question_stats_rollup r
    JOIN public.trivia_questions q ON q.id = r.question_id
    WHERE r.question_id = ANY(COALESCE(p_question_ids, ARRAY[]::uuid[]))
      AND r.total_answers >= 25;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_question_community_split_v2(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_question_community_split_v2(uuid[]) TO service_role;

-- 2. Single-Query Targeted Study Leak Drill RPC
CREATE FUNCTION public.trivia_study_leak_drill_v1(
    p_user_id uuid,
    p_category text DEFAULT NULL,
    p_count integer DEFAULT 10
)
RETURNS TABLE(
    id uuid,
    category text,
    subcategory text,
    difficulty text,
    question text,
    options jsonb,
    correct_index integer,
    explanation text,
    source text,
    srs_box smallint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_count integer := LEAST(GREATEST(COALESCE(p_count, 10), 1), 25);
    v_cat text := NULLIF(btrim(COALESCE(p_category, '')), '');
    v_now timestamptz := now();
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'user_required' USING ERRCODE = '22023';
    END IF;

    RETURN QUERY
    WITH mastered AS (
        SELECT s.question_id
        FROM public.trivia_user_study_srs s
        WHERE s.user_id = p_user_id
          AND s.box >= 5
          AND s.due_at > v_now
    ),
    due_cards AS (
        SELECT
            q.id,
            q.category,
            q.subcategory,
            q.difficulty,
            q.question,
            q.options,
            q.correct_index,
            q.explanation,
            'srs_due'::text AS source,
            s.box AS srs_box,
            1 AS prio,
            s.due_at AS sort_ts
        FROM public.trivia_user_study_srs s
        JOIN public.trivia_eligible_questions_serving_v1 sv ON sv.id = s.question_id
        JOIN public.trivia_questions q ON q.id = s.question_id
        WHERE s.user_id = p_user_id
          AND s.box < 5
          AND (s.box <= 1 OR s.due_at <= v_now)
          AND (v_cat IS NULL OR q.category = v_cat)
          AND jsonb_typeof(q.options) = 'array'
          AND q.correct_index >= 0
          AND q.correct_index < jsonb_array_length(q.options)
        ORDER BY s.box ASC, s.due_at ASC
        LIMIT v_count
    ),
    fill_cards AS (
        SELECT
            q.id,
            q.category,
            q.subcategory,
            q.difficulty,
            q.question,
            q.options,
            q.correct_index,
            q.explanation,
            CASE WHEN v_cat IS NOT NULL AND q.category = v_cat THEN 'category_fill' ELSE 'serving_fill' END::text AS source,
            1::smallint AS srs_box,
            CASE WHEN v_cat IS NOT NULL AND q.category = v_cat THEN 2 ELSE 3 END AS prio,
            v_now AS sort_ts
        FROM public.trivia_eligible_questions_serving_v1 sv
        JOIN public.trivia_questions q ON q.id = sv.id
        WHERE NOT EXISTS (SELECT 1 FROM due_cards d WHERE d.id = q.id)
          AND NOT EXISTS (SELECT 1 FROM mastered m WHERE m.question_id = q.id)
          AND (v_cat IS NULL OR q.category = v_cat)
          AND jsonb_typeof(q.options) = 'array'
          AND q.correct_index >= 0
          AND q.correct_index < jsonb_array_length(q.options)
        ORDER BY md5(q.id::text || p_user_id::text || to_char(v_now, 'YYYY-MM-DD-HH24'))
        LIMIT v_count
    ),
    combined AS (
        SELECT * FROM due_cards
        UNION ALL
        SELECT * FROM fill_cards
    )
    SELECT
        c.id,
        c.category,
        c.subcategory,
        c.difficulty,
        c.question,
        c.options,
        c.correct_index,
        c.explanation,
        c.source,
        c.srs_box
    FROM combined c
    ORDER BY c.prio ASC, c.sort_ts ASC
    LIMIT v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_study_leak_drill_v1(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_study_leak_drill_v1(uuid, text, integer) TO service_role;

-- 3. First-Party RUM SLO Summary RPC (for /admin/trivia-operations)
CREATE FUNCTION public.trivia_rum_slo_summary_v1(p_days integer DEFAULT 7)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_days integer := LEAST(GREATEST(COALESCE(p_days, 7), 1), 30);
    v_since timestamptz := now() - make_interval(days => v_days);
    v_result jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    WITH agg AS (
        SELECT
            s.surface,
            COUNT(*)::integer AS samples,
            ROUND(percentile_cont(0.75) WITHIN GROUP (ORDER BY s.lcp_ms) FILTER (WHERE s.lcp_ms IS NOT NULL))::integer AS p75_lcp_ms,
            ROUND(percentile_cont(0.75) WITHIN GROUP (ORDER BY s.inp_ms) FILTER (WHERE s.inp_ms IS NOT NULL))::integer AS p75_inp_ms,
            ROUND((percentile_cont(0.75) WITHIN GROUP (ORDER BY s.cls) FILTER (WHERE s.cls IS NOT NULL))::numeric, 4) AS p75_cls,
            ROUND(percentile_cont(0.95) WITHIN GROUP (ORDER BY s.api_p95_ms) FILTER (WHERE s.api_p95_ms IS NOT NULL))::integer AS p95_api_ms,
            SUM(s.api_error_count)::integer AS api_errors,
            MAX(s.created_at) AS last_seen_at
        FROM public.trivia_rum_samples s
        WHERE s.created_at >= v_since
        GROUP BY s.surface
    )
    SELECT jsonb_build_object(
        'days', v_days,
        'since', v_since,
        'totalSamples', COALESCE((SELECT SUM(samples)::integer FROM agg), 0),
        'surfaces', COALESCE(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'surface', a.surface,
                    'samples', a.samples,
                    'p75LcpMs', a.p75_lcp_ms,
                    'p75InpMs', a.p75_inp_ms,
                    'p75Cls', a.p75_cls,
                    'p95ApiMs', a.p95_api_ms,
                    'apiErrors', a.api_errors,
                    'lastSeenAt', a.last_seen_at,
                    'lcpBudgetOk', (a.p75_lcp_ms IS NULL OR a.p75_lcp_ms <= 2500),
                    'inpBudgetOk', (a.p75_inp_ms IS NULL OR a.p75_inp_ms <= 200),
                    'clsBudgetOk', (a.p75_cls IS NULL OR a.p75_cls <= 0.1)
                ) ORDER BY a.samples DESC, a.surface ASC
            ) FROM agg a),
            '[]'::jsonb
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_rum_slo_summary_v1(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_rum_slo_summary_v1(integer) TO service_role;

-- 4. Bounded Rolling Retention Pruner for High-Growth Operational Telemetry
CREATE FUNCTION public.trivia_prune_operational_telemetry_v1(p_retention_days integer DEFAULT 30)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_days integer := LEAST(GREATEST(COALESCE(p_retention_days, 30), 7), 365);
    v_cutoff timestamptz := now() - make_interval(days => v_days);
    v_rum_deleted integer := 0;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    DELETE FROM public.trivia_rum_samples
    WHERE created_at < v_cutoff;
    GET DIAGNOSTICS v_rum_deleted = ROW_COUNT;

    RETURN jsonb_build_object(
        'ok', true,
        'retentionDays', v_days,
        'cutoff', v_cutoff,
        'rumSamplesDeleted', v_rum_deleted
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_prune_operational_telemetry_v1(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_prune_operational_telemetry_v1(integer) TO service_role;

-- 5. MFA/Operator-Authorized Inline Question Editor RPC (immutable revision + human/1 review + receipt)
CREATE FUNCTION public.trivia_operator_edit_question_v1(
    p_operator_id uuid,
    p_question_id uuid,
    p_question text,
    p_options jsonb,
    p_correct_index integer,
    p_explanation text,
    p_difficulty text,
    p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_context jsonb;
    v_is_admin boolean := false;
    v_has_authority boolean := false;
    v_existing public.trivia_questions%ROWTYPE;
    v_question text := btrim(COALESCE(p_question, ''));
    v_explanation text := btrim(COALESCE(p_explanation, ''));
    v_difficulty text := lower(btrim(COALESCE(p_difficulty, 'medium')));
    v_reason text := btrim(COALESCE(p_reason, ''));
    v_opt_len integer := 0;
    v_now timestamptz := now();
    v_receipt uuid := extensions.gen_random_uuid();
    v_actor text;
    v_next_rev_no integer := 1;
    v_new_rev_id uuid := extensions.gen_random_uuid();
    v_content_hash text;
    v_fingerprint text;
    v_words integer := 0;
    v_min_timer integer := 20;
    v_review_res jsonb;
    v_request_key text;
    v_request_hash text;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF p_operator_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'operator_required');
    END IF;

    v_context := public.trivia_operator_context_core_v1(p_operator_id);
    SELECT COALESCE(p.is_admin, false) OR COALESCE(p.role, '') IN ('admin', 'superadmin', 'god')
      INTO v_is_admin
      FROM public.profiles p
     WHERE p.id = p_operator_id;

    v_has_authority := COALESCE(v_is_admin, false)
        OR (
            COALESCE((v_context->>'allowed')::boolean, false)
            AND (
                (v_context->'roles') ?| ARRAY['supervisor', 'question_curator']
                OR (v_context->'capabilities') ?| ARRAY['question_release', 'question_quarantine']
            )
        );

    IF NOT v_has_authority THEN
        RETURN jsonb_build_object('success', false, 'error', 'operator_capability_required');
    END IF;

    IF length(v_reason) < 8 OR length(v_reason) > 500 THEN
        RETURN jsonb_build_object('success', false, 'error', 'reason_required');
    END IF;

    IF length(v_question) < 12 OR length(v_question) > 600 THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_question_text');
    END IF;

    IF length(v_explanation) < 12 OR length(v_explanation) > 1200 THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_explanation_text');
    END IF;

    IF v_difficulty NOT IN ('easy', 'medium', 'hard') THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_difficulty');
    END IF;

    IF p_options IS NULL OR jsonb_typeof(p_options) <> 'array' THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_options');
    END IF;

    v_opt_len := jsonb_array_length(p_options);
    IF v_opt_len < 2 OR v_opt_len > 4 THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_options_count');
    END IF;

    IF p_correct_index IS NULL OR p_correct_index < 0 OR p_correct_index >= v_opt_len THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_correct_index');
    END IF;

    SELECT * INTO v_existing FROM public.trivia_questions WHERE id = p_question_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'question_not_found');
    END IF;

    v_actor := 'operator:' || p_operator_id::text;
    v_words := COALESCE(array_length(regexp_split_to_array(v_question, '\s+'), 1), 10);
    v_min_timer := LEAST(45, GREATEST(15, CEIL(v_words * 0.35 + 12)::integer));
    v_fingerprint := encode(extensions.digest(convert_to(lower(regexp_replace(v_question, '[^a-z0-9]+', '', 'g')), 'UTF8'), 'sha256'), 'hex');
    v_content_hash := encode(extensions.digest(convert_to(
        jsonb_build_object(
            'question', v_question,
            'options', p_options,
            'correctIndex', p_correct_index,
            'explanation', v_explanation,
            'difficulty', v_difficulty
        )::text, 'UTF8'), 'sha256'), 'hex');

    SELECT COALESCE(MAX(r.revision_no), 0) + 1
      INTO v_next_rev_no
      FROM public.trivia_question_revisions r
     WHERE r.question_id = p_question_id;

    UPDATE public.trivia_questions
       SET question = v_question,
           options = p_options,
           correct_index = p_correct_index,
           explanation = v_explanation,
           difficulty = v_difficulty,
           retagged_difficulty = v_difficulty,
           question_fingerprint = v_fingerprint,
           audit_verified = true,
           last_audited_at = v_now,
           updated_at = v_now
     WHERE id = p_question_id;

    INSERT INTO public.trivia_question_revisions (
        id, question_id, revision_no, content_hash, question, options,
        correct_index, explanation, category, subcategory, difficulty,
        fingerprint, content_version, source, reading_words, min_timer_seconds,
        structurally_valid, capture_reason, captured_at, engine_metadata
    )
    VALUES (
        v_new_rev_id, p_question_id, v_next_rev_no, v_content_hash, v_question, p_options,
        p_correct_index, v_explanation, v_existing.category, v_existing.subcategory, v_difficulty,
        v_fingerprint, 'operator_edit/1', COALESCE(v_existing.source, 'operator'), v_words, v_min_timer,
        true, 'operator_inline_edit', v_now, COALESCE(v_existing.engine_metadata, '{}'::jsonb)
    );

    INSERT INTO public.trivia_question_curation (
        question_id, current_revision_id, fingerprint, source, last_reviewed_at, created_at, updated_at
    )
    VALUES (
        p_question_id, v_new_rev_id, v_fingerprint, COALESCE(v_existing.source, 'operator'), v_now, v_now, v_now
    )
    ON CONFLICT (question_id) DO UPDATE SET
        current_revision_id = v_new_rev_id,
        fingerprint = v_fingerprint,
        last_reviewed_at = v_now,
        updated_at = v_now;

    v_review_res := public.trivia_record_question_review_v1(
        NULL,
        p_question_id,
        v_new_rev_id,
        v_actor,
        'human',
        NULL,
        NULL,
        'human/1',
        jsonb_build_object(
            'verdict', 'verified',
            'source', 'trivia_operator_edit_question_v1',
            'reason', v_reason,
            'receipt_id', v_receipt
        )
    );

    v_request_key := 'question-edit:' || replace(v_receipt::text, '-', '');
    v_request_hash := encode(extensions.digest(convert_to(
        jsonb_build_object(
            'operatorId', p_operator_id,
            'questionId', p_question_id,
            'revisionId', v_new_rev_id,
            'contentHash', v_content_hash,
            'reason', v_reason
        )::text, 'UTF8'), 'sha256'), 'hex');

    INSERT INTO public.trivia_operator_events_v1 (
        receipt_id, operator_id, request_key, request_hash, action, reason,
        target_kind, target_id, outcome, result
    )
    VALUES (
        v_receipt,
        p_operator_id,
        v_request_key,
        v_request_hash,
        'incident_note',
        v_reason,
        'question',
        p_question_id,
        'succeeded',
        jsonb_build_object(
            'operation', 'operator_inline_edit',
            'question_id', p_question_id,
            'revision_id', v_new_rev_id,
            'revision_no', v_next_rev_no,
            'difficulty', v_difficulty,
            'review_effect', v_review_res->>'effect'
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'receipt_id', v_receipt,
        'question_id', p_question_id,
        'revision_id', v_new_rev_id,
        'revision_no', v_next_rev_no,
        'difficulty', v_difficulty,
        'review_effect', v_review_res->>'effect'
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_operator_edit_question_v1(uuid, uuid, text, jsonb, integer, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_operator_edit_question_v1(uuid, uuid, text, jsonb, integer, text, text, text) TO service_role;

-- 6. Real-Time Fair-Play Anomaly Triage RPC (immutable receipt in trivia_operator_events_v1)
CREATE FUNCTION public.trivia_integrity_triage_v1(
    p_operator_id uuid,
    p_signal_id uuid,
    p_action text,
    p_note text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_context jsonb;
    v_is_admin boolean := false;
    v_has_authority boolean := false;
    v_action text := lower(btrim(COALESCE(p_action, '')));
    v_note text := btrim(COALESCE(p_note, ''));
    v_sig public.trivia_integrity_signals%ROWTYPE;
    v_receipt uuid := extensions.gen_random_uuid();
    v_request_key text;
    v_request_hash text;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF p_operator_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'operator_required');
    END IF;

    v_context := public.trivia_operator_context_core_v1(p_operator_id);
    SELECT COALESCE(p.is_admin, false) OR COALESCE(p.role, '') IN ('admin', 'superadmin', 'god')
      INTO v_is_admin
      FROM public.profiles p
     WHERE p.id = p_operator_id;

    v_has_authority := COALESCE(v_is_admin, false)
        OR COALESCE((v_context->>'allowed')::boolean, false);

    IF NOT v_has_authority THEN
        RETURN jsonb_build_object('success', false, 'error', 'operator_capability_required');
    END IF;

    IF v_action NOT IN ('dismiss', 'warn', 'flag_review') THEN
        RETURN jsonb_build_object('success', false, 'error', 'unsupported_action');
    END IF;

    IF length(v_note) < 8 OR length(v_note) > 500 THEN
        RETURN jsonb_build_object('success', false, 'error', 'reason_required');
    END IF;

    SELECT * INTO v_sig FROM public.trivia_integrity_signals WHERE id = p_signal_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'signal_not_found');
    END IF;

    UPDATE public.trivia_integrity_signals
       SET risk_flags = COALESCE(risk_flags, '[]'::jsonb) || jsonb_build_array('operator_' || v_action),
           updated_at = now()
     WHERE id = p_signal_id;

    v_request_key := 'integrity-triage:' || replace(v_receipt::text, '-', '');
    v_request_hash := encode(extensions.digest(convert_to(
        jsonb_build_object(
            'operatorId', p_operator_id,
            'signalId', p_signal_id,
            'action', v_action,
            'note', v_note
        )::text, 'UTF8'), 'sha256'), 'hex');

    INSERT INTO public.trivia_operator_events_v1 (
        receipt_id, operator_id, request_key, request_hash, action, reason,
        target_kind, target_id, outcome, result
    )
    VALUES (
        v_receipt,
        p_operator_id,
        v_request_key,
        v_request_hash,
        'incident_note',
        v_note,
        'integrity_signal',
        p_signal_id,
        'succeeded',
        jsonb_build_object(
            'triage_action', v_action,
            'signal_id', p_signal_id,
            'session_id', v_sig.session_id,
            'user_id', v_sig.user_id,
            'risk_score', v_sig.risk_score
        )
    );

    RETURN jsonb_build_object(
        'success', true,
        'receipt_id', v_receipt,
        'signal_id', p_signal_id,
        'action', v_action
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_integrity_triage_v1(uuid, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_integrity_triage_v1(uuid, uuid, text, text) TO service_role;

-- 7. Server-Verified Weekly Trivia Quests & Double-Header Progress RPC
CREATE FUNCTION public.trivia_weekly_quests_summary_v1(
    p_user_id uuid,
    p_week_start date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_today date := (NOW() AT TIME ZONE 'America/Chicago')::date;
    v_week_start date := COALESCE(p_week_start, date_trunc('week', v_today::timestamp)::date);
    v_week_end date := v_week_start + 6;
    v_daily_days integer := 0;
    v_leaks_cleared integer := 0;
    v_pvp_human_wins integer := 0;
    v_double_header_days integer := 0;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'user_required');
    END IF;

    SELECT COUNT(DISTINCT COALESCE(s.play_date, (s.created_at AT TIME ZONE 'America/Chicago')::date))::integer
      INTO v_daily_days
      FROM public.trivia_scores s
     WHERE s.user_id = p_user_id
       AND s.mode = 'daily'
       AND s.server_verified = true
       AND COALESCE(s.play_date, (s.created_at AT TIME ZONE 'America/Chicago')::date) BETWEEN v_week_start AND v_week_end;

    SELECT COUNT(*)::integer
      INTO v_leaks_cleared
      FROM public.trivia_user_study_srs r
     WHERE r.user_id = p_user_id
       AND r.last_reviewed_at >= (v_week_start::timestamp AT TIME ZONE 'America/Chicago')
       AND r.correct_streak >= 1;

    SELECT COUNT(*)::integer
      INTO v_pvp_human_wins
      FROM public.trivia_pvp_matches m
     WHERE m.winner_id = p_user_id
       AND m.status IN ('complete', 'completed', 'settled')
       AND COALESCE(m.match_kind, 'human_human') = 'human_human'
       AND m.horse_side IS NULL
       AND COALESCE(m.completed_at, m.created_at) >= (v_week_start::timestamp AT TIME ZONE 'America/Chicago');

    SELECT COUNT(*)::integer
      INTO v_double_header_days
      FROM (
          SELECT t.scheduled_local_date
            FROM public.trivia_tournament_entrants e
            JOIN public.trivia_tournaments t ON t.id = e.tournament_id
           WHERE e.participant_id = p_user_id
             AND e.participant_kind = 'human'
             AND e.entry_state = 'entered'
             AND t.scheduled_local_date BETWEEN v_week_start AND v_week_end
           GROUP BY t.scheduled_local_date
          HAVING COUNT(DISTINCT t.id) >= 2
      ) dh;

    RETURN jsonb_build_object(
        'ok', true,
        'weekStart', v_week_start,
        'weekEnd', v_week_end,
        'doubleHeaderDays', COALESCE(v_double_header_days, 0),
        'quests', jsonb_build_array(
            jsonb_build_object(
                'id', 'weekly_daily_grinder',
                'title', 'Daily Grinder',
                'description', 'Complete 4 Verified Daily Challenge Runs This Week',
                'progress', LEAST(4, COALESCE(v_daily_days, 0)),
                'target', 4,
                'completed', COALESCE(v_daily_days, 0) >= 4,
                'ctaHref', '/hub/trivia/daily',
                'ctaLabel', 'Play Daily'
            ),
            jsonb_build_object(
                'id', 'weekly_leak_crusher',
                'title', 'Leak Crusher',
                'description', 'Clear 15 Study Deck Leaks With A Correct Review This Week',
                'progress', LEAST(15, COALESCE(v_leaks_cleared, 0)),
                'target', 15,
                'completed', COALESCE(v_leaks_cleared, 0) >= 15,
                'ctaHref', '/hub/trivia/study?filter=due',
                'ctaLabel', 'Open Study Deck'
            ),
            jsonb_build_object(
                'id', 'weekly_double_header',
                'title', 'Double-Header Competitor',
                'description', 'Enter Both 1 PM Matinee And 8 PM Nightly On The Same Day',
                'progress', LEAST(1, COALESCE(v_double_header_days, 0)),
                'target', 1,
                'completed', COALESCE(v_double_header_days, 0) >= 1,
                'ctaHref', '/hub/trivia/tournaments',
                'ctaLabel', 'View Tournaments'
            ),
            jsonb_build_object(
                'id', 'weekly_pvp_shark',
                'title', 'Head-To-Head Shark',
                'description', 'Win 3 Human Head-To-Head PvP Matches This Week',
                'progress', LEAST(3, COALESCE(v_pvp_human_wins, 0)),
                'target', 3,
                'completed', COALESCE(v_pvp_human_wins, 0) >= 3,
                'ctaHref', '/hub/trivia/pvp',
                'ctaLabel', 'Play 1v1 PvP'
            )
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_weekly_quests_summary_v1(uuid, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_weekly_quests_summary_v1(uuid, date) TO service_role;
