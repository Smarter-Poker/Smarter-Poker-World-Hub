-- TIER: 2
-- AFFECTS: complete_home_game, fn_home_game_auto_complete, hg_member_reliability.
-- IRREVERSIBLE: no. No table, row or grant changes.
-- @live-proof: to_regprocedure('smarter_private.hg_roll_was_taken(uuid,uuid)') IS NOT NULL
--
-- WHY: finishing a game marked every yes without a check-in as a no-show, though
-- most hosts never use check-in. Each mark is a strike, and a group may ban a
-- player after a number of strikes, so players who came could be banned. A missing
-- check-in means something only when the host was checking players in. The host's
-- own reply is never a no-show, and the reliability a host reads counts only games
-- where the player's arrival or absence was really recorded.
--
-- ROLLBACK: replace each new fragment below with the old one, then
-- DROP FUNCTION smarter_private.hg_roll_was_taken(uuid,uuid).
BEGIN;
SET LOCAL lock_timeout='3s';

CREATE FUNCTION smarter_private.hg_roll_was_taken(p_game uuid, p_user uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT EXISTS (SELECT 1 FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id = e.group_id
   WHERE e.id = p_game AND p_user IS DISTINCT FROM e.host_id AND p_user IS DISTINCT FROM h.owner_id)
  -- Somebody other than the player recorded an arrival: the host was at the door.
  AND EXISTS (SELECT 1 FROM public.commander_home_rsvps r
   WHERE r.game_id = p_game AND r.checked_in_at IS NOT NULL AND r.checked_in_by <> r.user_id)
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_roll_was_taken(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

DO $migration$
DECLARE r record; body text;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.complete_home_game(uuid,uuid)', 'b4fbe7416e6779d482533bad36bdbe3b', '620aa0b0684a053f5d5cda80b72e2ca9',
   'AND checked_in_at IS NULL;', 'AND checked_in_at IS NULL AND smarter_private.hg_roll_was_taken(game_id, user_id);'),
  ('public.fn_home_game_auto_complete()', 'e76429827001e00cf6543931a4408a33', '2c897bb2c2a942c0eac505f9ba30eb3d',
   'AND checked_in_at IS NULL;', 'AND checked_in_at IS NULL AND smarter_private.hg_roll_was_taken(game_id, user_id);'),
  ('public.hg_member_reliability(uuid)', '1dd94ec3bc32e0eab04dbc661b945afe', '511e8f8504eac6a72aab6b3f0b633584',
   'AND g.status IN (''completed'', ''in_progress'')', 'AND g.status IN (''completed'', ''in_progress'') AND (r.checked_in_at IS NOT NULL OR r.flaked IS TRUE)')
 ) AS v(fn, before, after, was, becomes) LOOP
  body := pg_get_functiondef(r.fn::regprocedure);
  IF md5(body) <> r.before OR (length(body) - length(replace(body, r.was, ''))) / length(r.was) <> 1 THEN
   RAISE EXCEPTION 'HOME_GAMES_PREIMAGE_CHANGED: %', r.fn USING ERRCODE='55000'; END IF;
  EXECUTE replace(body, r.was, r.becomes);
  IF md5(pg_get_functiondef(r.fn::regprocedure)) <> r.after THEN
   RAISE EXCEPTION 'Post-image differs for % (%)', r.fn, md5(pg_get_functiondef(r.fn::regprocedure)); END IF;
 END LOOP;
END $migration$;

-- @probe-for: public.complete_home_game
-- @probe-for: public.fn_home_game_auto_complete
-- @probe-for: public.hg_member_reliability
-- @probe-for: smarter_private.hg_roll_was_taken
DO $probe$
DECLARE who uuid := gen_random_uuid(); x uuid := gen_random_uuid();
BEGIN
 IF smarter_private.hg_roll_was_taken(x, who) THEN RAISE EXCEPTION 'an unknown game has no roll'; END IF;
 PERFORM set_config('request.jwt.claim.sub', who::text, true);
 PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true);
 BEGIN PERFORM public.complete_home_game(x, who); EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN PERFORM public.hg_member_reliability(x); EXCEPTION WHEN raise_exception THEN NULL; END;
 PERFORM public.fn_home_game_auto_complete();
 RAISE EXCEPTION 'probe-unwind';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'probe-unwind' THEN RAISE; END IF;
END $probe$;
COMMIT;
