-- TIER: 2
-- AFFECTS: fn_notification_type_pref_key (five names added), hg_daily_summary (one key added),
--   new smarter_private.hg_host_figures(date) and public.hg_host_loop_canary(uuid,uuid,uuid).
-- IRREVERSIBLE: no. No table, row or grant changes.
-- periodic-work: none added. The Home Games live check calls the canary.
-- @live-proof: md5(pg_get_functiondef('public.fn_notification_type_pref_key(text)'::regprocedure)) = 'ba36e16808966781ddefc4e1296ce8e8'
-- @live-proof: md5(pg_get_functiondef('public.hg_daily_summary(date)'::regprocedure)) = 'b57a176b349417583b3148a0ebcd9b8e'
-- @live-proof: to_regprocedure('public.hg_host_loop_canary(uuid,uuid,uuid)') IS NOT NULL
--
-- WHY:
-- 1. The review request, the local demand alert and the host invite have
--    switches in Alert Settings (home_game_review, home_host_tips), and the
--    database map that hides a switched-off notice did not know them.
-- 2. The daily email counts groups but not hosts. hg_host_figures answers, for a
--    Chicago day and the seven days that end on it: accounts that accepted the
--    host terms for the first time, groups that became public for the first
--    time, and hosts whose first game with a recorded player was finished.
--    The release check's accounts are left out.
-- 3. The review request, demand alert and host invite are sent by the database
--    on a schedule, hours or weeks after a game, so the live check could not see
--    them. The canary plays them for the release check's own two accounts and
--    undoes every row, so no player is told anything.
--
-- ROLLBACK: remove the five names and the 'hosts' key, then
-- DROP FUNCTION public.hg_host_loop_canary(uuid,uuid,uuid), smarter_private.hg_host_figures(date).
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='30s';

CREATE FUNCTION smarter_private.hg_host_figures(p_day date)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 WITH happened AS (
   SELECT 'signedUp' AS what, a.user_id AS host, (min(a.accepted_at) AT TIME ZONE 'America/Chicago')::date AS day
     FROM public.hg_terms_acceptance a WHERE a.kind = 'host' GROUP BY a.user_id
   UNION ALL
   -- Public from the start, or on the day its owner first made it public.
   SELECT 'published', h.owner_id, ((CASE WHEN coalesce(c.was = 'false', h.is_private IS FALSE AND c.at IS NULL) THEN h.created_at ELSE o.at END)
      AT TIME ZONE 'America/Chicago')::date
     FROM public.commander_home_groups h
     LEFT JOIN LATERAL (SELECT l.created_at AS at, coalesce(l.metadata -> 'before' ->> 'is_private', 'true') AS was
       FROM public.commander_home_audit_log l WHERE l.group_id = h.id AND l.action = 'group.settings_changed'
        AND l.metadata -> 'after' ? 'is_private' ORDER BY l.created_at LIMIT 1) c ON true
     LEFT JOIN LATERAL (SELECT min(l.created_at) AS at
       FROM public.commander_home_audit_log l WHERE l.group_id = h.id AND l.action = 'group.settings_changed'
        AND l.metadata -> 'after' ->> 'is_private' = 'false') o ON true
   UNION ALL
   -- A schedule finishes on its own, so a finished game counts only when a
   -- player other than the host was checked in or seated.
   SELECT 'firstGames', h.owner_id, min(e.scheduled_date)
     FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id = e.group_id
    WHERE e.status = 'completed' AND (
      EXISTS (SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id = e.id AND r.checked_in_at IS NOT NULL
        AND r.user_id IS DISTINCT FROM h.owner_id AND r.user_id IS DISTINCT FROM e.host_id)
      OR EXISTS (SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id = e.id AND s.seated_at IS NOT NULL
        AND s.user_id IS DISTINCT FROM h.owner_id AND s.user_id IS DISTINCT FROM e.host_id))
    GROUP BY h.owner_id
 )
 SELECT jsonb_build_object(
  'signedUp', count(*) FILTER (WHERE what = 'signedUp' AND day = p_day), 'signedUpWeek', count(*) FILTER (WHERE what = 'signedUp'),
  'published', count(*) FILTER (WHERE what = 'published' AND day = p_day), 'publishedWeek', count(*) FILTER (WHERE what = 'published'),
  'firstGames', count(*) FILTER (WHERE what = 'firstGames' AND day = p_day), 'firstGamesWeek', count(*) FILTER (WHERE what = 'firstGames'))
 FROM happened WHERE day BETWEEN p_day - 6 AND p_day AND host IS NOT NULL
  AND NOT public.fn_ca_is_fixture_account(host)
  AND NOT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = host
    AND (u.raw_app_meta_data ->> 'home_games_qualification_fixture' = 'true' OR lower(u.email) LIKE '%@probe.smarter.poker'))
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_host_figures(date) FROM PUBLIC, anon, authenticated, service_role;

DO $migration$
DECLARE r record; body text;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.fn_notification_type_pref_key(text)', 'cc6bb0a198013e73fd747acd5d8d0a65', 'ba36e16808966781ddefc4e1296ce8e8',
   $x$      ('home_group_request', 'home_group_request'),
$x$,
   $x$      ('home_group_request', 'home_group_request'),
      ('home_game_review', 'home_game_review'),
      ('home_host_tips', 'home_host_tips'),
      ('home_game_review_prompt', 'home_game_review'),
      ('home_local_demand', 'home_host_tips'),
      ('home_host_invite', 'home_host_tips'),
$x$),
  ('public.hg_daily_summary(date)', '9741c045c73afdf3b82566035ac199c9', 'b57a176b349417583b3148a0ebcd9b8e',
   $x$ SELECT jsonb_build_object('day',p_day,
$x$,
   $x$ SELECT jsonb_build_object('day',p_day,
  'hosts',smarter_private.hg_host_figures(p_day),
$x$)
 ) AS v(fn, before, after, was, becomes) LOOP
  body := pg_get_functiondef(r.fn::regprocedure);
  IF md5(body) <> r.before OR (length(body) - length(replace(body, r.was, ''))) / length(r.was) <> 1 THEN
   RAISE EXCEPTION 'HOME_GAMES_PREIMAGE_CHANGED: %', r.fn USING ERRCODE='55000'; END IF;
  EXECUTE replace(body, r.was, r.becomes);
  IF md5(pg_get_functiondef(r.fn::regprocedure)) <> r.after THEN
   RAISE EXCEPTION 'Post-image differs for % (%)', r.fn, md5(pg_get_functiondef(r.fn::regprocedure)); END IF;
 END LOOP;
END $migration$;

-- Plays the three scheduled notices for the release check's own host, player
-- and private group, then raises PTCAN so the inner block undoes every row,
-- notifications and queued pushes included. It answers which step failed.
CREATE FUNCTION public.hg_host_loop_canary(p_host uuid, p_player uuid, p_group uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' SET lock_timeout = '2s' AS $$
DECLARE
 step text := 'fixture'; mark constant text := 'Host Loop Canary'; place constant text := 'Qualification Check';
 -- About two in the afternoon where the test games are, whenever this runs.
 h int := (14 - extract(hour FROM now() AT TIME ZONE 'UTC')::int + 36) % 24 - 12;
 zone text; g uuid; games uuid[] := '{}'; ago interval;
BEGIN
 IF NOT smarter_private.hg_is_fixture_group(p_group)
  OR NOT EXISTS (SELECT 1 FROM public.commander_home_groups x WHERE x.id = p_group AND x.owner_id = p_host AND x.is_private AND x.is_active)
  OR (SELECT count(*) FROM auth.users u WHERE u.id IN (p_host, p_player) AND u.raw_app_meta_data ->> 'home_games_qualification_fixture' = 'true') <> 2
  OR NOT EXISTS (SELECT 1 FROM public.commander_home_members m WHERE m.group_id = p_group AND m.user_id = p_player AND m.status = 'approved') THEN
  RAISE EXCEPTION 'Release check accounts required' USING ERRCODE='22023';
 END IF;
 zone := 'Etc/GMT' || CASE WHEN h > 0 THEN '-' ELSE '+' END || abs(h);
 BEGIN
  DELETE FROM public.hg_host_notices WHERE user_id IN (p_host, p_player);
  step := 'games';
  -- Scheduled ahead and answered like any game, then moved into the past.
  FOREACH ago IN ARRAY ARRAY[interval '20 hours', interval '12 days', interval '20 days'] LOOP
   g := gen_random_uuid(); games := games || g;
   INSERT INTO public.commander_home_games(id, group_id, host_id, title, game_type, stakes, format, scheduled_date, start_time, status, timezone, max_players)
    VALUES (g, p_group, p_host, mark, 'nlhe', '1/2', 'cash', current_date + 60 + cardinality(games), time '20:00', 'scheduled', zone, 9);
   INSERT INTO public.commander_home_rsvps(game_id, user_id, response) VALUES (g, p_player, 'yes');
   UPDATE public.commander_home_rsvps SET checked_in_at = now() - ago, checked_in_by = p_host WHERE game_id = g AND user_id = p_player;
   UPDATE public.commander_home_games SET scheduled_date = ((now() - ago) AT TIME ZONE zone)::date,
     start_time = ((now() - ago) AT TIME ZONE zone)::time, status = 'completed' WHERE id = g;
  END LOOP;
  step := 'review';
  PERFORM public.fn_home_game_recap_prompt();
  IF (SELECT count(*) FROM public.notifications n WHERE n.user_id = p_player AND n.type = 'home_game_review_prompt' AND n.data ->> 'game_id' = games[1]::text) <> 1
   OR EXISTS (SELECT 1 FROM public.notifications n WHERE n.type = 'home_game_review_prompt' AND n.data ->> 'game_id' = ANY (games[2:3]::text[]))
   THEN RAISE EXCEPTION 'One review request was expected'; END IF;
  step := 'demand';
  -- An ordinary group for a moment, in a city no other host has.
  UPDATE public.commander_home_groups SET settings = settings - 'qualification_fixture', city = place, state = 'IL', timezone = zone,
    inactivity_hidden_sent_at = NULL WHERE id = p_group;
  PERFORM public.hg_send_demand_alerts(jsonb_build_array(jsonb_build_object('city', place, 'key', lower(place), 'states', jsonb_build_array('IL'),
    'game', 'NLH', 'label', 'NLH', 'players', jsonb_build_array(gen_random_uuid(), gen_random_uuid(), gen_random_uuid()))));
  IF NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = p_host AND n.type = 'home_local_demand' AND n.title = '3 Players Near ' || place || ' Want NLH')
   THEN RAISE EXCEPTION 'The demand alert did not arrive'; END IF;
  step := 'invite';
  PERFORM public.hg_send_host_invites();
  IF NOT EXISTS (SELECT 1 FROM public.hg_host_notices k WHERE k.user_id = p_player AND k.kind = 'host_invite' AND k.sent_at IS NOT NULL)
   OR NOT EXISTS (SELECT 1 FROM public.notifications n WHERE n.user_id = p_player AND n.type = 'home_host_invite' AND n.created_at >= now())
   THEN RAISE EXCEPTION 'The host invite did not arrive'; END IF;
  RAISE EXCEPTION 'undo' USING ERRCODE='PTCAN';
 EXCEPTION
  WHEN SQLSTATE 'PTCAN' THEN NULL;
  WHEN OTHERS THEN RETURN jsonb_build_object('ok', false, 'step', step, 'error', left(SQLERRM, 200));
 END;
 IF EXISTS (SELECT 1 FROM public.commander_home_games WHERE id = ANY (games))
  OR EXISTS (SELECT 1 FROM public.commander_home_groups WHERE id = p_group AND city = place)
  THEN RAISE EXCEPTION 'The host loop check left a record behind'; END IF;
 RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.hg_host_loop_canary(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hg_host_loop_canary(uuid, uuid, uuid) TO service_role;

-- @probe-for: public.fn_notification_type_pref_key
-- @probe-for: public.hg_daily_summary
-- @probe-for: public.hg_host_loop_canary
DO $probe$
BEGIN
 IF public.fn_notification_type_pref_key('home_game_review_prompt') IS DISTINCT FROM 'home_game_review'
  OR public.fn_notification_type_pref_key('home_local_demand') IS DISTINCT FROM 'home_host_tips'
  OR public.fn_notification_type_pref_key('home_host_invite') IS DISTINCT FROM 'home_host_tips'
  OR public.fn_notification_type_pref_key('home_group_request') IS DISTINCT FROM 'home_group_request' THEN
  RAISE EXCEPTION 'post-apply assertion failed: alert switches'; END IF;
 IF public.hg_daily_summary(current_date) -> 'hosts' -> 'signedUpWeek' IS NULL THEN
  RAISE EXCEPTION 'post-apply assertion failed: host figures'; END IF;
 IF has_function_privilege('authenticated', 'public.hg_host_loop_canary(uuid,uuid,uuid)', 'EXECUTE')
  OR has_function_privilege('authenticated', 'public.hg_daily_summary(date)', 'EXECUTE') THEN
  RAISE EXCEPTION 'post-apply assertion failed: grants'; END IF;
 BEGIN
  PERFORM public.hg_host_loop_canary(gen_random_uuid(), gen_random_uuid(), gen_random_uuid());
  RAISE EXCEPTION 'the canary ran for an unmarked account';
 EXCEPTION WHEN invalid_parameter_value THEN NULL;
 END;
END $probe$;
COMMIT;
