-- TIER: 2. Apply preferences in the authoritative notification insert.
-- This preserves the receipt identity for opt-outs and keeps unread counts honest.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF to_regprocedure('smarter_private.prepare_join_preferences()') IS NULL THEN
  RAISE EXCEPTION 'join preference function missing';
 END IF;
END $pre$;
CREATE TRIGGER ac_apply_join_preferences BEFORE INSERT ON public.notifications
 FOR EACH ROW WHEN (NEW.type IN ('club_invite_joined','member_joined') AND NEW.data->'join_delivery'='true'::jsonb)
 EXECUTE FUNCTION smarter_private.prepare_join_preferences();
DO $post$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.notifications'::regclass
   AND tgname='ac_apply_join_preferences' AND tgenabled='O') THEN RAISE EXCEPTION 'preference gate missing'; END IF;
END $post$;
COMMIT;
-- Rollback
-- BEGIN;
-- DROP TRIGGER ac_apply_join_preferences ON public.notifications;
-- COMMIT;
