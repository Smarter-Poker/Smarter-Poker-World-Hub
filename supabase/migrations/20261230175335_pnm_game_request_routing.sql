-- TIER: 2. Extend staff routing before any discovery writes. Existing reports unchanged.
-- Rollback: remove the discovery trigger before restoring the pinned prior body.
-- @live-proof: md5(pg_get_functiondef('public.fn_tell_staff_about_report()'::regprocedure)) = 'd14a9a70cde9c4554b84cca1ee7e6878'
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.fn_tell_staff_about_report()'::regprocedure)) IS DISTINCT FROM '30f9fb49e5b84f42b10b80df1be41edd' THEN
  RAISE EXCEPTION 'Report routing changed';
 END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.fn_tell_staff_about_report()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  IF TG_TABLE_NAME = 'pnm_game_requests' THEN
    v_kind := 'Home Game ' || initcap(v_new ->> 'action'); v_subject := (v_new ->> 'listing_id')::uuid;
    v_what := 'Imported Listing'; v_words := 'Review In Poker Near Me Operations';
    v_link := 'https://smarter.poker/admin/venue-reports#discovery';
  ELSIF TG_TABLE_NAME = 'user_reports' THEN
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
END $function$
;
REVOKE ALL ON FUNCTION public.fn_tell_staff_about_report() FROM PUBLIC, anon, authenticated;
DO $post$ BEGIN IF NOT (md5(pg_get_functiondef('public.fn_tell_staff_about_report()'::regprocedure)) = 'd14a9a70cde9c4554b84cca1ee7e6878') THEN RAISE EXCEPTION 'Routing mismatch'; END IF; END $post$;
COMMIT;
