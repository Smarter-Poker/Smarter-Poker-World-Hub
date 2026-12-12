-- =============================================================================
-- Smarter.Poker Trivia — Wave J Forensic Hardening & Server-Side RPCs
-- 100% additive CREATE FUNCTION definitions (zero CREATE OR REPLACE, zero DDL
-- on live tables) with explicit service_role enforcement and locked search_path.
-- =============================================================================

-- 1. trivia_question_telemetry_v2:
--    - 90-day bounded response-time median scan (eliminates full-table scan)
--    - Option-count-aware dead_distractor_count (fixes 2-option false positives)
--    - Separate human_answers / human_accuracy_pct alongside total telemetry
--    - Trims option_pcts to actual jsonb_array_length(q.options)
CREATE FUNCTION public.trivia_question_telemetry_v2(p_limit integer DEFAULT 60)
RETURNS TABLE(
    question_id uuid,
    category text,
    labeled_difficulty text,
    empirical_difficulty text,
    difficulty_mismatched boolean,
    question text,
    option_count integer,
    total_answers integer,
    accuracy_pct numeric,
    human_answers integer,
    human_accuracy_pct numeric,
    median_response_ms integer,
    dead_distractor_count integer,
    reports_24h integer,
    report_spike boolean,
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
    WITH ev AS (
        SELECT
            e.question_id,
            COUNT(*)::integer AS total_answers,
            COUNT(*) FILTER (WHERE e.was_correct IS TRUE)::integer AS correct_answers,
            COUNT(*) FILTER (WHERE COALESCE(e.actor_type, 'human') = 'human')::integer AS human_answers,
            COUNT(*) FILTER (WHERE COALESCE(e.actor_type, 'human') = 'human' AND e.was_correct IS TRUE)::integer AS human_correct_answers,
            COUNT(*) FILTER (WHERE e.original_index = 0)::integer AS c0,
            COUNT(*) FILTER (WHERE e.original_index = 1)::integer AS c1,
            COUNT(*) FILTER (WHERE e.original_index = 2)::integer AS c2,
            COUNT(*) FILTER (WHERE e.original_index = 3)::integer AS c3
        FROM public.trivia_question_result_events e
        WHERE COALESCE(e.was_skipped, false) = false
          AND e.original_index BETWEEN 0 AND 3
        GROUP BY e.question_id
        HAVING COUNT(*) >= 20
    ),
    rt AS (
        SELECT
            sa.question_id,
            ROUND(
                percentile_cont(0.5) WITHIN GROUP (
                    ORDER BY GREATEST(0, EXTRACT(EPOCH FROM (sa.answered_at - sa.opened_at)) * 1000.0)
                )
            )::integer AS median_response_ms
        FROM public.trivia_session_answers sa
        WHERE sa.answered_at IS NOT NULL
          AND sa.opened_at IS NOT NULL
          AND sa.server_voided_at IS NULL
          AND sa.answered_at >= NOW() - INTERVAL '90 days'
          AND sa.answered_at >= sa.opened_at
          AND sa.answered_at - sa.opened_at <= INTERVAL '60 seconds'
        GROUP BY sa.question_id
    ),
    rep AS (
        SELECT
            r.question_id,
            COUNT(*)::integer AS reports_24h
        FROM public.trivia_question_reports r
        WHERE r.created_at >= NOW() - INTERVAL '24 hours'
          AND r.state IN ('open', 'triaged', 'pending')
        GROUP BY r.question_id
    ),
    scored AS (
        SELECT
            q.id AS question_id,
            q.category,
            q.difficulty AS labeled_difficulty,
            LEAST(GREATEST(
                CASE WHEN jsonb_typeof(q.options) = 'array' THEN jsonb_array_length(q.options) ELSE 4 END,
                2
            ), 4)::integer AS opt_count,
            CASE
                WHEN ev.human_answers >= 20 THEN (
                    CASE
                        WHEN (ev.human_correct_answers::numeric / NULLIF(ev.human_answers, 0)) >= 0.72 THEN 'easy'
                        WHEN (ev.human_correct_answers::numeric / NULLIF(ev.human_answers, 0)) <= 0.38 THEN 'hard'
                        ELSE 'medium'
                    END
                )
                ELSE (
                    CASE
                        WHEN (ev.correct_answers::numeric / NULLIF(ev.total_answers, 0)) >= 0.72 THEN 'easy'
                        WHEN (ev.correct_answers::numeric / NULLIF(ev.total_answers, 0)) <= 0.38 THEN 'hard'
                        ELSE 'medium'
                    END
                )
            END AS empirical_difficulty,
            q.question,
            ev.total_answers,
            ROUND((ev.correct_answers::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1) AS accuracy_pct,
            ev.human_answers,
            CASE
                WHEN ev.human_answers > 0
                THEN ROUND((ev.human_correct_answers::numeric / NULLIF(ev.human_answers, 0)) * 100.0, 1)
                ELSE NULL
            END AS human_accuracy_pct,
            COALESCE(rt.median_response_ms, 0) AS median_response_ms,
            CASE
                WHEN ev.total_answers >= 40 THEN (
                    (CASE WHEN q.correct_index <> 0 AND (ev.c0::numeric / ev.total_answers) < 0.02 THEN 1 ELSE 0 END) +
                    (CASE WHEN q.correct_index <> 1 AND (ev.c1::numeric / ev.total_answers) < 0.02 THEN 1 ELSE 0 END) +
                    (CASE WHEN (CASE WHEN jsonb_typeof(q.options) = 'array' THEN jsonb_array_length(q.options) ELSE 4 END) > 2
                               AND q.correct_index <> 2 AND (ev.c2::numeric / ev.total_answers) < 0.02 THEN 1 ELSE 0 END) +
                    (CASE WHEN (CASE WHEN jsonb_typeof(q.options) = 'array' THEN jsonb_array_length(q.options) ELSE 4 END) > 3
                               AND q.correct_index <> 3 AND (ev.c3::numeric / ev.total_answers) < 0.02 THEN 1 ELSE 0 END)
                )
                ELSE 0
            END AS dead_distractor_count,
            COALESCE(rep.reports_24h, 0) AS reports_24h,
            (COALESCE(rep.reports_24h, 0) >= 2) AS report_spike,
            CASE
                WHEN (CASE WHEN jsonb_typeof(q.options) = 'array' THEN jsonb_array_length(q.options) ELSE 4 END) <= 2 THEN
                    jsonb_build_array(
                        ROUND((ev.c0::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1),
                        ROUND((ev.c1::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1)
                    )
                WHEN (CASE WHEN jsonb_typeof(q.options) = 'array' THEN jsonb_array_length(q.options) ELSE 4 END) = 3 THEN
                    jsonb_build_array(
                        ROUND((ev.c0::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1),
                        ROUND((ev.c1::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1),
                        ROUND((ev.c2::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1)
                    )
                ELSE
                    jsonb_build_array(
                        ROUND((ev.c0::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1),
                        ROUND((ev.c1::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1),
                        ROUND((ev.c2::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1),
                        ROUND((ev.c3::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1)
                    )
            END AS option_pcts
        FROM ev
        JOIN public.trivia_questions q ON q.id = ev.question_id
        JOIN public.trivia_eligible_questions_serving_v1 sv ON sv.id = q.id
        LEFT JOIN rt ON rt.question_id = q.id
        LEFT JOIN rep ON rep.question_id = q.id
    )
    SELECT
        s.question_id,
        s.category,
        s.labeled_difficulty,
        s.empirical_difficulty,
        (s.labeled_difficulty IS DISTINCT FROM s.empirical_difficulty) AS difficulty_mismatched,
        s.question,
        s.opt_count AS option_count,
        s.total_answers,
        s.accuracy_pct,
        s.human_answers,
        s.human_accuracy_pct,
        s.median_response_ms,
        s.dead_distractor_count,
        s.reports_24h,
        s.report_spike,
        s.option_pcts
    FROM scored s
    ORDER BY
        s.report_spike DESC,
        (s.labeled_difficulty IS DISTINCT FROM s.empirical_difficulty) DESC,
        s.dead_distractor_count DESC,
        s.total_answers DESC
    LIMIT LEAST(GREATEST(COALESCE(p_limit, 60), 1), 200);
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_question_telemetry_v2(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_question_telemetry_v2(integer) TO service_role;

-- 2. trivia_tournament_highlights_v2:
--    - SQL-level fail-closed check for lifecycle_state = 'settled'
--    - Excludes voided/unanswered rows from toughest question calculation
--    - Projects participantKind / winnerKind / loserKind so House Player sanitization works
CREATE FUNCTION public.trivia_tournament_highlights_v2(p_tournament_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_t public.trivia_tournaments%ROWTYPE;
    v_toughest jsonb := NULL;
    v_fastest jsonb := NULL;
    v_upset jsonb := NULL;
    v_double_header_count integer := 0;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_t FROM public.trivia_tournaments WHERE id = p_tournament_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('found', false);
    END IF;

    IF v_t.lifecycle_state IS DISTINCT FROM 'settled' THEN
        RETURN jsonb_build_object(
            'found', true,
            'settled', false,
            'tournamentId', v_t.id,
            'localDate', v_t.scheduled_local_date,
            'slotKey', CASE WHEN COALESCE(v_t.schedule_key, '') LIKE 'matinee:%' OR v_t.scheduled_local_time = TIME '13:00:00' THEN 'matinee' ELSE 'nightly' END,
            'lifecycleState', v_t.lifecycle_state
        );
    END IF;

    SELECT jsonb_build_object(
        'questionId', q.id,
        'category', q.category,
        'question', q.question,
        'answeredCount', stats.answered_count,
        'correctCount', stats.correct_count,
        'accuracyPct', ROUND((stats.correct_count::numeric / NULLIF(stats.answered_count, 0)) * 100.0, 1)
    )
    INTO v_toughest
    FROM (
        SELECT
            sa.question_id,
            COUNT(*)::integer AS answered_count,
            COUNT(*) FILTER (WHERE sa.is_correct IS TRUE)::integer AS correct_count
        FROM public.trivia_tournament_seats s
        JOIN public.trivia_session_answers sa ON sa.session_id = s.session_id
        WHERE s.tournament_id = p_tournament_id
          AND s.session_id IS NOT NULL
          AND sa.server_voided_at IS NULL
          AND sa.answered_at IS NOT NULL
        GROUP BY sa.question_id
        HAVING COUNT(*) >= 5
        ORDER BY (COUNT(*) FILTER (WHERE sa.is_correct IS TRUE))::numeric / NULLIF(COUNT(*), 0) ASC, COUNT(*) DESC
        LIMIT 1
    ) stats
    JOIN public.trivia_questions q ON q.id = stats.question_id;

    SELECT jsonb_build_object(
        'entrantId', tr.entrant_id,
        'displayName', tr.display_name,
        'participantKind', tr.participant_kind,
        'finalRank', tr.final_rank,
        'matchesWon', tr.matches_won,
        'correctTotal', tr.correct_total,
        'tiebreakMsTotal', tr.tiebreak_ms_total,
        'avgMsPerCorrect', CASE WHEN tr.correct_total > 0 THEN ROUND(tr.tiebreak_ms_total::numeric / tr.correct_total)::integer ELSE NULL END
    )
    INTO v_fastest
    FROM public.trivia_tournament_results tr
    WHERE tr.tournament_id = p_tournament_id
      AND tr.matches_won >= 3
      AND tr.correct_total > 0
      AND tr.tiebreak_ms_total > 0
    ORDER BY (tr.tiebreak_ms_total::numeric / NULLIF(tr.correct_total, 0)) ASC
    LIMIT 1;

    SELECT jsonb_build_object(
        'roundNumber', m.round_number,
        'winnerName', w.display_name,
        'winnerKind', w.participant_kind,
        'winnerSeed', w.seed_number,
        'loserName', l.display_name,
        'loserKind', l.participant_kind,
        'loserSeed', l.seed_number,
        'seedGap', (w.seed_number - l.seed_number)
    )
    INTO v_upset
    FROM public.trivia_tournament_matchups m
    JOIN public.trivia_tournament_entrants w ON w.id = m.winner_entrant_id
    JOIN public.trivia_tournament_entrants l ON l.id = m.loser_entrant_id
    WHERE m.tournament_id = p_tournament_id
      AND m.is_bye IS NOT TRUE
      AND w.seed_number IS NOT NULL
      AND l.seed_number IS NOT NULL
      AND w.seed_number > l.seed_number
    ORDER BY (w.seed_number - l.seed_number) DESC, m.round_number DESC
    LIMIT 1;

    IF v_t.scheduled_local_date IS NOT NULL THEN
        SELECT COUNT(*)::integer
        INTO v_double_header_count
        FROM (
            SELECT e.participant_id
            FROM public.trivia_tournament_entrants e
            JOIN public.trivia_tournaments t2 ON t2.id = e.tournament_id
            WHERE t2.scheduled_local_date = v_t.scheduled_local_date
              AND e.entry_state = 'entered'
              AND e.participant_kind = 'human'
            GROUP BY e.participant_id
            HAVING COUNT(DISTINCT t2.id) >= 2
        ) dh;
    END IF;

    RETURN jsonb_build_object(
        'found', true,
        'settled', true,
        'tournamentId', v_t.id,
        'localDate', v_t.scheduled_local_date,
        'slotKey', CASE WHEN COALESCE(v_t.schedule_key, '') LIKE 'matinee:%' OR v_t.scheduled_local_time = TIME '13:00:00' THEN 'matinee' ELSE 'nightly' END,
        'lifecycleState', v_t.lifecycle_state,
        'toughestQuestion', v_toughest,
        'fastestDraw', v_fastest,
        'biggestUpset', v_upset,
        'doubleHeaderCount', COALESCE(v_double_header_count, 0)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_tournament_highlights_v2(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_highlights_v2(uuid) TO service_role;

-- 3. trivia_pool_batch_curate_v2:
--    - Fixes boolean precedence so platform admins (is_admin/role in admin|superadmin|god)
--      are not falsely rejected when operator grants table has no explicit row
--    - Shared by both trivia-pool-curate and trivia-telemetry so quarantines + difficulty
--      changes always write to trivia_question_quarantine + trivia_operator_events_v1
CREATE FUNCTION public.trivia_pool_batch_curate_v2(
    p_operator_id uuid,
    p_question_ids uuid[],
    p_action text,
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
    v_reason text := btrim(COALESCE(p_reason, ''));
    v_action text := btrim(COALESCE(p_action, ''));
    v_dedup_ids uuid[];
    v_valid_ids uuid[];
    v_missing_ids uuid[];
    v_requested_count integer := 0;
    v_affected_count integer := 0;
    v_released_count integer := 0;
    v_quarantined_count integer := 0;
    v_new_difficulty text := NULL;
    v_now timestamptz := now();
    v_receipt uuid := extensions.gen_random_uuid();
    v_request_key text;
    v_request_hash text;
    v_actor text;
    v_qid uuid;
    v_quar_row record;
    v_quar_res jsonb;
    v_full_reviews integer := 0;
    v_result jsonb;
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
                OR (v_context->'capabilities') ?| ARRAY['question_quarantine', 'question_release']
            )
        );

    IF NOT v_has_authority THEN
        RETURN jsonb_build_object('success', false, 'error', 'operator_capability_required');
    END IF;

    IF length(v_reason) < 8 OR length(v_reason) > 500 THEN
        RETURN jsonb_build_object('success', false, 'error', 'reason_required');
    END IF;

    IF v_action NOT IN (
        'approve', 'quarantine',
        'set_difficulty_easy', 'set_difficulty_medium', 'set_difficulty_hard'
    ) THEN
        RETURN jsonb_build_object('success', false, 'error', 'unsupported_action');
    END IF;

    SELECT COALESCE(array_agg(DISTINCT id), ARRAY[]::uuid[])
      INTO v_dedup_ids
      FROM unnest(COALESCE(p_question_ids, ARRAY[]::uuid[])) AS id
     WHERE id IS NOT NULL;

    v_requested_count := COALESCE(array_length(v_dedup_ids, 1), 0);
    IF v_requested_count = 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'question_ids_required');
    END IF;
    IF v_requested_count > 100 THEN
        RETURN jsonb_build_object('success', false, 'error', 'batch_limit_exceeded', 'max_batch_size', 100);
    END IF;

    SELECT COALESCE(array_agg(q.id ORDER BY q.id), ARRAY[]::uuid[])
      INTO v_valid_ids
      FROM public.trivia_questions q
     WHERE q.id = ANY(v_dedup_ids);

    SELECT COALESCE(array_agg(req_id ORDER BY req_id), ARRAY[]::uuid[])
      INTO v_missing_ids
      FROM unnest(v_dedup_ids) AS req_id
     WHERE NOT (req_id = ANY(v_valid_ids));

    IF COALESCE(array_length(v_valid_ids, 1), 0) = 0 THEN
        RETURN jsonb_build_object(
            'success', false,
            'error', 'questions_not_found',
            'missing_ids', to_jsonb(v_missing_ids)
        );
    END IF;

    v_actor := 'operator:' || p_operator_id::text;

    IF v_action = 'approve' THEN
        UPDATE public.trivia_questions
           SET audit_verified = true,
               last_audited_at = v_now,
               quality_score = GREATEST(COALESCE(quality_score, 7), 7),
               updated_at = v_now
         WHERE id = ANY(v_valid_ids);
        GET DIAGNOSTICS v_affected_count = ROW_COUNT;

        UPDATE public.trivia_question_curation
           SET last_reviewed_at = v_now,
               updated_at = v_now
         WHERE question_id = ANY(v_valid_ids);

        FOREACH v_qid IN ARRAY v_valid_ids
        LOOP
            v_quar_res := public.trivia_record_question_review_v1(
                NULL, v_qid,
                (SELECT c.current_revision_id FROM public.trivia_question_curation c WHERE c.question_id = v_qid),
                v_actor, 'human', NULL, NULL, 'human/1',
                jsonb_build_object('verdict', 'verified', 'source', 'trivia_pool_batch_curate_v2',
                                   'reason', v_reason, 'receipt_id', v_receipt));
            IF COALESCE(v_quar_res ->> 'effect', '') = 'verified' THEN
                v_full_reviews := v_full_reviews + 1;
            END IF;
        END LOOP;

        FOR v_quar_row IN
            SELECT id
              FROM public.trivia_question_quarantine
             WHERE question_id = ANY(v_valid_ids)
               AND released_at IS NULL
             ORDER BY id
        LOOP
            v_quar_res := public.trivia_release_question_quarantine_v1(
                v_quar_row.id,
                v_actor,
                v_reason
            );
            IF COALESCE((v_quar_res->>'success')::boolean, false)
               AND COALESCE((v_quar_res->>'duplicate')::boolean, false) IS NOT TRUE THEN
                v_released_count := v_released_count + 1;
            END IF;
        END LOOP;

    ELSIF v_action = 'quarantine' THEN
        FOREACH v_qid IN ARRAY v_valid_ids
        LOOP
            v_quar_res := public.trivia_quarantine_question_v1(
                v_qid,
                'operator_batch_quarantine',
                'operations',
                v_actor,
                jsonb_build_object(
                    'reason', v_reason,
                    'operator_id', p_operator_id,
                    'receipt_id', v_receipt
                )
            );
            IF COALESCE((v_quar_res->>'success')::boolean, false) THEN
                v_affected_count := v_affected_count + 1;
                IF COALESCE((v_quar_res->>'duplicate')::boolean, false) IS NOT TRUE THEN
                    v_quarantined_count := v_quarantined_count + 1;
                END IF;
            END IF;
        END LOOP;

    ELSE
        v_new_difficulty := CASE v_action
            WHEN 'set_difficulty_easy' THEN 'easy'
            WHEN 'set_difficulty_medium' THEN 'medium'
            WHEN 'set_difficulty_hard' THEN 'hard'
        END;

        UPDATE public.trivia_questions
           SET difficulty = v_new_difficulty,
               retagged_difficulty = v_new_difficulty,
               updated_at = v_now
         WHERE id = ANY(v_valid_ids);
        GET DIAGNOSTICS v_affected_count = ROW_COUNT;
    END IF;

    v_request_key := 'pool-curate:' || replace(v_receipt::text, '-', '');
    v_request_hash := encode(extensions.digest(convert_to(
        jsonb_build_object(
            'operatorId', p_operator_id,
            'action', v_action,
            'reason', v_reason,
            'questionIds', to_jsonb(v_valid_ids)
        )::text, 'UTF8'), 'sha256'), 'hex');

    v_result := jsonb_build_object(
        'batch_action', v_action,
        'requested_count', v_requested_count,
        'affected_count', v_affected_count,
        'released_quarantine_count', v_released_count,
        'quarantined_count', v_quarantined_count,
        'full_reviews_recorded', v_full_reviews,
        'new_difficulty', v_new_difficulty,
        'missing_ids', to_jsonb(v_missing_ids),
        'question_ids', to_jsonb(v_valid_ids)
    );

    INSERT INTO public.trivia_operator_events_v1
        (receipt_id, operator_id, request_key, request_hash, action, reason,
         target_kind, target_id, outcome, result)
    VALUES (
        v_receipt,
        p_operator_id,
        v_request_key,
        v_request_hash,
        CASE v_action
            WHEN 'quarantine' THEN 'question_quarantine'
            WHEN 'approve' THEN 'question_release'
            ELSE 'incident_note'
        END,
        v_reason,
        'question',
        v_valid_ids[1],
        'succeeded',
        v_result
    );

    RETURN jsonb_build_object(
        'success', true,
        'receipt_id', v_receipt,
        'action', v_action,
        'requested_count', v_requested_count,
        'affected_count', v_affected_count,
        'released_quarantine_count', v_released_count,
        'quarantined_count', v_quarantined_count,
        'full_reviews_recorded', v_full_reviews,
        'new_difficulty', v_new_difficulty,
        'missing_ids', to_jsonb(v_missing_ids)
    );
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_pool_batch_curate_v2(uuid, uuid[], text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_pool_batch_curate_v2(uuid, uuid[], text, text) TO service_role;

-- 4. trivia_study_srs_upsert_v1:
--    - Atomic single-roundtrip Leitner SRS mutations: review, seed_misses, bookmark, reset, merge_local
--    - Joins against trivia_questions so unknown/deleted/static UUIDs are cleanly skipped instead of 23503 500
--    - Preserves bookmarked state across review/seed_misses/reset/merge_local
CREATE FUNCTION public.trivia_study_srs_upsert_v1(
    p_user_id uuid,
    p_action text,
    p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_now timestamptz := now();
    v_action text := lower(btrim(COALESCE(p_action, '')));
    v_qid uuid;
    v_was_correct boolean;
    v_bookmarked boolean;
    v_row public.trivia_user_study_srs%ROWTYPE;
    v_box smallint;
    v_due timestamptz;
    v_updated_count integer := 0;
    v_skipped_count integer := 0;
    v_total_requested integer := 0;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'user_required');
    END IF;

    IF v_action = 'review' THEN
        BEGIN
            v_qid := NULLIF(btrim(COALESCE(p_payload->>'questionId', '')), '')::uuid;
        EXCEPTION WHEN invalid_text_representation THEN
            RETURN jsonb_build_object('ok', false, 'error', 'invalid_question_id');
        END;
        IF v_qid IS NULL THEN
            RETURN jsonb_build_object('ok', false, 'error', 'invalid_question_id');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.trivia_questions q WHERE q.id = v_qid) THEN
            RETURN jsonb_build_object('ok', false, 'error', 'question_not_found');
        END IF;

        v_was_correct := COALESCE((p_payload->>'wasCorrect')::boolean, false);

        INSERT INTO public.trivia_user_study_srs (
            user_id, question_id, box, due_at, correct_streak,
            total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at
        )
        VALUES (
            p_user_id,
            v_qid,
            CASE WHEN v_was_correct THEN 2 ELSE 1 END,
            CASE WHEN v_was_correct THEN v_now + INTERVAL '1 day' ELSE v_now + INTERVAL '4 hours' END,
            CASE WHEN v_was_correct THEN 1 ELSE 0 END,
            1,
            CASE WHEN v_was_correct THEN 0 ELSE 1 END,
            false,
            v_now,
            v_now
        )
        ON CONFLICT (user_id, question_id) DO UPDATE SET
            box = CASE
                WHEN v_was_correct THEN LEAST(5, public.trivia_user_study_srs.box + 1)::smallint
                ELSE 1::smallint
            END,
            due_at = CASE
                WHEN NOT v_was_correct THEN v_now + INTERVAL '4 hours'
                WHEN LEAST(5, public.trivia_user_study_srs.box + 1) = 2 THEN v_now + INTERVAL '1 day'
                WHEN LEAST(5, public.trivia_user_study_srs.box + 1) = 3 THEN v_now + INTERVAL '3 days'
                WHEN LEAST(5, public.trivia_user_study_srs.box + 1) = 4 THEN v_now + INTERVAL '7 days'
                ELSE v_now + INTERVAL '21 days'
            END,
            correct_streak = CASE
                WHEN v_was_correct THEN public.trivia_user_study_srs.correct_streak + 1
                ELSE 0
            END,
            total_reviews = public.trivia_user_study_srs.total_reviews + 1,
            total_misses = public.trivia_user_study_srs.total_misses + CASE WHEN v_was_correct THEN 0 ELSE 1 END,
            last_reviewed_at = v_now,
            updated_at = v_now
        RETURNING * INTO v_row;

        RETURN jsonb_build_object(
            'ok', true,
            'action', 'review',
            'entry', jsonb_build_object(
                'questionId', v_row.question_id,
                'box', v_row.box,
                'dueAt', v_row.due_at,
                'correctStreak', v_row.correct_streak,
                'totalReviews', v_row.total_reviews,
                'totalMisses', v_row.total_misses,
                'bookmarked', v_row.bookmarked,
                'lastReviewedAt', v_row.last_reviewed_at,
                'updatedAt', v_row.updated_at
            )
        );

    ELSIF v_action = 'bookmark' THEN
        BEGIN
            v_qid := NULLIF(btrim(COALESCE(p_payload->>'questionId', '')), '')::uuid;
        EXCEPTION WHEN invalid_text_representation THEN
            RETURN jsonb_build_object('ok', false, 'error', 'invalid_question_id');
        END;
        IF v_qid IS NULL THEN
            RETURN jsonb_build_object('ok', false, 'error', 'invalid_question_id');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.trivia_questions q WHERE q.id = v_qid) THEN
            RETURN jsonb_build_object('ok', false, 'error', 'question_not_found');
        END IF;
        v_bookmarked := COALESCE((p_payload->>'bookmarked')::boolean, false);

        INSERT INTO public.trivia_user_study_srs (
            user_id, question_id, box, due_at, correct_streak,
            total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at
        )
        VALUES (
            p_user_id, v_qid, 1, v_now, 0, 0, 0, v_bookmarked, NULL, v_now
        )
        ON CONFLICT (user_id, question_id) DO UPDATE SET
            bookmarked = v_bookmarked,
            updated_at = v_now
        RETURNING * INTO v_row;

        RETURN jsonb_build_object(
            'ok', true,
            'action', 'bookmark',
            'entry', jsonb_build_object(
                'questionId', v_row.question_id,
                'box', v_row.box,
                'dueAt', v_row.due_at,
                'correctStreak', v_row.correct_streak,
                'totalReviews', v_row.total_reviews,
                'totalMisses', v_row.total_misses,
                'bookmarked', v_row.bookmarked,
                'lastReviewedAt', v_row.last_reviewed_at,
                'updatedAt', v_row.updated_at
            )
        );

    ELSIF v_action = 'reset' THEN
        BEGIN
            v_qid := NULLIF(btrim(COALESCE(p_payload->>'questionId', '')), '')::uuid;
        EXCEPTION WHEN invalid_text_representation THEN
            RETURN jsonb_build_object('ok', false, 'error', 'invalid_question_id');
        END;
        IF v_qid IS NULL THEN
            RETURN jsonb_build_object('ok', false, 'error', 'invalid_question_id');
        END IF;
        IF NOT EXISTS (SELECT 1 FROM public.trivia_questions q WHERE q.id = v_qid) THEN
            RETURN jsonb_build_object('ok', false, 'error', 'question_not_found');
        END IF;

        INSERT INTO public.trivia_user_study_srs (
            user_id, question_id, box, due_at, correct_streak,
            total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at
        )
        VALUES (
            p_user_id, v_qid, 1, v_now, 0, 0, 0, false, NULL, v_now
        )
        ON CONFLICT (user_id, question_id) DO UPDATE SET
            box = 1::smallint,
            due_at = v_now,
            correct_streak = 0,
            updated_at = v_now
        RETURNING * INTO v_row;

        RETURN jsonb_build_object(
            'ok', true,
            'action', 'reset',
            'entry', jsonb_build_object(
                'questionId', v_row.question_id,
                'box', v_row.box,
                'dueAt', v_row.due_at,
                'correctStreak', v_row.correct_streak,
                'totalReviews', v_row.total_reviews,
                'totalMisses', v_row.total_misses,
                'bookmarked', v_row.bookmarked,
                'lastReviewedAt', v_row.last_reviewed_at,
                'updatedAt', v_row.updated_at
            )
        );

    ELSIF v_action = 'seed_misses' THEN
        WITH raw_ids AS (
            SELECT DISTINCT (val)::uuid AS qid
            FROM jsonb_array_elements_text(COALESCE(p_payload->'questionIds', '[]'::jsonb)) AS val
            WHERE val ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            LIMIT 100
        ),
        valid_ids AS (
            SELECT r.qid
            FROM raw_ids r
            JOIN public.trivia_questions q ON q.id = r.qid
        ),
        upserted AS (
            INSERT INTO public.trivia_user_study_srs (
                user_id, question_id, box, due_at, correct_streak,
                total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at
            )
            SELECT
                p_user_id, v.qid, 1::smallint, v_now, 0, 0, 1, false, NULL, v_now
            FROM valid_ids v
            ON CONFLICT (user_id, question_id) DO UPDATE SET
                box = 1::smallint,
                due_at = v_now,
                correct_streak = 0,
                total_misses = public.trivia_user_study_srs.total_misses + 1,
                updated_at = v_now
            RETURNING question_id
        )
        SELECT
            (SELECT COUNT(*)::integer FROM raw_ids),
            (SELECT COUNT(*)::integer FROM upserted)
        INTO v_total_requested, v_updated_count;

        v_skipped_count := GREATEST(0, v_total_requested - v_updated_count);
        RETURN jsonb_build_object(
            'ok', true,
            'action', 'seed_misses',
            'seeded', v_updated_count,
            'skippedInvalid', v_skipped_count
        );

    ELSIF v_action = 'merge_local' THEN
        WITH parsed AS (
            SELECT DISTINCT ON ((item->>'questionId')::uuid)
                (item->>'questionId')::uuid AS qid,
                LEAST(GREATEST(COALESCE(NULLIF(item->>'box', '')::integer, 1), 1), 5)::smallint AS box,
                COALESCE(
                    CASE
                        WHEN (item->>'dueAt') ~ '^\d{4}-\d{2}-\d{2}T' THEN (item->>'dueAt')::timestamptz
                        ELSE NULL
                    END,
                    v_now
                ) AS due_at,
                GREATEST(0, COALESCE(NULLIF(item->>'correctStreak', '')::integer, 0)) AS correct_streak,
                GREATEST(0, COALESCE(NULLIF(item->>'totalReviews', '')::integer, 0)) AS total_reviews,
                GREATEST(0, COALESCE(NULLIF(item->>'totalMisses', '')::integer, 0)) AS total_misses,
                COALESCE((item->>'bookmarked')::boolean, false) AS bookmarked,
                CASE
                    WHEN (item->>'lastReviewedAt') ~ '^\d{4}-\d{2}-\d{2}T' THEN (item->>'lastReviewedAt')::timestamptz
                    ELSE NULL
                END AS last_reviewed_at,
                COALESCE(
                    CASE
                        WHEN (item->>'updatedAt') ~ '^\d{4}-\d{2}-\d{2}T' THEN (item->>'updatedAt')::timestamptz
                        ELSE NULL
                    END,
                    v_now
                ) AS updated_at
            FROM jsonb_array_elements(COALESCE(p_payload->'entries', '[]'::jsonb)) AS item
            WHERE (item->>'questionId') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            LIMIT 100
        ),
        valid_entries AS (
            SELECT p.*
            FROM parsed p
            JOIN public.trivia_questions q ON q.id = p.qid
        ),
        upserted AS (
            INSERT INTO public.trivia_user_study_srs (
                user_id, question_id, box, due_at, correct_streak,
                total_reviews, total_misses, bookmarked, last_reviewed_at, updated_at
            )
            SELECT
                p_user_id, ve.qid, ve.box, ve.due_at, ve.correct_streak,
                ve.total_reviews, ve.total_misses, ve.bookmarked, ve.last_reviewed_at, ve.updated_at
            FROM valid_entries ve
            ON CONFLICT (user_id, question_id) DO UPDATE SET
                box = CASE
                    WHEN EXCLUDED.updated_at > public.trivia_user_study_srs.updated_at THEN EXCLUDED.box
                    ELSE public.trivia_user_study_srs.box
                END,
                due_at = CASE
                    WHEN EXCLUDED.updated_at > public.trivia_user_study_srs.updated_at THEN EXCLUDED.due_at
                    ELSE public.trivia_user_study_srs.due_at
                END,
                correct_streak = CASE
                    WHEN EXCLUDED.updated_at > public.trivia_user_study_srs.updated_at THEN EXCLUDED.correct_streak
                    ELSE public.trivia_user_study_srs.correct_streak
                END,
                total_reviews = GREATEST(public.trivia_user_study_srs.total_reviews, EXCLUDED.total_reviews),
                total_misses = GREATEST(public.trivia_user_study_srs.total_misses, EXCLUDED.total_misses),
                bookmarked = (public.trivia_user_study_srs.bookmarked OR EXCLUDED.bookmarked),
                last_reviewed_at = GREATEST(public.trivia_user_study_srs.last_reviewed_at, EXCLUDED.last_reviewed_at),
                updated_at = GREATEST(public.trivia_user_study_srs.updated_at, EXCLUDED.updated_at)
            RETURNING question_id
        )
        SELECT
            (SELECT COUNT(*)::integer FROM parsed),
            (SELECT COUNT(*)::integer FROM upserted)
        INTO v_total_requested, v_updated_count;

        v_skipped_count := GREATEST(0, v_total_requested - v_updated_count);
        RETURN jsonb_build_object(
            'ok', true,
            'action', 'merge_local',
            'merged', v_updated_count,
            'skippedInvalid', v_skipped_count
        );

    ELSE
        RETURN jsonb_build_object('ok', false, 'error', 'unsupported_action');
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_study_srs_upsert_v1(uuid, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_study_srs_upsert_v1(uuid, text, jsonb) TO service_role;

-- 5. trivia_daily_leaderboard_v1:
--    - Strictly enforces server_verified = true
--    - Excludes horses and deleted/banned/suspended accounts in SQL
--    - True shared-rank ties via RANK(), exact totalFinishers, paginated entries, exact viewer percentile
CREATE FUNCTION public.trivia_daily_leaderboard_v1(
    p_play_date date,
    p_limit integer DEFAULT 50,
    p_offset integer DEFAULT 0,
    p_viewer_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
    v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
    v_result jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    WITH best_per_user AS (
        SELECT DISTINCT ON (s.user_id)
            s.user_id,
            COALESCE(NULLIF(btrim(p.username), ''), NULLIF(btrim(p.display_name), ''), NULLIF(btrim(s.username), ''), 'Player') AS display_name,
            p.avatar_url,
            COALESCE(s.score, 0)::integer AS score,
            COALESCE(s.correct_count, 0)::integer AS correct_count,
            COALESCE(s.total_questions, 10)::integer AS total_questions,
            COALESCE(s.time_spent, 0)::integer AS time_spent,
            COALESCE(s.diamonds_earned, 0)::integer AS diamonds_earned,
            s.created_at
        FROM public.trivia_scores s
        JOIN public.profiles p ON p.id = s.user_id
        WHERE s.mode = 'daily'
          AND s.play_date = p_play_date
          AND s.server_verified = true
          AND COALESCE(p.is_horse, false) = false
          AND COALESCE(lower(p.status), 'active') NOT IN ('deleted', 'banned', 'suspended', 'disabled')
        ORDER BY
            s.user_id,
            COALESCE(s.score, 0) DESC,
            COALESCE(s.correct_count, 0) DESC,
            COALESCE(s.time_spent, 999999) ASC,
            s.created_at ASC
    ),
    ranked AS (
        SELECT
            RANK() OVER (
                ORDER BY
                    b.score DESC,
                    b.correct_count DESC,
                    CASE WHEN b.time_spent > 0 THEN b.time_spent ELSE 999999 END ASC
            )::integer AS rank,
            ROW_NUMBER() OVER (
                ORDER BY
                    b.score DESC,
                    b.correct_count DESC,
                    CASE WHEN b.time_spent > 0 THEN b.time_spent ELSE 999999 END ASC,
                    b.created_at ASC,
                    b.user_id ASC
            )::integer AS row_num,
            COUNT(*) OVER ()::integer AS total_finishers,
            b.*
        FROM best_per_user b
    ),
    paged AS (
        SELECT *
        FROM ranked
        ORDER BY row_num ASC
        LIMIT v_limit OFFSET v_offset
    ),
    viewer_row AS (
        SELECT *
        FROM ranked
        WHERE p_viewer_id IS NOT NULL AND user_id = p_viewer_id
        LIMIT 1
    )
    SELECT jsonb_build_object(
        'playDate', p_play_date,
        'totalFinishers', COALESCE((SELECT MAX(total_finishers) FROM ranked), 0),
        'entries', COALESCE(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'rank', pg.rank,
                    'userId', pg.user_id,
                    'username', pg.display_name,
                    'avatarUrl', pg.avatar_url,
                    'score', pg.score,
                    'correctCount', pg.correct_count,
                    'totalQuestions', pg.total_questions,
                    'timeSpent', pg.time_spent,
                    'diamondsEarned', pg.diamonds_earned,
                    'isViewer', (p_viewer_id IS NOT NULL AND pg.user_id = p_viewer_id)
                ) ORDER BY pg.row_num ASC
            ) FROM paged pg),
            '[]'::jsonb
        ),
        'viewer', (
            SELECT jsonb_build_object(
                'rank', vr.rank,
                'totalFinishers', vr.total_finishers,
                'score', vr.score,
                'correctCount', vr.correct_count,
                'totalQuestions', vr.total_questions,
                'timeSpent', vr.time_spent,
                'percentile', CASE
                    WHEN vr.total_finishers <= 1 THEN 100
                    ELSE LEAST(99, GREATEST(1, ROUND(((vr.total_finishers - vr.rank)::numeric / vr.total_finishers::numeric) * 100.0)::integer))
                END,
                'topPercent', CASE
                    WHEN vr.total_finishers <= 1 THEN 1
                    ELSE LEAST(100, GREATEST(1, CEIL((vr.rank::numeric / vr.total_finishers::numeric) * 100.0)::integer))
                END
            )
            FROM viewer_row vr
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_daily_leaderboard_v1(date, integer, integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_daily_leaderboard_v1(date, integer, integer, uuid) TO service_role;

-- 6. trivia_mode_leaderboard_v1:
--    - Replaces 2,000-row JS scan + 40 chunked profile queries
--    - Uses play_date CT calendar window for today/week/month consistency
--    - Exact totalPlayers, paginated entries, and exact viewer rank
CREATE FUNCTION public.trivia_mode_leaderboard_v1(
    p_mode text DEFAULT 'all',
    p_period text DEFAULT 'all',
    p_play_date date DEFAULT NULL,
    p_limit integer DEFAULT 50,
    p_offset integer DEFAULT 0,
    p_viewer_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_mode text := lower(btrim(COALESCE(p_mode, 'all')));
    v_period text := lower(btrim(COALESCE(p_period, 'all')));
    v_today date := COALESCE(p_play_date, (NOW() AT TIME ZONE 'America/Chicago')::date);
    v_start_date date := NULL;
    v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
    v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
    v_result jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF v_period = 'today' THEN
        v_start_date := v_today;
    ELSIF v_period = 'week' THEN
        v_start_date := v_today - 6;
    ELSIF v_period = 'month' THEN
        v_start_date := v_today - 29;
    END IF;

    WITH filtered AS (
        SELECT
            s.user_id,
            s.username AS score_username,
            COALESCE(s.score, 0)::integer AS score,
            COALESCE(s.correct_count, 0)::integer AS correct_count,
            COALESCE(s.total_questions, 10)::integer AS total_questions,
            COALESCE(s.time_spent, 0)::integer AS time_spent,
            COALESCE(s.diamonds_earned, 0)::integer AS diamonds_earned,
            s.mode,
            s.play_date,
            s.created_at
        FROM public.trivia_scores s
        JOIN public.profiles p ON p.id = s.user_id
        WHERE s.server_verified = true
          AND COALESCE(p.is_horse, false) = false
          AND COALESCE(lower(p.status), 'active') NOT IN ('deleted', 'banned', 'suspended', 'disabled')
          AND (v_mode = 'all' OR s.mode = v_mode)
          AND (
              v_start_date IS NULL
              OR COALESCE(s.play_date, (s.created_at AT TIME ZONE 'America/Chicago')::date) >= v_start_date
          )
    ),
    aggregated AS (
        SELECT
            f.user_id,
            COALESCE(NULLIF(btrim(p.username), ''), NULLIF(btrim(p.display_name), ''), MAX(NULLIF(btrim(f.score_username), '')), 'Player') AS display_name,
            p.avatar_url,
            SUM(f.score)::bigint AS total_score,
            MAX(f.score)::integer AS best_score,
            SUM(f.correct_count)::integer AS total_correct,
            SUM(f.total_questions)::integer AS total_questions,
            COUNT(*)::integer AS games_played,
            SUM(f.diamonds_earned)::integer AS total_diamonds,
            MIN(CASE WHEN f.time_spent > 0 THEN f.time_spent ELSE NULL END)::integer AS best_time_spent,
            MAX(f.created_at) AS last_played_at
        FROM filtered f
        JOIN public.profiles p ON p.id = f.user_id
        GROUP BY f.user_id, p.username, p.display_name, p.avatar_url
    ),
    ranked AS (
        SELECT
            RANK() OVER (
                ORDER BY
                    CASE WHEN v_mode = 'all' THEN a.total_score ELSE a.best_score::bigint END DESC,
                    a.total_correct DESC,
                    COALESCE(a.best_time_spent, 999999) ASC
            )::integer AS rank,
            ROW_NUMBER() OVER (
                ORDER BY
                    CASE WHEN v_mode = 'all' THEN a.total_score ELSE a.best_score::bigint END DESC,
                    a.total_correct DESC,
                    COALESCE(a.best_time_spent, 999999) ASC,
                    a.last_played_at ASC,
                    a.user_id ASC
            )::integer AS row_num,
            COUNT(*) OVER ()::integer AS total_players,
            a.*
        FROM aggregated a
    ),
    paged AS (
        SELECT *
        FROM ranked
        ORDER BY row_num ASC
        LIMIT v_limit OFFSET v_offset
    ),
    viewer_row AS (
        SELECT *
        FROM ranked
        WHERE p_viewer_id IS NOT NULL AND user_id = p_viewer_id
        LIMIT 1
    )
    SELECT jsonb_build_object(
        'mode', v_mode,
        'period', v_period,
        'totalPlayers', COALESCE((SELECT MAX(total_players) FROM ranked), 0),
        'entries', COALESCE(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'rank', pg.rank,
                    'userId', pg.user_id,
                    'username', pg.display_name,
                    'avatarUrl', pg.avatar_url,
                    'score', CASE WHEN v_mode = 'all' THEN pg.total_score ELSE pg.best_score::bigint END,
                    'totalScore', pg.total_score,
                    'bestScore', pg.best_score,
                    'correctCount', pg.total_correct,
                    'totalQuestions', pg.total_questions,
                    'accuracy', CASE WHEN pg.total_questions > 0 THEN ROUND((pg.total_correct::numeric / pg.total_questions::numeric) * 100.0)::integer ELSE 0 END,
                    'gamesPlayed', pg.games_played,
                    'diamondsEarned', pg.total_diamonds,
                    'timeSpent', COALESCE(pg.best_time_spent, 0),
                    'isViewer', (p_viewer_id IS NOT NULL AND pg.user_id = p_viewer_id)
                ) ORDER BY pg.row_num ASC
            ) FROM paged pg),
            '[]'::jsonb
        ),
        'viewer', (
            SELECT jsonb_build_object(
                'rank', vr.rank,
                'totalPlayers', vr.total_players,
                'score', CASE WHEN v_mode = 'all' THEN vr.total_score ELSE vr.best_score::bigint END,
                'totalScore', vr.total_score,
                'bestScore', vr.best_score,
                'correctCount', vr.total_correct,
                'gamesPlayed', vr.games_played
            )
            FROM viewer_row vr
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_mode_leaderboard_v1(text, text, date, integer, integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_mode_leaderboard_v1(text, text, date, integer, integer, uuid) TO service_role;

-- 7. trivia_pvp_rivalries_v1:
--    - Single-query human-only head-to-head rivalries grouped by opponent UUID
--    - Returns real opponentId + lastMatchId for one-tap rematch (zero 5x offset double-counting)
CREATE FUNCTION public.trivia_pvp_rivalries_v1(
    p_user_id uuid,
    p_limit integer DEFAULT 12
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 12), 1), 30);
    v_result jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF p_user_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'error', 'user_required');
    END IF;

    WITH matches AS (
        SELECT
            m.id AS match_id,
            CASE WHEN m.player1_id = p_user_id THEN m.player2_id ELSE m.player1_id END AS opponent_id,
            COALESCE(m.stake_amount, 0)::integer AS stake_amount,
            CASE WHEN m.player1_id = p_user_id THEN COALESCE(m.player1_score, 0) ELSE COALESCE(m.player2_score, 0) END AS my_score,
            CASE WHEN m.player1_id = p_user_id THEN COALESCE(m.player2_score, 0) ELSE COALESCE(m.player1_score, 0) END AS opp_score,
            m.winner_id,
            COALESCE(m.completed_at, m.created_at) AS settled_at
        FROM public.trivia_pvp_matches m
        WHERE (m.player1_id = p_user_id OR m.player2_id = p_user_id)
          AND m.status IN ('complete', 'completed', 'settled')
          AND COALESCE(m.match_kind, 'human_human') = 'human_human'
          AND m.horse_side IS NULL
          AND m.player1_id IS NOT NULL
          AND m.player2_id IS NOT NULL
          AND m.player1_id <> m.player2_id
    ),
    human_matches AS (
        SELECT
            mt.*,
            COALESCE(NULLIF(btrim(p.username), ''), NULLIF(btrim(p.display_name), ''), 'Player') AS opponent_name,
            p.avatar_url AS opponent_avatar
        FROM matches mt
        JOIN public.profiles p ON p.id = mt.opponent_id
        WHERE COALESCE(p.is_horse, false) = false
          AND COALESCE(lower(p.status), 'active') NOT IN ('deleted', 'banned', 'suspended', 'disabled')
    ),
    grouped AS (
        SELECT
            hm.opponent_id,
            MAX(hm.opponent_name) AS opponent_name,
            MAX(hm.opponent_avatar) AS opponent_avatar,
            COUNT(*)::integer AS matches_played,
            COUNT(*) FILTER (WHERE hm.winner_id = p_user_id)::integer AS wins,
            COUNT(*) FILTER (WHERE hm.winner_id = hm.opponent_id)::integer AS losses,
            COUNT(*) FILTER (WHERE hm.winner_id IS NULL)::integer AS ties,
            SUM(
                CASE
                    WHEN hm.winner_id = p_user_id THEN hm.stake_amount
                    WHEN hm.winner_id = hm.opponent_id THEN -hm.stake_amount
                    ELSE 0
                END
            )::integer AS net_diamonds,
            MAX(hm.settled_at) AS last_played_at,
            (ARRAY_AGG(hm.match_id ORDER BY hm.settled_at DESC, hm.match_id DESC))[1] AS last_match_id,
            (ARRAY_AGG(hm.stake_amount ORDER BY hm.settled_at DESC, hm.match_id DESC))[1] AS last_stake_amount
        FROM human_matches hm
        GROUP BY hm.opponent_id
        ORDER BY COUNT(*) DESC, MAX(hm.settled_at) DESC
        LIMIT v_limit
    )
    SELECT jsonb_build_object(
        'ok', true,
        'sampleSize', COALESCE((SELECT COUNT(*)::integer FROM human_matches), 0),
        'rivalries', COALESCE(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'opponentId', g.opponent_id,
                    'displayName', g.opponent_name,
                    'avatarUrl', g.opponent_avatar,
                    'matchesPlayed', g.matches_played,
                    'wins', g.wins,
                    'losses', g.losses,
                    'ties', g.ties,
                    'netDiamonds', g.net_diamonds,
                    'lastPlayedAt', g.last_played_at,
                    'lastMatchId', g.last_match_id,
                    'lastStakeAmount', g.last_stake_amount
                ) ORDER BY g.matches_played DESC, g.last_played_at DESC
            ) FROM grouped g),
            '[]'::jsonb
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_pvp_rivalries_v1(uuid, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_pvp_rivalries_v1(uuid, integer) TO service_role;

-- 8. trivia_pvp_ratings_leaderboard_v1:
--    - Single-query Elo leaderboard with exact human/deleted filtering and unbounded viewer rank
CREATE FUNCTION public.trivia_pvp_ratings_leaderboard_v1(
    p_include_horses boolean DEFAULT false,
    p_limit integer DEFAULT 50,
    p_offset integer DEFAULT 0,
    p_viewer_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
    v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
    v_result jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    WITH eligible AS (
        SELECT
            r.user_id,
            COALESCE(NULLIF(btrim(p.username), ''), NULLIF(btrim(p.display_name), ''), 'Player') AS display_name,
            p.avatar_url,
            COALESCE(p.is_horse, false) AS is_horse,
            COALESCE(r.elo, 1200)::integer AS elo,
            COALESCE(r.peak_elo, r.elo, 1200)::integer AS peak_elo,
            COALESCE(r.games_played, 0)::integer AS games_played,
            COALESCE(r.wins, 0)::integer AS wins,
            COALESCE(r.losses, 0)::integer AS losses,
            COALESCE(r.ties, 0)::integer AS ties,
            COALESCE(r.tier, 'bronze') AS tier,
            r.updated_at
        FROM public.trivia_pvp_ratings r
        JOIN public.profiles p ON p.id = r.user_id
        WHERE COALESCE(r.games_played, 0) > 0
          AND (p_include_horses IS TRUE OR COALESCE(p.is_horse, false) = false)
          AND COALESCE(lower(p.status), 'active') NOT IN ('deleted', 'banned', 'suspended', 'disabled')
    ),
    ranked AS (
        SELECT
            RANK() OVER (ORDER BY e.elo DESC, e.wins DESC, e.games_played DESC)::integer AS rank,
            ROW_NUMBER() OVER (ORDER BY e.elo DESC, e.wins DESC, e.games_played DESC, e.user_id ASC)::integer AS row_num,
            COUNT(*) OVER ()::integer AS total_rated,
            e.*
        FROM eligible e
    ),
    paged AS (
        SELECT *
        FROM ranked
        ORDER BY row_num ASC
        LIMIT v_limit OFFSET v_offset
    ),
    viewer_row AS (
        SELECT *
        FROM ranked
        WHERE p_viewer_id IS NOT NULL AND user_id = p_viewer_id
        LIMIT 1
    )
    SELECT jsonb_build_object(
        'totalRated', COALESCE((SELECT MAX(total_rated) FROM ranked), 0),
        'entries', COALESCE(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'rank', pg.rank,
                    'userId', pg.user_id,
                    'username', pg.display_name,
                    'avatarUrl', pg.avatar_url,
                    'elo', pg.elo,
                    'peakElo', pg.peak_elo,
                    'gamesPlayed', pg.games_played,
                    'wins', pg.wins,
                    'losses', pg.losses,
                    'ties', pg.ties,
                    'tier', pg.tier,
                    'isViewer', (p_viewer_id IS NOT NULL AND pg.user_id = p_viewer_id)
                ) ORDER BY pg.row_num ASC
            ) FROM paged pg),
            '[]'::jsonb
        ),
        'viewer', (
            SELECT jsonb_build_object(
                'rank', vr.rank,
                'totalRated', vr.total_rated,
                'elo', vr.elo,
                'peakElo', vr.peak_elo,
                'gamesPlayed', vr.games_played,
                'wins', vr.wins,
                'losses', vr.losses,
                'ties', vr.ties,
                'tier', vr.tier,
                'unrated', false
            )
            FROM viewer_row vr
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.trivia_pvp_ratings_leaderboard_v1(boolean, integer, integer, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_pvp_ratings_leaderboard_v1(boolean, integer, integer, uuid) TO service_role;
