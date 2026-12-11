-- ═══════════════════════════════════════════════════════════════════════
-- 20261209220000_academy_course_testout_reward_receipt.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (replaces one service-role RPC body; signature unchanged)
-- AUTHOR:      Claude (Poker Academy course test-out, 2026-12-09)
-- AFFECTS:     public.record_academy_reward_milestone (CREATE OR REPLACE)
-- IRREVERSIBLE: no (rollback section below restores the course_quiz-only body)
--
-- WHY:
--   Experienced players can now test out of the course they are reading:
--   the official course quiz questions, graded on the server at 90%. A
--   passed test-out counts as passing that course quiz, so it earns the
--   same course-complete reward ('academy_course_complete:<course>').
--   The receipt function from 20261208213000 only accepts a course_quiz
--   attempt and refuses a course_testout attempt with 22023. Until this
--   file is installed the grader records nothing and pays nothing for a
--   test-out; the reward stays pending and the next pass of that course
--   quiz pays it.
--
-- HOW:
--   Same function, same signature and grants. The course branch accepts an
--   assessment_type of 'course_quiz' or 'course_testout'. The milestone key
--   is still 'academy_course_complete:' || target_id, unique per
--   (user_id, milestone_key), so a course quiz and a test-out of the same
--   course share one receipt, and award_diamonds_v2's per-target ledger
--   reference pays the course once, ever.
--
-- INSTALLED BODY PIN:
--   This file replaces a function, so it must prove which body it replaces
--   (__tests__/a-replaced-function-pins-its-installed-body.law.test.mjs).
--   The pre-flight below was added to this file after it was installed on
--   2026-12-08 at 22:13 UTC (schema_migrations 20261208221335); the installed
--   transaction did not carry it. The only body it ever replaced is the one
--   installed by 20261208213000 (schema_migrations 20261208203953), whose
--   md5(pg_get_functiondef(...)) is 0c921df43cb0186d50a42fd44d623551. That
--   value was derived read-only: the live definition with its prosrc swapped
--   for the recorded 20261208203953 source, the same extraction reproducing
--   the live body exactly. No other migration in either repository has
--   installed this function. A replay now stops here, as it should.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
BEGIN
    IF to_regprocedure('public.record_academy_reward_milestone(uuid,uuid,text,text,integer,text)') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: install 20261208213000_academy_bonus_reward_milestones first';
    END IF;
    IF md5(pg_get_functiondef('public.record_academy_reward_milestone(uuid,uuid,text,text,integer,text)'::regprocedure))
       IS DISTINCT FROM '0c921df43cb0186d50a42fd44d623551' THEN
        RAISE EXCEPTION 'pre-flight failed: record_academy_reward_milestone is not the body 20261208213000 installed; read it before replacing it';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'academy_assessment_attempts_assessment_type_check'
          AND pg_get_constraintdef(oid) LIKE '%course_testout%'
    ) THEN
        RAISE EXCEPTION 'pre-flight failed: academy_assessment_attempts does not accept course_testout';
    END IF;
END $$;

CREATE OR REPLACE FUNCTION public.record_academy_reward_milestone(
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
    WHERE a.id = p_attempt_id AND a.user_id = p_user_id AND a.passed
      AND (
          (a.assessment_type IN ('course_quiz', 'course_testout') AND a.target_id ~ '^course-[1-5]-[1-4]$'
           AND p_milestone_key = 'academy_course_complete:' || a.target_id
           AND p_badge_slug = 'course-complete')
          OR (a.assessment_type IN ('phase_exam', 'capstone')
              AND (a.target_id ~ '^phase-[1-5]$' OR (a.assessment_type = 'capstone' AND a.target_id = 'capstone'))
              AND a.total_count > 0 AND a.correct_count = a.total_count
              AND p_milestone_key = 'academy_perfect_score:' || a.target_id
              AND p_badge_slug = 'perfect-score')
      );
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Academy reward requires its recorded qualifying attempt' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.academy_milestones
        (user_id, milestone_key, badge_slug, diamonds_awarded, award_reason, awarded_at)
    VALUES (p_user_id, p_milestone_key, p_badge_slug, greatest(p_diamonds_awarded, 0), p_award_reason, earned_at)
    ON CONFLICT (user_id, milestone_key) DO NOTHING
    RETURNING id INTO new_milestone;

    RETURN new_milestone IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.record_academy_reward_milestone(uuid, uuid, text, text, integer, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_academy_reward_milestone(uuid, uuid, text, text, integer, text)
    TO service_role;

DO $$
BEGIN
    IF position('course_testout' IN pg_get_functiondef(
        'public.record_academy_reward_milestone(uuid,uuid,text,text,integer,text)'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-apply failed: the reward receipt does not accept course_testout';
    END IF;
    IF has_function_privilege('authenticated',
        'public.record_academy_reward_milestone(uuid,uuid,text,text,integer,text)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-apply failed: authenticated can execute the reward receipt';
    END IF;
END $$;

COMMIT;

-- ROLLBACK (copy-paste): re-run the CREATE FUNCTION body from
-- 20261208213000_academy_bonus_reward_milestones.sql as CREATE OR REPLACE
-- FUNCTION. Test-out rewards then fall back to pending, paid on the next
-- course quiz pass.
