-- 20261226164500_saves_reports_and_friend_notices_reach_the_database.sql
-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: news_bookmarks, news_read_later (columns added);
--   user_reports, jarvis_leak_alerts (RLS); friendships, social_comments (new
--   notice triggers); new functions decline_friendship, set_social_post_reaction,
--   fn_notify_friend_accepted, fn_notify_comment_reply.
--
-- WHY (read from production, 2026-12-26):
--   * News bookmarks and Read Later wrote article_url and thumbnail_url, which
--     neither table has. Every save was refused: 0 rows in both, ever.
--   * user_reports let the reported player read the report, reporter included.
--   * A leak found in training was refused by jarvis_leak_alerts: no INSERT rule.
--   * "Accepted your request" and "replied to your comment" were written by the
--     browser into notifications, which only the server may insert into: 0 rows
--     in 30 days.
--   * Changing a reaction was an UPDATE no rule allows, which changes 0 rows and
--     reports no error.
--   * Decline is meant to leave the requester following you. The browser may not
--     write a follow for somebody else, so it never happened.
-- HOW: add the missing columns; let the owner insert their own leak alert; only
--   the reporter reads a report; triggers write the two notices; two functions do
--   the reaction change and the decline in one transaction each.
-- ROLLBACK: drop the two triggers and four functions, restore the user_reports
--   SELECT rule with "OR reported_user_id", drop the policy, then the columns.
-- @live-proof: SELECT to_regprocedure('public.decline_friendship(uuid)') IS NOT NULL AND to_regprocedure('public.set_social_post_reaction(uuid,text)') IS NOT NULL
-- @live-proof: SELECT NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='user_reports' AND cmd='SELECT' AND qual LIKE '%reported_user_id%')
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '10s';

ALTER TABLE public.news_bookmarks  ADD COLUMN article_url text, ADD COLUMN thumbnail_url text;
ALTER TABLE public.news_read_later ADD COLUMN article_url text, ADD COLUMN thumbnail_url text;

DROP POLICY user_reports_select ON public.user_reports;
CREATE POLICY user_reports_select ON public.user_reports
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = reporter_id);

CREATE POLICY "Users can add own alerts" ON public.jarvis_leak_alerts
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

-- One transaction: the old reaction goes and the new one arrives, so the counter
-- triggers (which run on insert and delete) stay right. Runs as the caller.
CREATE FUNCTION public.set_social_post_reaction(p_post_id uuid, p_reaction text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $fn$
DECLARE v_me uuid := (SELECT auth.uid());
BEGIN
  IF v_me IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '28000'; END IF;
  IF p_post_id IS NULL OR (p_reaction IS NOT NULL AND p_reaction !~ '^[a-z_]{1,24}$') THEN
    RAISE EXCEPTION 'Invalid reaction' USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.social_likes
   WHERE post_id = p_post_id AND user_id = v_me AND reaction_type IS DISTINCT FROM p_reaction;
  IF p_reaction IS NOT NULL THEN
    INSERT INTO public.social_likes (post_id, user_id, reaction_type)
    VALUES (p_post_id, v_me, p_reaction)
    ON CONFLICT (post_id, user_id, reaction_type) DO NOTHING;
  END IF;
END $fn$;
REVOKE ALL ON FUNCTION public.set_social_post_reaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_social_post_reaction(uuid, text) TO authenticated;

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

CREATE FUNCTION public.fn_notify_friend_accepted()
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
CREATE TRIGGER trg_notify_friend_accepted AFTER UPDATE OF status ON public.friendships
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'accepted')
  EXECUTE FUNCTION public.fn_notify_friend_accepted();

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
CREATE TRIGGER trg_notify_comment_reply AFTER INSERT ON public.social_comments
  FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL)
  EXECUTE FUNCTION public.fn_notify_comment_reply();

-- @probe-for: public.decline_friendship
-- @probe-for: public.set_social_post_reaction
DO $post$
BEGIN
  IF has_function_privilege('anon', 'public.decline_friendship(uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.set_social_post_reaction(uuid,text)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.decline_friendship(uuid)', 'EXECUTE')
     OR (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
          AND (table_name, column_name) IN (('news_bookmarks','article_url'),('news_bookmarks','thumbnail_url'),
               ('news_read_later','article_url'),('news_read_later','thumbnail_url')))) <> 4
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_reports'
                 AND cmd = 'SELECT' AND qual LIKE '%reported_user_id%') THEN
    RAISE EXCEPTION 'saves_reports_and_friend_notices post-check failed';
  END IF;
END $post$;
NOTIFY pgrst, 'reload schema';
COMMIT;
