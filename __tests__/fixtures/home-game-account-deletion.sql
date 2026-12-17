-- home-game-account-deletion.sql (PENDING MIGRATION, not yet in supabase/migrations)
-- @install-window: daily-maintenance
-- It adds triggers and foreign keys on public.profiles, a live table. The
-- production guard fn_ca_live_tables_refuse_manual_ddl refuses that from any
-- session except the migration applier, so it ships through the applier's
-- daily 04:00 America/Chicago window route, not a direct install. Until then
-- the trust PostgreSQL test applies it from here so it stays proven.
-- TIER:    3
-- AFFECTS: commander_home_groups.owner_id and commander_home_games.host_id
--          become nullable with ON DELETE SET NULL; four foreign keys to
--          auth.users change delete action (three SET NULL, seat
--          reservations CASCADE); new CHECK hg_owned_or_closed; functions
--          hg_account_leaves, hg_profile_deleted, hg_profile_closed and two
--          triggers on public.profiles.
-- NEEDS:   20261217183046_home_game_trust_safety (closing-a-group path).
--
-- WHY: no account that had ever hosted or joined a Home Game could be
-- deleted. commander_home_groups.owner_id and commander_home_games.host_id
-- RESTRICT the profile delete, four columns block auth.users with NO ACTION
-- keys, and nine more user columns hold ids with no key at all. Split from
-- the trust migration so the foreign key changes are applied and reviewed on
-- their own.
--
-- HOW: a deleted host's games are cancelled, their groups are closed through
-- the normal closing path and un-owned, and every other Home Games reference
-- is nulled or removed. Closing an account (status 'deleted') closes the
-- groups it owns.

BEGIN;

DO $$
BEGIN
  IF to_regprocedure('smarter_private.hg_close_group()') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: apply 20261217183046_home_game_trust_safety first';
  END IF;
  IF (SELECT count(*) FROM public.commander_home_groups WHERE owner_id IS NULL) > 0 THEN
    RAISE EXCEPTION 'pre-flight failed: a group already has no owner';
  END IF;
END $$;
ALTER TABLE public.commander_home_groups ALTER COLUMN owner_id DROP NOT NULL;
ALTER TABLE public.commander_home_groups ADD CONSTRAINT hg_owned_or_closed
 CHECK (owner_id IS NOT NULL OR is_active IS NOT TRUE);
ALTER TABLE public.commander_home_groups DROP CONSTRAINT fk_commander_home_groups_owner_id_profiles,
 ADD CONSTRAINT fk_commander_home_groups_owner_id_profiles FOREIGN KEY (owner_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.commander_home_games ALTER COLUMN host_id DROP NOT NULL;
ALTER TABLE public.commander_home_games DROP CONSTRAINT fk_commander_home_games_host_id_profiles,
 ADD CONSTRAINT fk_commander_home_games_host_id_profiles FOREIGN KEY (host_id) REFERENCES public.profiles(id) ON DELETE SET NULL;
ALTER TABLE public.commander_home_members DROP CONSTRAINT commander_home_members_added_by_user_id_fkey,
 ADD CONSTRAINT commander_home_members_added_by_user_id_fkey FOREIGN KEY (added_by_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.commander_home_game_tables DROP CONSTRAINT commander_home_game_tables_created_by_fkey,
 ADD CONSTRAINT commander_home_game_tables_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id) ON DELETE SET NULL;
ALTER TABLE public.commander_home_seat_reservations DROP CONSTRAINT commander_home_seat_reservations_user_id_fkey,
 ADD CONSTRAINT commander_home_seat_reservations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.commander_home_seat_reservations DROP CONSTRAINT commander_home_seat_reservations_claimed_by_user_id_fkey,
 ADD CONSTRAINT commander_home_seat_reservations_claimed_by_user_id_fkey FOREIGN KEY (claimed_by_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;

-- Ends what the person runs: cancels the nights they host and closes the
-- groups they own (path 6a). p_forget also removes every remaining Home Games
-- reference that has no foreign key to cascade through.
CREATE FUNCTION smarter_private.hg_account_leaves(p_user uuid, p_forget boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
DECLARE previous_sub text := current_setting('request.jwt.claim.sub', true);
 previous_claims text := current_setting('request.jwt.claims', true);
BEGIN
 -- A system correction, not the caller's own edit: the identity guards on
 -- these tables treat a request without claims as internal.
 PERFORM set_config('request.jwt.claim.sub', '', true);
 PERFORM set_config('request.jwt.claims', '', true);
 UPDATE public.commander_home_games SET status = 'cancelled', cancelled_at = now(),
   cancellation_reason = 'The Host Is No Longer Available'
  WHERE host_id = p_user AND status IN ('draft','scheduled','confirmed','in_progress');
 IF p_forget THEN
   UPDATE public.commander_home_groups SET is_active = false, owner_id = NULL WHERE owner_id = p_user;
   UPDATE public.commander_home_games SET host_id = NULL WHERE host_id = p_user;
   UPDATE public.commander_home_members SET invited_by = NULL WHERE invited_by = p_user;
   UPDATE public.commander_home_members SET added_by_user_id = NULL WHERE added_by_user_id = p_user;
   DELETE FROM public.hg_seat_preferences WHERE user_id = p_user;
   DELETE FROM public.hg_second_table WHERE user_id = p_user;
   DELETE FROM public.hg_invitations WHERE creator = p_user;
   DELETE FROM public.hg_album_items WHERE uploader = p_user;
   DELETE FROM public.commander_home_announcement_receipts WHERE sender = p_user;
   UPDATE public.hg_help SET resolved_by = NULL WHERE resolved_by = p_user;
   UPDATE public.hg_plans SET helper = NULL WHERE helper = p_user;
   UPDATE public.hg_plans SET allowed = array_remove(allowed, p_user) WHERE p_user = ANY (allowed);
   UPDATE public.hg_private_attendance SET changed_by = NULL WHERE changed_by = p_user;
   UPDATE public.commander_home_group_share_log SET caller_uid = NULL WHERE caller_uid = p_user;
   UPDATE public.commander_home_group_view_log SET caller_uid = NULL WHERE caller_uid = p_user;
   UPDATE public.commander_home_audit_log SET target_id = NULL WHERE target_id = p_user;
 ELSE
   UPDATE public.commander_home_groups SET is_active = false WHERE owner_id = p_user AND is_active;
 END IF;
 PERFORM set_config('request.jwt.claim.sub', coalesce(previous_sub, ''), true);
 PERFORM set_config('request.jwt.claims', coalesce(previous_claims, ''), true);
END $$;

CREATE FUNCTION smarter_private.hg_profile_deleted() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 PERFORM smarter_private.hg_account_leaves(OLD.id, true);
 RETURN OLD;
END $$;
CREATE TRIGGER a_hg_profile_leaves_home_games BEFORE DELETE ON public.profiles
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_profile_deleted();

CREATE FUNCTION smarter_private.hg_profile_closed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog, public AS $$
BEGIN
 PERFORM smarter_private.hg_account_leaves(NEW.id, false);
 RETURN NULL;
END $$;
CREATE TRIGGER hg_closed_account_closes_home_games AFTER UPDATE OF status ON public.profiles
 FOR EACH ROW WHEN (NEW.status = 'deleted' AND OLD.status IS DISTINCT FROM 'deleted')
 EXECUTE FUNCTION smarter_private.hg_profile_closed();

REVOKE ALL ON FUNCTION smarter_private.hg_account_leaves(uuid,boolean),
 smarter_private.hg_profile_deleted(), smarter_private.hg_profile_closed() FROM PUBLIC;

DO $$
BEGIN
 IF (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal
     AND tgname IN ('a_hg_profile_leaves_home_games','hg_closed_account_closes_home_games')) <> 2 THEN
   RAISE EXCEPTION 'post-apply assertion failed: account triggers';
 END IF;
 IF EXISTS (SELECT 1 FROM pg_constraint c WHERE c.contype = 'f' AND c.confdeltype IN ('a','r')
     AND c.confrelid IN ('auth.users'::regclass, 'public.profiles'::regclass)
     AND (c.conrelid::regclass::text LIKE 'commander_home\_%' OR c.conrelid::regclass::text LIKE 'hg\_%')) THEN
   RAISE EXCEPTION 'post-apply assertion failed: a Home Games foreign key still blocks account deletion';
 END IF;
END $$;

COMMIT;

-- ROLLBACK
-- BEGIN;
-- DROP TRIGGER a_hg_profile_leaves_home_games ON public.profiles;
-- DROP TRIGGER hg_closed_account_closes_home_games ON public.profiles;
-- DROP FUNCTION smarter_private.hg_profile_deleted(), smarter_private.hg_profile_closed(),
--   smarter_private.hg_account_leaves(uuid,boolean);
-- (Foreign keys: restore the previous NO ACTION / RESTRICT definitions only after
--  confirming no group has a NULL owner_id and no game a NULL host_id.)
-- COMMIT;
