-- one_block_covers_everything_and_reports_reach_staff
-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: four new functions; nothing calls them until the next migration
--   (blocks_and_reports_are_wired) adds the triggers.
-- WHY (read from production, 2026-12-26):
--   * Blocks live in three tables. The profile page and Settings write
--     blocked_users; block_user() writes user_blocks; messages, new conversations and
--     calls read messenger_blocked, which had 0 rows. A player somebody blocked on
--     their profile could still message and call them.
--   * A report on a player, a post or a page is saved and nobody is told. Two post
--     reports from October and November were never seen.
-- HOW: a block or unblock in any of the three is copied to the other two, so every
--   reader agrees; a block ends the friendship and the follows; a blocked pair cannot
--   start either again. A report is written into the owner conversation that bug
--   reports already use, with the same push. Copies stop by themselves: a row that
--   already exists is not inserted, so it fires nothing.
-- SPLIT: functions ship apart from triggers (live table guard).
-- ROLLBACK: drop the triggers, then these four functions.
-- @live-proof: SELECT to_regprocedure('public.fn_copy_player_block()') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

CREATE FUNCTION public.fn_players_are_blocked(p_a uuid, p_b uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT EXISTS (SELECT 1 FROM public.blocked_users b
                  WHERE (b.blocker_id = p_a AND b.blocked_id = p_b)
                     OR (b.blocker_id = p_b AND b.blocked_id = p_a));
$fn$;
REVOKE ALL ON FUNCTION public.fn_players_are_blocked(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_players_are_blocked(uuid, uuid) TO service_role;

CREATE FUNCTION public.fn_copy_player_block()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_by uuid; v_who uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    DELETE FROM public.blocked_users     WHERE blocker_id = OLD.blocker_id AND blocked_id = OLD.blocked_id;
    DELETE FROM public.user_blocks       WHERE blocker_id = OLD.blocker_id AND blocked_id = OLD.blocked_id;
    DELETE FROM public.messenger_blocked WHERE blocker_id = OLD.blocker_id AND blocked_id = OLD.blocked_id;
    RETURN NULL;
  END IF;
  v_by := NEW.blocker_id; v_who := NEW.blocked_id;
  IF v_by IS NULL OR v_who IS NULL OR v_by = v_who THEN RETURN NULL; END IF;
  -- blocked_users has no foreign key on the blocked side; an account that is gone
  -- has nowhere to be copied and nobody to keep out.
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_who) THEN RETURN NULL; END IF;
  INSERT INTO public.blocked_users     (blocker_id, blocked_id) VALUES (v_by, v_who) ON CONFLICT (blocker_id, blocked_id) DO NOTHING;
  INSERT INTO public.user_blocks       (blocker_id, blocked_id) VALUES (v_by, v_who) ON CONFLICT (blocker_id, blocked_id) DO NOTHING;
  INSERT INTO public.messenger_blocked (blocker_id, blocked_id) VALUES (v_by, v_who) ON CONFLICT (blocker_id, blocked_id) DO NOTHING;
  DELETE FROM public.friendships    WHERE (user_id = v_by AND friend_id = v_who) OR (user_id = v_who AND friend_id = v_by);
  DELETE FROM public.social_follows WHERE (follower_id = v_by AND following_id = v_who) OR (follower_id = v_who AND following_id = v_by);
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.fn_copy_player_block() FROM PUBLIC, anon, authenticated;

-- Says nothing about who blocked whom: the caller only learns it did not go through.
CREATE FUNCTION public.fn_refuse_blocked_pair()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE v_new jsonb := to_jsonb(NEW);
BEGIN
  IF public.fn_players_are_blocked((v_new ->> TG_ARGV[0])::uuid, (v_new ->> TG_ARGV[1])::uuid) THEN
    RAISE EXCEPTION 'This player is not available' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.fn_refuse_blocked_pair() FROM PUBLIC, anon, authenticated;

-- One function for the three places a player can report something: a player, a post, a page.
CREATE FUNCTION public.fn_tell_staff_about_report()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  cfg public.bug_report_routing%ROWTYPE; v_new jsonb := to_jsonb(NEW); v_by uuid; v_subject uuid;
  v_kind text; v_what text; v_words text; v_link text; v_from text;
BEGIN
  v_by := COALESCE(v_new ->> 'reporter_id', v_new ->> 'user_id')::uuid;
  -- The live check files a report every few hours as its own test player.
  IF EXISTS (SELECT 1 FROM auth.users u WHERE u.id = v_by AND u.email LIKE '%@probe.smarter.poker') THEN RETURN NULL; END IF;
  SELECT * INTO cfg FROM public.bug_report_routing WHERE id;
  IF NOT FOUND OR cfg.conversation_id IS NULL THEN
    RAISE WARNING 'report % not announced: no owner conversation', v_new ->> 'id'; RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'user_reports' THEN
    v_kind := 'Player Report'; v_subject := (v_new ->> 'reported_user_id')::uuid;
    SELECT '@' || COALESCE(p.username, 'Unknown') INTO v_what FROM public.profiles p WHERE p.id = v_subject;
    v_what := COALESCE(v_what, 'Unknown') || ' (Reported By ' || (SELECT count(DISTINCT r.reporter_id) FROM public.user_reports r WHERE r.reported_user_id = v_subject) || ' Players So Far)';
    v_words := v_new ->> 'reason'; v_link := 'https://smarter.poker/admin?tab=players';
  ELSIF TG_TABLE_NAME = 'social_page_reports' THEN
    v_kind := 'Page Report'; v_subject := (v_new ->> 'page_id')::uuid;
    SELECT g.name INTO v_what FROM public.social_pages g WHERE g.id = v_subject;
    v_words := concat_ws(': ', v_new ->> 'reason', NULLIF(v_new ->> 'details', '')); v_link := 'https://smarter.poker/hub/social-pages/' || v_subject;
  ELSE
    v_kind := 'Post Report'; v_subject := (v_new ->> 'post_id')::uuid;
    SELECT 'A Post By @' || COALESCE(p.username, 'Unknown'), left(btrim(COALESCE(s.content, '')), 500) INTO v_what, v_words
      FROM public.social_posts s LEFT JOIN public.profiles p ON p.id = s.author_id WHERE s.id = v_subject;
    v_link := 'https://smarter.poker/hub/post/' || v_subject;
  END IF;

  -- One person cannot fill the owner's phone. The report itself is always kept.
  IF EXISTS (SELECT 1 FROM public.social_messages m WHERE m.conversation_id = cfg.conversation_id AND m.created_at > now() - interval '1 day'
              AND m.media_metadata ->> 'reporter_id' = v_by::text AND m.media_metadata ->> 'subject_id' = v_subject::text)
     OR (SELECT count(*) FROM public.social_messages m WHERE m.conversation_id = cfg.conversation_id AND m.created_at > now() - interval '1 hour'
          AND m.media_metadata ->> 'reporter_id' = v_by::text) >= 5 THEN
    RETURN NULL;
  END IF;
  SELECT '@' || COALESCE(p.username, 'Unknown') INTO v_from FROM public.profiles p WHERE p.id = v_by;
  INSERT INTO public.social_messages (conversation_id, sender_id, content, message_type, media_metadata)
  VALUES (cfg.conversation_id, cfg.sender_user_id,
          v_kind || E'\nReported: ' || COALESCE(v_what, 'Unknown') || E'\nReported By: ' || COALESCE(v_from, 'Unknown')
          || E'\nTime: ' || to_char(now() AT TIME ZONE 'America/Chicago', 'YYYY-MM-DD HH12:MI AM') || ' Central'
          || COALESCE(E'\n\n' || NULLIF(left(btrim(v_words), 2000), ''), '') || E'\n\nReview: ' || v_link,
          'text', jsonb_build_object('kind', 'player_report', 'source_table', TG_TABLE_NAME, 'source_id', v_new ->> 'id', 'reporter_id', v_by, 'subject_id', v_subject));
  INSERT INTO public.push_outbox (recipient_user_id, title, body, url, event, tag, status, related_entity_id)
  VALUES (cfg.recipient_user_id, left(v_kind || ': ' || COALESCE(v_what, 'Unknown'), 120), left(regexp_replace(COALESCE(NULLIF(v_words, ''), 'Open To Review'), '\s+', ' ', 'g'), 300),
          '/hub/messenger?conversation=' || cfg.conversation_id::text, 'bug_report', 'player_report:' || (v_new ->> 'id'), 'pending', (v_new ->> 'id')::uuid);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'report % not announced: %', v_new ->> 'id', SQLERRM;
  RETURN NULL;
END $fn$;
REVOKE ALL ON FUNCTION public.fn_tell_staff_about_report() FROM PUBLIC, anon, authenticated;

DO $post$
BEGIN
  IF has_function_privilege('authenticated', 'public.fn_players_are_blocked(uuid,uuid)', 'EXECUTE')
     OR has_function_privilege('anon', 'public.fn_players_are_blocked(uuid,uuid)', 'EXECUTE') THEN
    RAISE EXCEPTION 'one_block_covers_everything post-check failed';
  END IF;
END $post$;
COMMIT;
