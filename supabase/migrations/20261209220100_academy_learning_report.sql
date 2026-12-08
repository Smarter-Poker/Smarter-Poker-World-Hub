-- ═══════════════════════════════════════════════════════════════════════
-- 20261209220100_academy_learning_report.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (new read-only service-role RPC; no existing object changes)
-- AUTHOR:      Claude (Poker Academy owner learning report, 2026-12-09)
-- AFFECTS:     public.academy_learning_report (new)
-- IRREVERSIBLE: no (DROP FUNCTION public.academy_learning_report(timestamptz, text[]))
--
-- WHY:
--   The owner's Academy analytics page answers two questions: where
--   learners stop in the course, and which graded questions they miss most.
--   Both need every learner's lesson rows and every graded answer. Pulling
--   those rows into an API request does not scale, so the counting happens
--   here and the request receives one small aggregate.
--
-- HOW:
--   One STABLE SQL function returns jsonb with three lists:
--     lessons:   per lesson_id, learners who reached it (any progress row),
--                completed it, and of those who completed it, how many
--                reached the next lesson in p_lesson_order (the curriculum
--                order is passed in by the caller so it lives in one place,
--                src/content/academy/curriculum.js).
--     questions: per (questionId, versionId) from submitted_answers of
--                graded attempts since p_since (warm-ups excluded, they
--                re-ask questions already missed), answers and misses. The
--                caller keeps only versionIds of the current bank release.
--     vault:     per question_id, open (unmastered) Mistake Vault cards.
--   No user id, name or answer text leaves the function. Executable by
--   service_role only. The API degrades to bounded paged reads when this
--   function is absent, so it can be installed at any time.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regclass('public.academy_lesson_progress') IS NULL
       OR to_regclass('public.academy_assessment_attempts') IS NULL
       OR to_regclass('public.academy_review_queue') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: an Academy table is missing';
    END IF;
END $$;

CREATE FUNCTION public.academy_learning_report(p_since timestamptz, p_lesson_order text[])
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = ''
AS $$
    WITH ord AS (
        SELECT t.lesson_id, t.n
        FROM unnest(COALESCE(p_lesson_order, ARRAY[]::text[])) WITH ORDINALITY AS t(lesson_id, n)
    ),
    nxt AS (
        SELECT o.lesson_id, n2.lesson_id AS next_lesson_id
        FROM ord AS o
        JOIN ord AS n2 ON n2.n = o.n + 1
    ),
    lesson_counts AS (
        SELECT p.lesson_id,
               count(*) AS reached,
               count(*) FILTER (WHERE p.status = 'completed') AS completed
        FROM public.academy_lesson_progress AS p
        GROUP BY p.lesson_id
    ),
    continued AS (
        SELECT x.lesson_id, count(*) AS continued
        FROM nxt AS x
        JOIN public.academy_lesson_progress AS p
          ON p.lesson_id = x.lesson_id AND p.status = 'completed'
        JOIN public.academy_lesson_progress AS q
          ON q.user_id = p.user_id AND q.lesson_id = x.next_lesson_id
        GROUP BY x.lesson_id
    ),
    answers AS (
        SELECT e->>'questionId' AS question_id,
               e->>'versionId' AS version_id,
               (e->>'isCorrect')::boolean AS is_correct
        FROM public.academy_assessment_attempts AS a
        CROSS JOIN LATERAL jsonb_array_elements(
            CASE WHEN jsonb_typeof(a.submitted_answers) = 'array'
                 THEN a.submitted_answers ELSE '[]'::jsonb END
        ) AS e
        WHERE a.assessment_type <> 'warmup'
          AND a.graded_at >= p_since
          AND jsonb_typeof(e->'questionId') = 'string'
          AND jsonb_typeof(e->'isCorrect') = 'boolean'
    ),
    question_counts AS (
        SELECT question_id, version_id,
               count(*) AS attempts,
               count(*) FILTER (WHERE NOT is_correct) AS misses
        FROM answers
        GROUP BY question_id, version_id
    ),
    vault AS (
        SELECT r.question_id, count(*) AS open_cards
        FROM public.academy_review_queue AS r
        WHERE r.mastered_at IS NULL
        GROUP BY r.question_id
    )
    SELECT jsonb_build_object(
        'lessons', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'lesson_id', c.lesson_id,
                'reached', c.reached,
                'completed', c.completed,
                'continued', COALESCE(k.continued, 0)))
            FROM lesson_counts AS c
            LEFT JOIN continued AS k ON k.lesson_id = c.lesson_id
        ), '[]'::jsonb),
        'questions', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'question_id', q.question_id,
                'version_id', q.version_id,
                'attempts', q.attempts,
                'misses', q.misses))
            FROM question_counts AS q
        ), '[]'::jsonb),
        'vault', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                'question_id', v.question_id,
                'open', v.open_cards))
            FROM vault AS v
        ), '[]'::jsonb)
    );
$$;

REVOKE ALL ON FUNCTION public.academy_learning_report(timestamptz, text[])
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.academy_learning_report(timestamptz, text[])
    TO service_role;

DO $$
DECLARE
    report jsonb;
BEGIN
    IF has_function_privilege('anon', 'public.academy_learning_report(timestamptz, text[])', 'EXECUTE')
       OR has_function_privilege('authenticated', 'public.academy_learning_report(timestamptz, text[])', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: academy_learning_report is executable by a browser role';
    END IF;
    IF NOT has_function_privilege('service_role', 'public.academy_learning_report(timestamptz, text[])', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: service_role cannot execute academy_learning_report';
    END IF;
    report := public.academy_learning_report(now() - interval '1 day', ARRAY['lesson-1-1-1', 'lesson-1-1-2']);
    IF jsonb_typeof(report->'lessons') <> 'array'
       OR jsonb_typeof(report->'questions') <> 'array'
       OR jsonb_typeof(report->'vault') <> 'array' THEN
        RAISE EXCEPTION 'post-apply failed: academy_learning_report returned an unexpected shape';
    END IF;
END $$;

COMMIT;
