-- Tier 2 | World Hub | reversible function replacement, no row or grant changes.
-- Hub Live Check 52022679154: declining removes a friendship but leaves the
-- sender's bell entry. A later request must point it at the new friendship.
BEGIN;

DO $pre$
BEGIN
  IF md5(pg_get_functiondef('public.fn_notify_friend_request()'::regprocedure))
     IS DISTINCT FROM '427b366ec96171d8ce508c0a76ccbed7' THEN
    RAISE EXCEPTION 'pre-flight failed: fn_notify_friend_request changed';
  END IF;
  IF to_regclass('public.idx_notif_dedup_friend_request') IS NULL THEN
    RAISE EXCEPTION 'friend request uniqueness index missing';
  END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.fn_notify_friend_request()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public, extensions
AS $function$
DECLARE
    sender_name TEXT;
BEGIN
    -- Skip if suppressed by auto-connect trigger
    IF current_setting('app.suppress_friend_notifications', true) = 'true' THEN
        RETURN NEW;
    END IF;

    IF NEW.status = 'pending' THEN
        SELECT COALESCE(full_name, username, 'Someone') INTO sender_name
        FROM public.profiles WHERE id = NEW.user_id;

        INSERT INTO public.notifications (user_id, actor_id, type, title, message, data)
        VALUES (
            NEW.friend_id,
            NEW.user_id,
            'friend_request',
            sender_name,
            'sent you a friend request',
            jsonb_build_object(
                'sender_id', NEW.user_id,
                'friendship_id', NEW.id,
                'sender_name', sender_name
            )
        )
        -- EXCLUDED includes the preference and read-state triggers' decisions.
        ON CONFLICT (user_id, type, (data ->> 'sender_id')) WHERE type = 'friend_request'
        DO UPDATE SET actor_id = EXCLUDED.actor_id,
                      title = EXCLUDED.title,
                      message = EXCLUDED.message,
                      data = EXCLUDED.data,
                      action_url = EXCLUDED.action_url,
                      link = EXCLUDED.link,
                      read = EXCLUDED.read,
                      is_read = EXCLUDED.is_read,
                      read_at = EXCLUDED.read_at,
                      created_at = EXCLUDED.created_at,
                      updated_at = now()
        WHERE notifications.data ->> 'friendship_id' IS DISTINCT FROM EXCLUDED.data ->> 'friendship_id';
    ELSIF NEW.status = 'accepted' THEN
        SELECT COALESCE(full_name, username, 'Someone') INTO sender_name
        FROM public.profiles WHERE id = NEW.user_id;

        INSERT INTO public.notifications (user_id, actor_id, type, title, message, data)
        VALUES (
            NEW.friend_id,
            NEW.user_id,
            'friend_accept',
            sender_name,
            'accepted your friend request',
            jsonb_build_object(
                'sender_id', NEW.user_id,
                'friendship_id', NEW.id,
                'sender_name', sender_name
            )
        );
    END IF;

    RETURN NEW;
END;
$function$;

DO $post$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid = 'public.friendships'::regclass
      AND tgfoid = 'public.fn_notify_friend_request()'::regprocedure
      AND tgenabled IN ('O','A')
      AND pg_get_functiondef(tgfoid) LIKE '%ON CONFLICT (user_id, type,%'
  ) THEN
    RAISE EXCEPTION 'friend notification refresh is not wired';
  END IF;
END
$post$;

COMMIT;
