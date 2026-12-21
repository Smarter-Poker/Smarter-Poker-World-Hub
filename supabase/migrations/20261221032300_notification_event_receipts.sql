-- Tier 3 | Hub notifications | Codex | reversible, retain receipts.
-- Separate attempts for one immutable social event used different row ids.
-- Claim once per recipient in the original insert. Rollback releases the
-- claim, dismissal does not. No inferred keys or changes to settlement.
BEGIN;
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_capture_owner_notification_destination()'::regprocedure))
    IS DISTINCT FROM '765a320465a49f71c26c4b747d61f1fd' OR NOT EXISTS (
    SELECT FROM pg_trigger WHERE tgrelid='public.notifications'::regclass
    AND tgfoid='public.fn_capture_owner_notification_destination()'::regprocedure
    AND tgname='zz_capture_owner_notification_destination' AND tgenabled='O' AND tgtype=7
  ) THEN RAISE EXCEPTION 'notification destination changed'; END IF;
END $pre$;
CREATE TABLE public.notification_event_receipts (
  user_id uuid NOT NULL, kind text NOT NULL, event_id uuid NOT NULL,
  notification_id uuid NOT NULL, recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id,kind,event_id)
);
ALTER TABLE public.notification_event_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_event_receipts FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_capture_owner_notification_destination()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE event_key text;
BEGIN
  IF public.fn_is_owner_operational_notification(NEW.user_id,NEW.type,NEW.title,NEW.data) THEN
    INSERT INTO public.operational_notification_destinations(notification_id,recipient_user_id,original_notification)
      VALUES(NEW.id,NEW.user_id,to_jsonb(NEW));
    PERFORM public.fn_try_record_owner_notification(NEW.id);
    -- Preserve the original row byte-for-byte, including _push. The DB mirror
    -- predicate below and gateway destination branch suppress personal sends.
    -- This also lets the existing administrative reader recover the same exact
    -- original if the first recorder attempt failed.
  ELSIF NEW.user_id IS NOT NULL AND NEW.id IS NOT NULL THEN
    -- This is the last BEFORE INSERT guard. Do not consume a key on a
    -- rejected actor, an unconfirmed membership or a cancelled home alert.
    -- A conversation, player, display name or table is NOT an event.
    event_key := CASE NEW.type
      WHEN 'new_message' THEN NEW.data->>'message_id'
      WHEN 'friend_accept' THEN NEW.data->>'friendship_id'
      WHEN 'comment' THEN NEW.data->>'comment_id'
      WHEN 'like' THEN NEW.data->>'like_id'
      WHEN 'home_game_new' THEN NEW.data->>'game_id'
      WHEN 'home_game_cancelled' THEN NEW.data->>'game_id'
      WHEN 'home_group_announcement' THEN NEW.data->>'announcement_id'
    END;
    IF event_key ~* '^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$' THEN
      INSERT INTO public.notification_event_receipts(user_id,kind,event_id,notification_id)
      VALUES(NEW.user_id,NEW.type,event_key::uuid,NEW.id)
      ON CONFLICT (user_id,kind,event_id) DO NOTHING;
      IF NOT FOUND THEN RETURN NULL; END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
DO $post$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.notification_event_receipts'::regclass)
   OR position('notification_event_receipts' in pg_get_functiondef('public.fn_capture_owner_notification_destination()'::regprocedure))=0
 THEN RAISE EXCEPTION 'event protection incomplete'; END IF;
END $post$;
COMMIT;
-- ROLLBACK as a new migration. Preserve receipts.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.fn_capture_owner_notification_destination()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog', 'public'
-- AS $function$
-- BEGIN
--   IF public.fn_is_owner_operational_notification(NEW.user_id,NEW.type,NEW.title,NEW.data) THEN
--     INSERT INTO public.operational_notification_destinations(notification_id,recipient_user_id,original_notification)
--       VALUES(NEW.id,NEW.user_id,to_jsonb(NEW));
--     PERFORM public.fn_try_record_owner_notification(NEW.id);
--     -- Preserve the original row byte-for-byte, including _push. The DB mirror
--     -- predicate below and gateway destination branch suppress personal sends.
--     -- This also lets the existing administrative reader recover the same exact
--     -- original if the first recorder attempt failed.
--   END IF;
--   RETURN NEW;
-- END;
-- $function$;
-- COMMIT;
