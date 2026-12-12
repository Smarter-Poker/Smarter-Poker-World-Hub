-- Wave H Master Upgrade: Composite Performance Indexes, Live Question Community Splits,
-- Empirical Difficulty Telemetry, 1 PM Matinee vs. 8 PM Nightly Health Digest, and
-- Settled Tournament Highlight Reel RPCs (2026-12-12).
--
-- Purely additive migration: zero mutations to existing functions, zero table locks
-- beyond standard index creation, strict SECURITY DEFINER + service_role-only ACLs.

-- 1. Composite Performance Indexes (verified missing against live pg_indexes on 2026-12-12)
CREATE INDEX IF NOT EXISTS idx_trivia_user_question_history_user_seen
    ON public.trivia_user_question_history (user_id, seen_at DESC);

CREATE INDEX IF NOT EXISTS idx_trivia_session_results_user_created
    ON public.trivia_session_results (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trivia_session_results_mode_created
    ON public.trivia_session_results (mode, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trivia_question_reports_state_created
    ON public.trivia_question_reports (state, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_trivia_tournament_play_attempts_t_r_p
    ON public.trivia_tournament_play_attempts (tournament_id, round_number, participant_id);

-- 2. Live Question Community Split RPC (returns real aggregate option pick % ONLY when >= 25 answers)
CREATE FUNCTION public.trivia_question_community_split_v1(
    p_question_ids uuid[]
)
RETURNS TABLE (
    question_id uuid,
    total_answers integer,
    correct_answers integer,
    correct_pct numeric,
    option_counts jsonb,
    option_pcts jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    WITH requested AS (
        SELECT DISTINCT qid
        FROM unnest(COALESCE(p_question_ids, ARRAY[]::uuid[])) AS qid
        LIMIT 25
    ),
    agg AS (
        SELECT
            e.question_id,
            COUNT(*)::integer AS total_answers,
            COUNT(*) FILTER (WHERE e.was_correct IS TRUE)::integer AS correct_answers,
            COUNT(*) FILTER (WHERE e.original_index = 0)::integer AS c0,
            COUNT(*) FILTER (WHERE e.original_index = 1)::integer AS c1,
            COUNT(*) FILTER (WHERE e.original_index = 2)::integer AS c2,
            COUNT(*) FILTER (WHERE e.original_index = 3)::integer AS c3
        FROM public.trivia_question_result_events e
        JOIN requested r ON r.qid = e.question_id
        WHERE COALESCE(e.was_skipped, false) = false
          AND e.original_index BETWEEN 0 AND 3
        GROUP BY e.question_id
        HAVING COUNT(*) >= 25
    )
    SELECT
        a.question_id,
        a.total_answers,
        a.correct_answers,
        ROUND((a.correct_answers::numeric / NULLIF(a.total_answers, 0)) * 100.0, 1) AS correct_pct,
        jsonb_build_array(a.c0, a.c1, a.c2, a.c3) AS option_counts,
        jsonb_build_array(
            ROUND((a.c0::numeric / NULLIF(a.total_answers, 0)) * 100.0, 1),
            ROUND((a.c1::numeric / NULLIF(a.total_answers, 0)) * 100.0, 1),
            ROUND((a.c2::numeric / NULLIF(a.total_answers, 0)) * 100.0, 1),
            ROUND((a.c3::numeric / NULLIF(a.total_answers, 0)) * 100.0, 1)
        ) AS option_pcts
    FROM agg a;
$$;

-- 3. Empirical Question Telemetry & Difficulty Calibration RPC (Admin Ops)
CREATE FUNCTION public.trivia_question_telemetry_v1(
    p_limit integer DEFAULT 60
)
RETURNS TABLE (
    question_id uuid,
    category text,
    labeled_difficulty text,
    empirical_difficulty text,
    difficulty_mismatched boolean,
    question text,
    total_answers integer,
    accuracy_pct numeric,
    median_response_ms integer,
    dead_distractor_count integer,
    reports_24h integer,
    report_spike boolean,
    option_pcts jsonb
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    WITH ev AS (
        SELECT
            e.question_id,
            COUNT(*)::integer AS total_answers,
            COUNT(*) FILTER (WHERE e.was_correct IS TRUE)::integer AS correct_answers,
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
            CASE
                WHEN (ev.correct_answers::numeric / NULLIF(ev.total_answers, 0)) >= 0.72 THEN 'easy'
                WHEN (ev.correct_answers::numeric / NULLIF(ev.total_answers, 0)) <= 0.38 THEN 'hard'
                ELSE 'medium'
            END AS empirical_difficulty,
            q.question,
            ev.total_answers,
            ROUND((ev.correct_answers::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1) AS accuracy_pct,
            COALESCE(rt.median_response_ms, 0) AS median_response_ms,
            CASE
                WHEN ev.total_answers >= 40 THEN (
                    (CASE WHEN q.correct_index <> 0 AND (ev.c0::numeric / ev.total_answers) < 0.02 THEN 1 ELSE 0 END) +
                    (CASE WHEN q.correct_index <> 1 AND (ev.c1::numeric / ev.total_answers) < 0.02 THEN 1 ELSE 0 END) +
                    (CASE WHEN q.correct_index <> 2 AND (ev.c2::numeric / ev.total_answers) < 0.02 THEN 1 ELSE 0 END) +
                    (CASE WHEN q.correct_index <> 3 AND (ev.c3::numeric / ev.total_answers) < 0.02 THEN 1 ELSE 0 END)
                )
                ELSE 0
            END AS dead_distractor_count,
            COALESCE(rep.reports_24h, 0) AS reports_24h,
            (COALESCE(rep.reports_24h, 0) >= 2) AS report_spike,
            jsonb_build_array(
                ROUND((ev.c0::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1),
                ROUND((ev.c1::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1),
                ROUND((ev.c2::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1),
                ROUND((ev.c3::numeric / NULLIF(ev.total_answers, 0)) * 100.0, 1)
            ) AS option_pcts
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
        s.total_answers,
        s.accuracy_pct,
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
$$;

-- 4. Side-by-Side 1:00 PM CT Matinee vs. 8:00 PM CT Nightly Daily Health Digest RPC
CREATE FUNCTION public.trivia_daily_slot_health_digest_v1(
    p_days integer DEFAULT 7
)
RETURNS TABLE (
    tournament_id uuid,
    local_date date,
    slot_key text,
    slot_label text,
    lifecycle_state text,
    human_entrants integer,
    total_entrants integer,
    seat_ticket_redemptions integer,
    prize_pool integer,
    rounds_completed integer,
    avg_tiebreak_ms integer,
    settled_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    WITH recent AS (
        SELECT t.*
        FROM public.trivia_tournaments t
        WHERE t.start_time >= NOW() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 7), 1), 30))
          AND t.start_time <= NOW() + INTERVAL '2 hours'
        ORDER BY t.start_time DESC
        LIMIT 60
    ),
    ent AS (
        SELECT
            e.tournament_id,
            COUNT(*) FILTER (WHERE e.entry_state = 'entered' AND e.participant_kind = 'human')::integer AS human_entrants,
            COUNT(*) FILTER (WHERE e.entry_state = 'entered')::integer AS total_entrants,
            COUNT(*) FILTER (WHERE e.entry_state = 'entered' AND e.funding_source = 'seat_ticket')::integer AS seat_ticket_redemptions
        FROM public.trivia_tournament_entrants e
        JOIN recent r ON r.id = e.tournament_id
        GROUP BY e.tournament_id
    ),
    rnd AS (
        SELECT
            br.tournament_id,
            COUNT(*) FILTER (WHERE br.status = 'closed')::integer AS rounds_completed
        FROM public.trivia_tournament_bracket_rounds br
        JOIN recent r ON r.id = br.tournament_id
        GROUP BY br.tournament_id
    ),
    res AS (
        SELECT
            tr.tournament_id,
            ROUND(AVG(NULLIF(tr.tiebreak_ms_total, 0)))::integer AS avg_tiebreak_ms
        FROM public.trivia_tournament_results tr
        JOIN recent r ON r.id = tr.tournament_id
        WHERE tr.participant_kind = 'human'
        GROUP BY tr.tournament_id
    )
    SELECT
        r.id AS tournament_id,
        r.scheduled_local_date AS local_date,
        CASE
            WHEN COALESCE(r.schedule_key, '') LIKE 'matinee:%' OR r.scheduled_local_time = TIME '13:00:00' THEN 'matinee'
            ELSE 'nightly'
        END AS slot_key,
        CASE
            WHEN COALESCE(r.schedule_key, '') LIKE 'matinee:%' OR r.scheduled_local_time = TIME '13:00:00' THEN '1:00 PM CT Matinee'
            ELSE '8:00 PM CT Nightly'
        END AS slot_label,
        r.lifecycle_state,
        COALESCE(ent.human_entrants, 0) AS human_entrants,
        COALESCE(ent.total_entrants, 0) AS total_entrants,
        COALESCE(ent.seat_ticket_redemptions, 0) AS seat_ticket_redemptions,
        COALESCE(r.prize_pool, 0) AS prize_pool,
        COALESCE(rnd.rounds_completed, 0) AS rounds_completed,
        COALESCE(res.avg_tiebreak_ms, 0) AS avg_tiebreak_ms,
        r.settled_at
    FROM recent r
    LEFT JOIN ent ON ent.tournament_id = r.id
    LEFT JOIN rnd ON rnd.tournament_id = r.id
    LEFT JOIN res ON res.tournament_id = r.id
    ORDER BY r.start_time DESC;
$$;

-- 5. Settled Tournament Highlight Reel RPC (Toughest Question, Fastest Draw, Biggest Upset, Double-Header)
CREATE FUNCTION public.trivia_tournament_highlights_v1(
    p_tournament_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_t public.trivia_tournaments%ROWTYPE;
    v_toughest jsonb := NULL;
    v_fastest jsonb := NULL;
    v_upset jsonb := NULL;
    v_double_header_count integer := 0;
BEGIN
    SELECT * INTO v_t FROM public.trivia_tournaments WHERE id = p_tournament_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('found', false);
    END IF;

    -- Toughest question in this tournament's sessions (lowest accuracy % with >= 5 answers)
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
        GROUP BY sa.question_id
        HAVING COUNT(*) >= 5
        ORDER BY (COUNT(*) FILTER (WHERE sa.is_correct IS TRUE))::numeric / NULLIF(COUNT(*), 0) ASC, COUNT(*) DESC
        LIMIT 1
    ) stats
    JOIN public.trivia_questions q ON q.id = stats.question_id;

    -- Fastest draw (deep-run entrant with lowest average tiebreak_ms across >= 3 match wins)
    SELECT jsonb_build_object(
        'entrantId', tr.entrant_id,
        'displayName', tr.display_name,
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

    -- Biggest upset (largest positive seed gap where underdog defeated higher seed)
    SELECT jsonb_build_object(
        'roundNumber', m.round_number,
        'winnerName', w.display_name,
        'winnerSeed', w.seed_number,
        'loserName', l.display_name,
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

    -- Double-Header players (humans who entered BOTH 1 PM Matinee and 8 PM Nightly on same local date)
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

-- Strict least-privilege ACLs: service_role only (all browser access flows through verified API routes)
REVOKE ALL ON FUNCTION public.trivia_question_community_split_v1(uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_question_community_split_v1(uuid[]) TO service_role;

REVOKE ALL ON FUNCTION public.trivia_question_telemetry_v1(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_question_telemetry_v1(integer) TO service_role;

REVOKE ALL ON FUNCTION public.trivia_daily_slot_health_digest_v1(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_daily_slot_health_digest_v1(integer) TO service_role;

REVOKE ALL ON FUNCTION public.trivia_tournament_highlights_v1(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_tournament_highlights_v1(uuid) TO service_role;
