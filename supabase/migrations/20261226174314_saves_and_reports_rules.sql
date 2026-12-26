-- saves_and_reports_rules
-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: news_bookmarks, news_read_later (two columns each); user_reports,
--   jarvis_leak_alerts (row rules); friendships, social_comments (one trigger each).
-- NEEDS: friend_and_reply_notice_functions.
-- WHY (read from production, 2026-12-26):
--   * A saved article lost its link and picture: neither column existed.
--   * user_reports let the reported player read the report, reporter included.
--   * A leak found in training was refused: jarvis_leak_alerts had no INSERT rule.
--   * Nobody was told their request was accepted or their comment answered.
-- ROLLBACK: drop the two triggers and the alert rule, restore the user_reports
--   SELECT rule with "OR reported_user_id", then drop the four columns.
-- @live-proof: SELECT NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='user_reports' AND cmd='SELECT' AND qual LIKE '%reported_user_id%')
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

ALTER TABLE public.news_bookmarks  ADD COLUMN article_url text, ADD COLUMN thumbnail_url text;
ALTER TABLE public.news_read_later ADD COLUMN article_url text, ADD COLUMN thumbnail_url text;

DROP POLICY user_reports_select ON public.user_reports;
CREATE POLICY user_reports_select ON public.user_reports
  FOR SELECT TO authenticated USING ((SELECT auth.uid()) = reporter_id);

CREATE POLICY "Users can add own alerts" ON public.jarvis_leak_alerts
  FOR INSERT TO authenticated WITH CHECK ((SELECT auth.uid()) = user_id);

CREATE TRIGGER trg_notify_friend_accepted AFTER UPDATE OF status ON public.friendships
  FOR EACH ROW WHEN (OLD.status = 'pending' AND NEW.status = 'accepted')
  EXECUTE FUNCTION public.fn_notify_friend_accepted();

CREATE TRIGGER trg_notify_comment_reply AFTER INSERT ON public.social_comments
  FOR EACH ROW WHEN (NEW.parent_id IS NOT NULL)
  EXECUTE FUNCTION public.fn_notify_comment_reply();

DO $post$
BEGIN
  IF (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
          AND (table_name, column_name) IN (('news_bookmarks','article_url'),('news_bookmarks','thumbnail_url'),
               ('news_read_later','article_url'),('news_read_later','thumbnail_url'))) <> 4
     OR (SELECT count(*) FROM pg_trigger WHERE tgname IN ('trg_notify_friend_accepted', 'trg_notify_comment_reply') AND NOT tgisinternal) <> 2
     OR EXISTS (SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_reports'
                 AND cmd = 'SELECT' AND qual LIKE '%reported_user_id%') THEN
    RAISE EXCEPTION 'saves_and_reports_rules post-check failed';
  END IF;
END $post$;
NOTIFY pgrst, 'reload schema';
COMMIT;
