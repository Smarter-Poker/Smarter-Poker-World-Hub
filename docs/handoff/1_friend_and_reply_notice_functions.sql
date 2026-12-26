-- friend_and_reply_notice_functions
-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: fn_notify_friend_accepted (replaced; its trigger was gone, so nothing ran
--   it) and two new functions. Nothing calls them until the next migration
--   (saves_and_reports_rules) adds the triggers, and the app calls the decline.
-- WHY: "Accepted your request" and "replied to your comment" were written by the
--   browser into notifications, which only the server may insert into: 0 rows in 30
--   days. Declining a request is meant to leave the requester following you; the
--   browser may not write a follow for somebody else, so it never happened.
-- SPLIT: functions ship apart from table, policy and trigger DDL, because the live
--   table guard reads a whole message (home-game-migrations-pass-the-live-table-guard).
-- ROLLBACK: drop the two new functions (after the triggers).
-- @replaces-md5: public.fn_notify_friend_accepted()=b760892c1ff8b11ffee8bf54d60a03b0
-- @live-proof: SELECT to_regprocedure('public.decline_friendship(uuid)') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

DO $pre$ BEGIN
  IF md5(pg_get_functiondef('public.fn_notify_friend_accepted()'::regprocedure))
     IS DISTINCT FROM 'b760892c1ff8b11ffee8bf54d60a03b0' THEN
    RAISE EXCEPTION 'fn_notify_friend_accepted changed since this was written, re-read first';
  END IF;
END $pre$;

-- Only the person asked may decline. The person who asked is left following them.
CREATE FUNCTION public.decline_friendship(p_friendship_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_me uuid := (SELECT auth.uid()); v_from uuid;
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000'; END IF;
  DELETE FROM public.friendships
   WHERE id = p_friendship_id AND friend_id = v_me AND status = 'pending'
   RETURNING user_id INTO v_from;
  IF v_from IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Friend request not found');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.blocked_users b
                  WHERE (b.blocker_id = v_me AND b.blocked_id = v_from)
                     OR (b.blocker_id = v_from AND b.blocked_id = v_me)) THEN
    BEGIN
      INSERT INTO public.social_follows (follower_id, following_id) VALUES (v_from, v_me)
      ON CONFLICT (follower_id, following_id) DO NOTHING;
    EXCEPTION WHEN OTHERS THEN
      -- A restricted requester may not follow; the decline still stands.
      RAISE WARNING 'decline_friendship follow skipped: %', SQLERRM;
    END;
  END IF;
  RETURN jsonb_build_object('success', true);
END $fn$;
REVOKE ALL ON FUNCTION public.decline_friendship(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.decline_friendship(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.fn_notify_friend_accepted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_name text;
BEGIN
  IF current_setting('app.suppress_friend_notifications', true) = 'true' THEN RETURN NEW; END IF;
  SELECT COALESCE(NULLIF(display_name, ''), username, 'Someone') INTO v_name
    FROM public.profiles WHERE id = NEW.friend_id;
  INSERT INTO public.notifications (user_id, actor_id, type, title, message, data)
  VALUES (NEW.user_id, NEW.friend_id, 'friend_accept', COALESCE(v_name, 'Someone'), 'Accepted Your Friend Request',
          jsonb_build_object('sender_id', NEW.friend_id, 'friendship_id', NEW.id, 'sender_name', v_name));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- A notice never stops the acceptance itself.
  RAISE WARNING 'fn_notify_friend_accepted: %', SQLERRM;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.fn_notify_friend_accepted() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.fn_notify_comment_reply()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_to uuid; v_owner uuid; v_name text;
BEGIN
  SELECT author_id INTO v_to FROM public.social_comments WHERE id = NEW.parent_id;
  SELECT author_id INTO v_owner FROM public.social_posts WHERE id = NEW.post_id;
  -- The post's owner already gets "commented on your post" for this comment.
  IF v_to IS NULL OR v_to = NEW.author_id OR v_to = v_owner THEN RETURN NEW; END IF;
  SELECT COALESCE(NULLIF(display_name, ''), username, 'Someone') INTO v_name
    FROM public.profiles WHERE id = NEW.author_id;
  INSERT INTO public.notifications (user_id, actor_id, type, title, message, data)
  VALUES (v_to, NEW.author_id, 'reply', COALESCE(v_name, 'Someone'), 'Replied To Your Comment',
          jsonb_build_object('post_id', NEW.post_id, 'comment_id', NEW.id, 'actor_id', NEW.author_id, 'actor_name', v_name));
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_notify_comment_reply: %', SQLERRM;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.fn_notify_comment_reply() FROM PUBLIC, anon, authenticated;

-- @probe-for: public.decline_friendship
DO $post$
BEGIN
  IF has_function_privilege('anon', 'public.decline_friendship(uuid)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.decline_friendship(uuid)', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fn_notify_friend_accepted()', 'EXECUTE')
     OR has_function_privilege('authenticated', 'public.fn_notify_comment_reply()', 'EXECUTE') THEN
    RAISE EXCEPTION 'friend_and_reply_notice_functions post-check failed';
  END IF;
END $post$;
NOTIFY pgrst, 'reload schema';
COMMIT;
