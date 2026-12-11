-- ═══════════════════════════════════════════════════════════════════════
-- 20261209234217_academy_course2_rewards.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3 (new Diamond reward rows; new service-role RPC)
-- AUTHOR:      Claude (Poker Academy Course 2, 2026-12-09)
-- AFFECTS:     public.diamond_reward_catalog (2 rows),
--              public.record_academy_course2_milestone (new)
-- IRREVERSIBLE: no (rollback section below)
--
-- WHY:
--   Poker Academy Course 2 ("From First Session To Winning Player", Days
--   31-60) opens for Course 1 graduates. It pays modest Diamonds for getting
--   things right: 5 for the first pass of each of the 4 unit quizzes and 50
--   for passing the final exam, 70 in total. Amounts are resolved only on
--   the server by award_diamonds_v2 from these catalog rows; the ledger
--   reference '<action>:<target>:<user>' pays each target once, ever.
--
-- HOW:
--   - Upsert two catalog rows, not counted toward the daily cap, like the
--     Course 1 Academy rewards. The final exam is lifetime (one target).
--   - record_academy_course2_milestone inserts the badge receipt only when
--     the named attempt is the caller's own passing Course 2 attempt with
--     the matching key and badge, and the caller has graduated from Course
--     1 (graduated_at and certificate_code). A repeat returns false.
--     Executable by service_role only. The API records the receipt before
--     any Diamond moves; until this file is installed the API reports the
--     reward as pending and the next pass pays it.
--   - No table changes: Course 2 stores lesson progress, attempts and
--     milestones in the existing Academy tables under ids Course 1 never
--     uses (lesson-c2-*, c2-unit-*, c2-final). academy_lesson_progress has
--     no CHECK on lesson_id or course_id, and the attempts use the existing
--     'course_quiz' and 'phase_exam' assessment types.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.award_diamonds_v2(uuid,text,text,text,jsonb)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: public.award_diamonds_v2 is missing';
    END IF;
    IF to_regclass('public.academy_milestones') IS NULL OR to_regclass('public.academy_assessment_attempts') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: the Academy tables are missing';
    END IF;
END $$;

INSERT INTO public.diamond_reward_catalog
    (action_key, diamonds, max_per_day, counts_toward_daily_cap, lifetime, category, active)
VALUES
    ('academy_course2_unit_complete',   5, 4, false, false, 'training', true),
    ('academy_course2_final_complete', 50, 1, false, true,  'training', true)
ON CONFLICT (action_key) DO UPDATE SET
    diamonds                = EXCLUDED.diamonds,
    max_per_day             = EXCLUDED.max_per_day,
    counts_toward_daily_cap = EXCLUDED.counts_toward_daily_cap,
    lifetime                = EXCLUDED.lifetime,
    category                = EXCLUDED.category,
    active                  = EXCLUDED.active,
    updated_at              = NOW();

CREATE FUNCTION public.record_academy_course2_milestone(
    p_user_id uuid,
    p_attempt_id uuid,
    p_milestone_key text,
    p_badge_slug text,
    p_diamonds_awarded integer,
    p_award_reason text
) RETURNS boolean
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
DECLARE
    earned_at timestamptz;
    new_milestone uuid;
BEGIN
    SELECT a.graded_at INTO earned_at
    FROM public.academy_assessment_attempts AS a
    JOIN public.academy_enrollments AS e ON e.user_id = a.user_id
    WHERE a.id = p_attempt_id AND a.user_id = p_user_id AND a.passed
      AND e.graduated_at IS NOT NULL AND e.certificate_code IS NOT NULL
      AND (
          (a.assessment_type = 'course_quiz' AND a.target_id ~ '^c2-unit-[a-d]$'
           AND p_milestone_key = 'academy_course2_unit_complete:' || a.target_id
           AND p_badge_slug = 'course2-unit-complete')
          OR (a.assessment_type = 'phase_exam' AND a.target_id = 'c2-final'
              AND p_milestone_key = 'academy_course2_final_complete:c2-final'
              AND p_badge_slug = 'course2-graduate')
      );
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Course 2 reward requires its recorded qualifying attempt' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.academy_milestones
        (user_id, milestone_key, badge_slug, diamonds_awarded, award_reason, awarded_at)
    VALUES (p_user_id, p_milestone_key, p_badge_slug, greatest(p_diamonds_awarded, 0), p_award_reason, earned_at)
    ON CONFLICT (user_id, milestone_key) DO NOTHING
    RETURNING id INTO new_milestone;

    RETURN new_milestone IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.record_academy_course2_milestone(uuid, uuid, text, text, integer, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_academy_course2_milestone(uuid, uuid, text, text, integer, text)
    TO service_role;

DO $$
BEGIN
    IF (SELECT count(*) FROM public.diamond_reward_catalog
        WHERE (action_key, diamonds) IN (('academy_course2_unit_complete', 5), ('academy_course2_final_complete', 50))
          AND active AND NOT counts_toward_daily_cap) <> 2 THEN
        RAISE EXCEPTION 'post-apply failed: the Course 2 reward rows are not in place';
    END IF;
    IF has_function_privilege('authenticated',
        'public.record_academy_course2_milestone(uuid,uuid,text,text,integer,text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: authenticated can execute the Course 2 reward receipt';
    END IF;
    IF NOT has_function_privilege('service_role',
        'public.record_academy_course2_milestone(uuid,uuid,text,text,integer,text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: service_role cannot execute the Course 2 reward receipt';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste):
--   BEGIN;
--   DROP FUNCTION IF EXISTS public.record_academy_course2_milestone(uuid, uuid, text, text, integer, text);
--   UPDATE public.diamond_reward_catalog SET active = false, updated_at = NOW()
--    WHERE action_key IN ('academy_course2_unit_complete', 'academy_course2_final_complete');
--   COMMIT;
-- Course 2 rewards then report pending and are paid on the next pass once reinstalled.
