-- home-game-terms-enforcement.sql (PENDING MIGRATION: ships after the terms screens are live)
-- TIER:   3
-- AFFECTS: triggers a_hg_host_terms on public.commander_home_groups and
--          a_hg_join_guard on public.commander_home_members (functions from
--          20261217183046_home_game_trust_safety).
--
-- WHY SEPARATE: these two triggers refuse a new group without the host terms
-- and a join request without the age confirmation. Installing them in the
-- same step as the functions would have refused every host and player still
-- on the screens that do not record acceptance yet. They are installed only
-- after the setup wizard and the four join screens that call
-- hg_accept_terms are live in production.
BEGIN;

CREATE TRIGGER a_hg_host_terms BEFORE INSERT ON public.commander_home_groups
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_require_host_terms();
CREATE TRIGGER a_hg_join_guard BEFORE INSERT OR UPDATE OF status, user_id ON public.commander_home_members
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_join_guard();

DO $$
BEGIN
 IF (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('a_hg_host_terms','a_hg_join_guard')) <> 2 THEN
   RAISE EXCEPTION 'post-apply assertion failed: terms enforcement triggers';
 END IF;
END $$;

COMMIT;

-- Rollback:
-- DROP TRIGGER a_hg_host_terms ON public.commander_home_groups;
-- DROP TRIGGER a_hg_join_guard ON public.commander_home_members;
