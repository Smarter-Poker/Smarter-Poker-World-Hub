-- ============================================================================
-- trivia_answer_stats_explicit_service_role_grants
--
-- WHAT: public.trivia_question_answer_stats (20261201191122) gets the explicit grant pattern
--   the repo's pre-push gate requires: REVOKE ALL from service_role, then GRANT only SELECT.
--
-- WHY: Supabase grants new tables to service_role by default; 191122 revoked PUBLIC, anon
--   and authenticated but left service_role's default write grants in place. Nothing needs
--   them: the only writer is the SECURITY DEFINER trigger trivia_answer_stats_track_v1.
-- ============================================================================
REVOKE ALL ON public.trivia_question_answer_stats FROM service_role;
GRANT SELECT ON public.trivia_question_answer_stats TO service_role;
