-- Trivia PvP First Match Free, part 3: explicit table access.
--
-- trivia_pvp_first_match_grants is written only inside the SECURITY DEFINER
-- binding path (trivia_pvp__bind_match) and read by the definer DTO functions.
-- service_role keeps SELECT for read-only proofs and nothing else; anon,
-- authenticated and PUBLIC have no access (already revoked in part 1).
--
-- ROLLBACK: GRANT the previous service_role privileges back; not needed by any caller.

BEGIN;

REVOKE ALL ON public.trivia_pvp_first_match_grants FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON public.trivia_pvp_first_match_grants TO service_role;

DO $post$
BEGIN
    IF has_table_privilege('service_role', 'public.trivia_pvp_first_match_grants', 'INSERT')
       OR has_table_privilege('service_role', 'public.trivia_pvp_first_match_grants', 'UPDATE')
       OR has_table_privilege('service_role', 'public.trivia_pvp_first_match_grants', 'DELETE')
       OR NOT has_table_privilege('service_role', 'public.trivia_pvp_first_match_grants', 'SELECT')
       OR has_table_privilege('authenticated', 'public.trivia_pvp_first_match_grants', 'SELECT')
       OR has_table_privilege('anon', 'public.trivia_pvp_first_match_grants', 'SELECT') THEN
        RAISE EXCEPTION 'post-check: trivia_pvp_first_match_grants access is not service_role SELECT only';
    END IF;
END $post$;

COMMIT;
