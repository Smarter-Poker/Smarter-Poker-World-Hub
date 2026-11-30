-- ============================================================================
-- trivia_eligibility_view_explicit_access
--
-- WHAT: states the access boundary of public.trivia_question_eligibility_v1,
--   which 20261130040706_trivia_eligibility_requires_full_review recreated.
--   CREATE OR REPLACE VIEW keeps existing grants, and the live ACL before and
--   after that migration was {postgres=arwdDxtm, service_role=r}: only the
--   service role may read it. This restates exactly that, so the boundary is
--   explicit in the change set (scripts/ci/check-explicit-table-access.mjs)
--   and no longer relies on implicit grants Supabase stops supplying.
-- ============================================================================

REVOKE ALL ON public.trivia_question_eligibility_v1 FROM public, anon, authenticated, service_role;
GRANT SELECT ON public.trivia_question_eligibility_v1 TO service_role;
