-- TIER: 3. AUTHOR: Home Games. AFFECTS: member permissions. IRREVERSIBLE: no.
-- A roster entry or a push preference is not permission to share a number.
-- Store only a per-membership fingerprint, never a second copy of the number.
-- A player can grant only to the current owner. No SMS provider is invoked.
BEGIN;
DO $pre$
BEGIN
  IF to_regclass('smarter_private.home_host_text_permissions') IS NOT NULL OR
     EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='hg_personal_text') OR
     to_regclass('public.commander_home_members') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: home game text schema';
  END IF;
END $pre$;

CREATE TABLE smarter_private.home_host_text_permissions (
  member_id uuid PRIMARY KEY REFERENCES public.commander_home_members(id) ON DELETE CASCADE,
  binding bytea NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE smarter_private.home_host_text_permissions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE smarter_private.home_host_text_permissions FROM PUBLIC, anon, authenticated;
CREATE POLICY no_direct_host_text_access ON smarter_private.home_host_text_permissions
  FOR ALL USING (false) WITH CHECK (false);

CREATE FUNCTION smarter_private.retire_home_text_permission() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
  DELETE FROM smarter_private.home_host_text_permissions WHERE member_id=OLD.id;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.retire_home_text_permission() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER hg_retire_personal_text AFTER UPDATE OF status,user_id,group_id ON public.commander_home_members
 FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status OR OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.group_id IS DISTINCT FROM NEW.group_id)
 EXECUTE FUNCTION smarter_private.retire_home_text_permission();

DO $post$
BEGIN
 IF has_table_privilege('authenticated','smarter_private.home_host_text_permissions','SELECT')
 OR NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgname='hg_retire_personal_text' AND tgrelid='public.commander_home_members'::regclass)
 THEN RAISE EXCEPTION 'post-apply assertion failed: personal text permissions'; END IF;
END $post$;
COMMIT;
-- ROLLBACK (after access rollback, keep private data)
-- BEGIN;
-- DROP TRIGGER hg_retire_personal_text ON public.commander_home_members;
-- DROP FUNCTION smarter_private.retire_home_text_permission();
-- COMMIT;
