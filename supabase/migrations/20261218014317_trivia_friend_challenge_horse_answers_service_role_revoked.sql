-- ═══════════════════════════════════════════════════════════════════════
-- 20261218014317_trivia_friend_challenge_horse_answers_service_role_revoked.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        1 (privilege tightening)
-- AUTHOR:      Claude (Trivia PvP lane), owner authority 2026-12-17
-- AFFECTS:     privileges on trivia_friend_challenge_horse_answers
-- IRREVERSIBLE: no (rollback below)
--
-- WHY (ledger 187): the table was created with RLS and no grant to anon or
--   authenticated, but service_role kept Supabase's default table grants. No
--   caller needs them: only the SECURITY DEFINER functions of 20261217234421
--   and 20261218000421 (owned by postgres) read or write it, and the API reaches
--   it only through them. The explicit-table-access gate requires every new
--   table to revoke all from service_role and grant only what is needed:
--   nothing here.
--
-- INSTALLED: 2026-12-18 01:43 UTC as 20261218014317; the definer functions were then
--   called as service_role and answered normally.
--
-- ROLLBACK (pasteable):
-- BEGIN;
-- GRANT SELECT, INSERT, UPDATE, DELETE ON public.trivia_friend_challenge_horse_answers TO service_role;
-- COMMIT;
-- ═══════════════════════════════════════════════════════════════════════

REVOKE ALL ON public.trivia_friend_challenge_horse_answers FROM service_role;

DO $post$
BEGIN
    IF has_table_privilege('service_role', 'public.trivia_friend_challenge_horse_answers', 'SELECT')
       OR has_table_privilege('service_role', 'public.trivia_friend_challenge_horse_answers', 'INSERT')
       OR has_table_privilege('service_role', 'public.trivia_friend_challenge_horse_answers', 'UPDATE')
       OR has_table_privilege('service_role', 'public.trivia_friend_challenge_horse_answers', 'DELETE') THEN
        RAISE EXCEPTION 'post-check failed: service_role still holds a table privilege';
    END IF;
    IF (SELECT pg_get_userbyid(proowner) FROM pg_proc
         WHERE oid = 'public.trivia_friend_challenge__horse_answer(uuid, boolean)'::regprocedure) <> 'postgres'
       OR NOT has_function_privilege('service_role', 'public.trivia_friend_challenge_horse_answers_due_v1(uuid, text, integer, boolean)', 'EXECUTE')
       OR NOT has_function_privilege('service_role', 'public.trivia_friend_challenge_horse_acceptances_announce_v1(uuid, text, integer)', 'EXECUTE') THEN
        RAISE EXCEPTION 'post-check failed: the definer functions no longer reach the table for service_role';
    END IF;
END
$post$;
