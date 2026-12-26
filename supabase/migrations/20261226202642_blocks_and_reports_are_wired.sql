-- blocks_and_reports_are_wired
-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: triggers on blocked_users, user_blocks, messenger_blocked, friendships,
--   social_follows, user_reports, social_page_reports, social_interactions; copies the existing blocks; welcome_flow_steps rows
--   for tutorials already played.
-- NEEDS: one_block_covers_everything_and_reports_reach_staff.
-- WHY: see that file. Also: New Player Screens counted 2 tutorials because only the
--   no-code page recorded the step. Every referred player who got past the offer has a
--   hub_tutorial_claims row; those are copied, and the server records new ones.
-- ROLLBACK: drop the triggers named below.
-- @live-proof: SELECT count(*) = 8 FROM pg_trigger WHERE tgname IN ('trg_copy_block_blocked_users','trg_copy_block_user_blocks','trg_copy_block_messenger','trg_refuse_blocked_friend','trg_refuse_blocked_follow','trg_tell_staff_player_report', 'trg_tell_staff_page_report', 'trg_tell_staff_post_report')
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

CREATE TRIGGER trg_copy_block_blocked_users AFTER INSERT OR DELETE ON public.blocked_users
  FOR EACH ROW EXECUTE FUNCTION public.fn_copy_player_block();
CREATE TRIGGER trg_copy_block_user_blocks AFTER INSERT OR DELETE ON public.user_blocks
  FOR EACH ROW EXECUTE FUNCTION public.fn_copy_player_block();
CREATE TRIGGER trg_copy_block_messenger AFTER INSERT OR DELETE ON public.messenger_blocked
  FOR EACH ROW EXECUTE FUNCTION public.fn_copy_player_block();
CREATE TRIGGER trg_refuse_blocked_friend BEFORE INSERT ON public.friendships
  FOR EACH ROW EXECUTE FUNCTION public.fn_refuse_blocked_pair('user_id', 'friend_id');
CREATE TRIGGER trg_refuse_blocked_follow BEFORE INSERT ON public.social_follows
  FOR EACH ROW EXECUTE FUNCTION public.fn_refuse_blocked_pair('follower_id', 'following_id');
CREATE TRIGGER trg_tell_staff_player_report AFTER INSERT ON public.user_reports
  FOR EACH ROW EXECUTE FUNCTION public.fn_tell_staff_about_report();
CREATE TRIGGER trg_tell_staff_page_report AFTER INSERT ON public.social_page_reports
  FOR EACH ROW EXECUTE FUNCTION public.fn_tell_staff_about_report();
CREATE TRIGGER trg_tell_staff_post_report AFTER INSERT ON public.social_interactions
  FOR EACH ROW WHEN (NEW.interaction_type = 'report') EXECUTE FUNCTION public.fn_tell_staff_about_report();

-- The three existing blocks reach the other lists.
INSERT INTO public.messenger_blocked (blocker_id, blocked_id)
SELECT b.blocker_id, b.blocked_id FROM (SELECT blocker_id, blocked_id FROM public.blocked_users
  UNION SELECT blocker_id, blocked_id FROM public.user_blocks) b
 WHERE b.blocker_id <> b.blocked_id AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = b.blocked_id)
ON CONFLICT (blocker_id, blocked_id) DO NOTHING;

INSERT INTO public.welcome_flow_steps (user_id, step, first_at)
SELECT c.user_id, 'tutorial', min(c.claimed_at) FROM public.hub_tutorial_claims c
 WHERE c.world = 'poker' AND EXISTS (SELECT 1 FROM public.welcome_flow_steps w WHERE w.user_id = c.user_id)
 GROUP BY c.user_id
ON CONFLICT (user_id, step) DO NOTHING;

DO $post$
BEGIN
  IF (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgname IN ('trg_copy_block_blocked_users', 'trg_copy_block_user_blocks',
        'trg_copy_block_messenger', 'trg_refuse_blocked_friend', 'trg_refuse_blocked_follow', 'trg_tell_staff_player_report', 'trg_tell_staff_page_report', 'trg_tell_staff_post_report')) <> 8
     OR EXISTS (SELECT 1 FROM public.user_blocks b WHERE NOT EXISTS (SELECT 1 FROM public.blocked_users x WHERE x.blocker_id = b.blocker_id AND x.blocked_id = b.blocked_id)) THEN
    RAISE EXCEPTION 'blocks_and_reports_are_wired post-check failed';
  END IF;
END $post$;
COMMIT;
