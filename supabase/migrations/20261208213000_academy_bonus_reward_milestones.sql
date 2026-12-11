-- ═══════════════════════════════════════════════════════════════════════
-- 20261208213000_academy_bonus_reward_milestones.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (new service-role RPC; no existing object changes)
-- AUTHOR:      Claude (Poker Academy course audit, 2026-12-08)
-- AFFECTS:     public.record_academy_reward_milestone (new)
-- IRREVERSIBLE: no (DROP FUNCTION)
--
-- WHY:
--   The Academy paid Diamonds only for phase exams and the capstone. Two
--   bonus rewards now record a badge row: the first pass of each course
--   quiz ('academy_course_complete:<course>') and a perfect phase exam or
--   capstone ('academy_perfect_score:<exam>'). The badge row is the
--   learner's receipt; the Diamonds themselves come only from
--   award_diamonds_v2 with a per-target ledger reference.
--
-- HOW:
--   The row is inserted only when the named attempt is the caller's own
--   passing course quiz, or a passing phase exam or capstone with every
--   answer correct, and the key and badge match that attempt. A repeat
--   returns false. Executable by service_role only.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

CREATE FUNCTION public.record_academy_reward_milestone(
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
          (a.assessment_type = 'course_quiz' AND a.target_id ~ '^course-[1-5]-[1-4]$'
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

COMMIT;
