BEGIN;

-- The immutable passing attempt identifies the account, award and date. A
-- badge and its one-time shield must either both commit or both roll back.
CREATE FUNCTION public.record_academy_pass_milestone(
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
          (a.assessment_type = 'phase_exam' AND a.target_id ~ '^phase-[1-5]$'
           AND p_milestone_key = replace(a.target_id, 'phase-', 'academy_phase_') || '_complete')
          OR (a.assessment_type = 'capstone' AND a.target_id = 'capstone'
              AND p_milestone_key = 'academy_zero_to_hero_graduate')
      );
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Academy milestone requires its recorded passing attempt' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.academy_milestones
        (user_id, milestone_key, badge_slug, diamonds_awarded, award_reason, awarded_at)
    VALUES (p_user_id, p_milestone_key, p_badge_slug, p_diamonds_awarded, p_award_reason, earned_at)
    ON CONFLICT (user_id, milestone_key) DO NOTHING
    RETURNING id INTO new_milestone;
    IF new_milestone IS NULL THEN
        RETURN false;
    END IF;

    UPDATE public.academy_enrollments
    SET streak_shields = least(5, streak_shields + 1)
    WHERE user_id = p_user_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Academy enrollment required for a milestone' USING ERRCODE = '23503';
    END IF;

    RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.record_academy_pass_milestone(uuid, uuid, text, text, integer, text)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_academy_pass_milestone(uuid, uuid, text, text, integer, text)
    TO service_role;

COMMIT;
