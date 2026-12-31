-- TIER:         2
-- AUTHOR:       Home Games (host loop: arrivals, reviews, demand, new hosts, dead listings).
-- AFFECTS:      new relation public.hg_host_notices; triggers on commander_home_members
--               and commander_home_games; the functions named in the live proofs below.
-- IRREVERSIBLE: no. Nothing is deleted.
-- periodic-work: none added. home-group-stale-sweep, home-game-recap-prompt and the
--               minute push dispatcher keep their schedules.
-- @live-proof: (SELECT relrowsecurity FROM pg_catalog.pg_class WHERE oid = 'public.hg_host_notices'::regclass)
-- @live-proof: EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = 'public.commander_home_members'::regclass AND tgname = 'ab_hg_block_guard' AND tgenabled = 'O')
-- @live-proof: EXISTS (SELECT 1 FROM pg_catalog.pg_trigger WHERE tgrelid = 'public.commander_home_games'::regclass AND tgname = 'hg_relist_on_game' AND tgenabled = 'O')
-- @live-proof: md5(pg_get_functiondef('public.fn_hg_enforce_rsvp_membership_state()'::regprocedure)) = 'fc17f79870a7519929ac31c41d52c46b'
-- @live-proof: md5(pg_get_functiondef('public.fn_home_game_recap_prompt()'::regprocedure)) = '3ab442cab893b6c0897dfa8a17bcf704'
-- @live-proof: md5(pg_get_functiondef('public.fn_home_group_stale_sweep(integer,integer)'::regprocedure)) = '3d83edfaeac770690479cc97cecb6953'
-- @live-proof: md5(pg_get_functiondef('public.fn_list_user_public_home_groups(uuid,integer)'::regprocedure)) = 'dc81cdfe394af062bf66c3d5ba6d89f6'
-- @live-proof: md5(pg_get_functiondef('public.get_daily_tournaments_unified(date,text,text,boolean,integer,integer)'::regprocedure)) = '0cb81b298237210fc77aa778d7021d10'
-- @live-proof: md5(pg_get_functiondef('public.get_friends_home_activity(uuid,integer)'::regprocedure)) = 'e4023073f24de9ca676bf5418fdd471a'
-- @live-proof: md5(pg_get_functiondef('public.get_home_game_tournaments_for_date(date,text,integer)'::regprocedure)) = 'd8e44844a9742ae5f7bbdcd0a9ff02a3'
-- @live-proof: md5(pg_get_functiondef('public.get_home_group_public_detail(text,uuid,integer)'::regprocedure)) = 'c1591f95c712346815d412e594b35edf'
-- @live-proof: md5(pg_get_functiondef('public.get_home_group_visibility_status(uuid,integer)'::regprocedure)) = '8fcbed5f91fecc0f04012fb6b72c9559'
-- @live-proof: md5(pg_get_functiondef('public.get_home_groups_facets()'::regprocedure)) = 'f1f30150e9119581ac6015746cd8ebb1'
-- @live-proof: md5(pg_get_functiondef('public.get_host_dashboard(uuid,uuid,integer)'::regprocedure)) = '7e923ff9f06c91c6b2f14f95820f8930'
-- @live-proof: md5(pg_get_functiondef('public.get_poker_near_me_unified(numeric,numeric,numeric,boolean,boolean,text,integer,integer)'::regprocedure)) = '357ee9f77e5596a34252f16bd323da60'
-- @live-proof: md5(pg_get_functiondef('public.get_recommended_home_groups(uuid,integer)'::regprocedure)) = '1bc271d4e048a0a911c631f28589d1d9'
-- @live-proof: md5(pg_get_functiondef('public.get_trending_home_groups(integer,numeric,numeric,integer)'::regprocedure)) = '2c181cb8284a644842eb6d5ac117b215'
-- @live-proof: md5(pg_get_functiondef('public.hg_board(uuid)'::regprocedure)) = '967d31b32366e9327821a65c4728b495'
-- @live-proof: md5(pg_get_functiondef('public.hg_lineup_action(uuid,text,jsonb)'::regprocedure)) = '81c91adef3561ecb3d88b4d0032cd686'
-- @live-proof: md5(pg_get_functiondef('public.hg_listing(uuid,jsonb)'::regprocedure)) = '60c2b195aef71f31a97eef61a5edd763'
-- @live-proof: md5(pg_get_functiondef('public.hg_my_nights(boolean)'::regprocedure)) = 'ccabfa81279a5b2f58d3437c36204016'
-- @live-proof: md5(pg_get_functiondef('public.hg_night_directory(uuid[])'::regprocedure)) = '9622e04d524336eb5a16bc4e017b923b'
-- @live-proof: md5(pg_get_functiondef('public.hg_plan_ops()'::regprocedure)) = 'e8ca518d1a0f56979a9e5a961770fdc0'
-- @live-proof: md5(pg_get_functiondef('public.hg_set_group_active(uuid,boolean)'::regprocedure)) = 'be52460fb4cc41c355ac21fe962f8fe4'
-- @live-proof: md5(pg_get_functiondef('public.revive_home_group(uuid,uuid)'::regprocedure)) = 'febb7c23eaf6010d81401e3fa6339537'
-- @live-proof: md5(pg_get_functiondef('public.rpc_hg_list_public_tournaments(uuid)'::regprocedure)) = '95fee7ecbbbfbc7184bd8a58b4c49c1e'
-- @live-proof: md5(pg_get_functiondef('public.search_home_groups(text,text,text,text,text,double precision,double precision,numeric,boolean,uuid,integer,integer)'::regprocedure)) = 'f69d4445bfd06ae3a0bf7e9f18fd472f'
-- @live-proof: md5(pg_get_functiondef('public.search_home_groups_v2(text,text,text,text,text,text[],numeric,numeric,integer,boolean,uuid,integer,integer)'::regprocedure)) = 'f375f26f3137e7d9cdbd206fb92c787d'
-- @live-proof: md5(pg_get_functiondef('public.search_poker_unified(text,text,text,boolean,boolean,integer,integer)'::regprocedure)) = 'd8226c1970dd0a38e910311cd1622f07'
-- @live-proof: md5(pg_get_functiondef('public.search_unified_entities(text,text,text,text,integer)'::regprocedure)) = '3c7a1b92063a15f59d483d695f277bcf'
-- @probe-exempt: public.fn_hg_enforce_rsvp_membership_state a trigger function cannot be called directly; World Hub's PostgreSQL test drives it.
--
-- WHY:
-- 1. A player and a host who blocked each other could still end up in one group:
--    join_home_group and the invite token never read the block. Every way in
--    writes commander_home_members, so the block is refused there.
-- 2. No check-in has ever been recorded. A player could only check in with a
--    numbered seat, and could do it days early. hg_player_here takes one tap
--    from a player who said yes, from two hours before the start to six after.
-- 3. The review request read a preference that is false by default and shown on
--    no screen, stamped the request as sent when nothing was sent, asked the
--    host about their own game, and ran at four in the morning Chicago time.
-- 4. Hosts are told when three or more players near them want a game.
-- 5. A player checked in to three games may be invited, once, to host.
-- 6. A listing went dark after 45 quiet days whether or not the host had been
--    asked. It is now hidden only by the sweep, only after 60 quiet days and an
--    unanswered question 14 days old, and every public read asks hg_listed.
--    The marks the old sweep left in June belong to the old rule and are
--    cleared, so nothing is hidden by installing this file.
--
-- ROLLBACK (copy into a new migration): drop the triggers ab_hg_block_guard and
-- hg_relist_on_game, restore each replaced body from its pre-image md5 below,
-- then drop the new functions and public.hg_host_notices.
BEGIN;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='60s';

DO $pre$
BEGIN
 IF to_regclass('public.hg_host_notices') IS NOT NULL OR to_regprocedure('public.hg_listed(boolean,boolean,timestamptz)') IS NOT NULL THEN
  RAISE EXCEPTION 'pre-flight failed: this file is already installed' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.fn_hg_enforce_rsvp_membership_state()'::regprocedure)) IS DISTINCT FROM '3e2051c4eda50f29c6e692a0f2749ee7' THEN
  RAISE EXCEPTION 'pre-flight failed: fn_hg_enforce_rsvp_membership_state is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.fn_home_game_recap_prompt()'::regprocedure)) IS DISTINCT FROM '93de0f1e3b061941012be6e8b727382e' THEN
  RAISE EXCEPTION 'pre-flight failed: fn_home_game_recap_prompt is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.fn_home_group_stale_sweep(integer,integer)'::regprocedure)) IS DISTINCT FROM '17597a550f030f0320a865521cbf05d5' THEN
  RAISE EXCEPTION 'pre-flight failed: fn_home_group_stale_sweep is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.fn_list_user_public_home_groups(uuid,integer)'::regprocedure)) IS DISTINCT FROM '72787101a9faee83ace54f7817ff1136' THEN
  RAISE EXCEPTION 'pre-flight failed: fn_list_user_public_home_groups is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_daily_tournaments_unified(date,text,text,boolean,integer,integer)'::regprocedure)) IS DISTINCT FROM 'b63ce1e63172932ef025794e49df70bf' THEN
  RAISE EXCEPTION 'pre-flight failed: get_daily_tournaments_unified is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_friends_home_activity(uuid,integer)'::regprocedure)) IS DISTINCT FROM '7390e2b5f4d3799fea3b05f1d4deaa3c' THEN
  RAISE EXCEPTION 'pre-flight failed: get_friends_home_activity is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_home_game_tournaments_for_date(date,text,integer)'::regprocedure)) IS DISTINCT FROM '085076db5c3713113b295c4b92737af6' THEN
  RAISE EXCEPTION 'pre-flight failed: get_home_game_tournaments_for_date is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_home_group_public_detail(text,uuid,integer)'::regprocedure)) IS DISTINCT FROM '19839c2a8b42578d7c3b71382b66cd97' THEN
  RAISE EXCEPTION 'pre-flight failed: get_home_group_public_detail is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_home_group_visibility_status(uuid,integer)'::regprocedure)) IS DISTINCT FROM '2809d3b1389b2423c484e1f8d466abb1' THEN
  RAISE EXCEPTION 'pre-flight failed: get_home_group_visibility_status is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_home_groups_facets()'::regprocedure)) IS DISTINCT FROM '2d5298bccad99125de696f9a5bf93a67' THEN
  RAISE EXCEPTION 'pre-flight failed: get_home_groups_facets is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_host_dashboard(uuid,uuid,integer)'::regprocedure)) IS DISTINCT FROM 'd0fe34a27bfb9e8e0b4ae561ccf00551' THEN
  RAISE EXCEPTION 'pre-flight failed: get_host_dashboard is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_poker_near_me_unified(numeric,numeric,numeric,boolean,boolean,text,integer,integer)'::regprocedure)) IS DISTINCT FROM 'e8471a1a70f2c9dfed0fc21b90829482' THEN
  RAISE EXCEPTION 'pre-flight failed: get_poker_near_me_unified is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_recommended_home_groups(uuid,integer)'::regprocedure)) IS DISTINCT FROM '506985c13fd95761b823f4fed41e3c66' THEN
  RAISE EXCEPTION 'pre-flight failed: get_recommended_home_groups is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.get_trending_home_groups(integer,numeric,numeric,integer)'::regprocedure)) IS DISTINCT FROM '3f79db65d9bb9976936e665e9a9353b3' THEN
  RAISE EXCEPTION 'pre-flight failed: get_trending_home_groups is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.hg_board(uuid)'::regprocedure)) IS DISTINCT FROM '041f72fa7d6911bbe89e48a9bdc4ddba' THEN
  RAISE EXCEPTION 'pre-flight failed: hg_board is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.hg_lineup_action(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '117a6786e8b113aec7e9abddf75cc132' THEN
  RAISE EXCEPTION 'pre-flight failed: hg_lineup_action is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.hg_listing(uuid,jsonb)'::regprocedure)) IS DISTINCT FROM '0d790218e958da19be8dbe901e2a3ed8' THEN
  RAISE EXCEPTION 'pre-flight failed: hg_listing is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.hg_my_nights(boolean)'::regprocedure)) IS DISTINCT FROM 'b6c04868eed7d06c2fcbe3a523229403' THEN
  RAISE EXCEPTION 'pre-flight failed: hg_my_nights is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.hg_night_directory(uuid[])'::regprocedure)) IS DISTINCT FROM '2a92ada1c957f3eac9c98b3e8438f777' THEN
  RAISE EXCEPTION 'pre-flight failed: hg_night_directory is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.hg_plan_ops()'::regprocedure)) IS DISTINCT FROM '8295aa618e695f8072bab7817dbad0cd' THEN
  RAISE EXCEPTION 'pre-flight failed: hg_plan_ops is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.hg_set_group_active(uuid,boolean)'::regprocedure)) IS DISTINCT FROM '6464b7c941fb6182cab6a731c1bcbdf0' THEN
  RAISE EXCEPTION 'pre-flight failed: hg_set_group_active is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.revive_home_group(uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'fc66a02a03bb9ec74c47cc8e46d4edb7' THEN
  RAISE EXCEPTION 'pre-flight failed: revive_home_group is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.rpc_hg_list_public_tournaments(uuid)'::regprocedure)) IS DISTINCT FROM '36e546b5b1aed830270b0171b5f5657e' THEN
  RAISE EXCEPTION 'pre-flight failed: rpc_hg_list_public_tournaments is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.search_home_groups(text,text,text,text,text,double precision,double precision,numeric,boolean,uuid,integer,integer)'::regprocedure)) IS DISTINCT FROM 'a7bc3b7e1a1e5b09f791c1a44327ffce' THEN
  RAISE EXCEPTION 'pre-flight failed: search_home_groups is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.search_home_groups_v2(text,text,text,text,text,text[],numeric,numeric,integer,boolean,uuid,integer,integer)'::regprocedure)) IS DISTINCT FROM 'b21005374ebb319964301732e4f1822a' THEN
  RAISE EXCEPTION 'pre-flight failed: search_home_groups_v2 is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.search_poker_unified(text,text,text,boolean,boolean,integer,integer)'::regprocedure)) IS DISTINCT FROM 'ae61c1ff60ab9ef210d2c5761c767046' THEN
  RAISE EXCEPTION 'pre-flight failed: search_poker_unified is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
 IF md5(pg_get_functiondef('public.search_unified_entities(text,text,text,text,integer)'::regprocedure)) IS DISTINCT FROM 'f7edfd146650c0bd6e12c507b5e08f74' THEN
  RAISE EXCEPTION 'pre-flight failed: search_unified_entities is not the body read on 2026-12-30' USING ERRCODE='55000'; END IF;
END $pre$;

CREATE TABLE public.hg_host_notices (
 user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK (kind IN ('demand','host_invite')),
 subject text NOT NULL DEFAULT '' CHECK (length(subject) <= 120),
 sent_at timestamptz,
 dismissed_at timestamptz,
 PRIMARY KEY (user_id, kind, subject)
);
ALTER TABLE public.hg_host_notices ENABLE ROW LEVEL SECURITY;
CREATE POLICY hg_host_notices_no_direct_access ON public.hg_host_notices FOR ALL USING (false) WITH CHECK (false);
REVOKE ALL ON TABLE public.hg_host_notices FROM PUBLIC, anon, authenticated, service_role;

-- The one rule for "this group is on public pages". src/lib/home-games/
-- locationUtils.js isGroupPubliclyVisible is the same rule for JavaScript.
CREATE FUNCTION public.hg_listed(p_active boolean, p_private boolean, p_hidden timestamptz)
 RETURNS boolean LANGUAGE sql IMMUTABLE PARALLEL SAFE SET search_path = '' AS $$
 SELECT p_active IS TRUE AND p_private IS FALSE AND p_hidden IS NULL
$$;
REVOKE ALL ON FUNCTION public.hg_listed(boolean, boolean, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.hg_listed(boolean, boolean, timestamptz) TO anon, authenticated, service_role;
GRANT SELECT (inactivity_hidden_sent_at) ON TABLE public.commander_home_groups TO anon; -- security-ok: a time only; the listing functions that run as the visitor read it, and row security still decides the rows

-- The instant a game starts: its own zone, else its group's.
CREATE FUNCTION smarter_private.hg_game_starts(p_game uuid)
 RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT (e.scheduled_date + coalesce(e.start_time, time '19:00'))
   AT TIME ZONE coalesce(nullif(e.timezone,''), nullif(h.timezone,''), 'America/Chicago')
 FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id = e.group_id WHERE e.id = p_game
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_game_starts(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION smarter_private.hg_arrival_window(p_game uuid)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 SELECT CASE WHEN now() < s - interval '2 hours' THEN 'early' WHEN now() > s + interval '6 hours' THEN 'closed' ELSE 'open' END
 FROM smarter_private.hg_game_starts(p_game) s
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_arrival_window(uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Ten in the morning to eight in the evening where the game is.
CREATE FUNCTION smarter_private.hg_daytime(p_zone text)
 RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
 SELECT extract(hour FROM now() AT TIME ZONE coalesce(nullif(p_zone,''), 'America/Chicago')) BETWEEN 10 AND 19
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_daytime(text) FROM PUBLIC, anon, authenticated, service_role;

-- Writes one notice and answers whether the player really has it. A switch the
-- player turned off, a refused row and a failed insert are all false, so a
-- caller never records a notice nobody received.
CREATE FUNCTION smarter_private.hg_notice(p_user uuid, p_type text, p_pref text, p_title text, p_message text, p_link text, p_data jsonb)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE kept boolean;
BEGIN
 IF p_user IS NULL OR EXISTS (SELECT 1 FROM public.notification_preferences n
    WHERE n.user_id = p_user AND public.fn_notification_pref_off(n.push_type_prefs -> p_pref)) THEN RETURN false; END IF;
 INSERT INTO public.notifications(user_id, type, title, message, link, data, read)
 VALUES (p_user, p_type, p_title, p_message, p_link, coalesce(p_data, '{}'::jsonb), false)
 RETURNING (data ->> 'turned_off') IS DISTINCT FROM 'true' INTO kept;
 RETURN coalesce(kept, false);
EXCEPTION WHEN OTHERS THEN
 RAISE WARNING 'hg_notice: % was not delivered, SQLSTATE %', p_type, SQLSTATE;
 RETURN false;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_notice(uuid, text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- 1. A block between a player and the group's owner, in either direction,
-- closes every way in at once: code, invite token, one-time pass, approval,
-- roster and direct insert all end as a row in commander_home_members.
CREATE FUNCTION smarter_private.hg_block_guard()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 IF NEW.user_id IS NULL OR NEW.status NOT IN ('pending','approved') THEN RETURN NEW; END IF;
 IF TG_OP = 'UPDATE' AND OLD.status IS NOT DISTINCT FROM NEW.status
    AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id AND OLD.group_id IS NOT DISTINCT FROM NEW.group_id THEN RETURN NEW; END IF;
 IF EXISTS (SELECT 1 FROM public.commander_home_groups h WHERE h.id = NEW.group_id AND h.owner_id <> NEW.user_id
    AND public.fn_players_are_blocked(h.owner_id, NEW.user_id)) THEN
   -- The words an unknown group gets, so the block is never revealed.
   RAISE EXCEPTION 'GROUP_NOT_FOUND';
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_block_guard() FROM PUBLIC, anon, authenticated, service_role;
-- After aa_hg_direct_write, which rewrites the status a browser sent.
CREATE TRIGGER ab_hg_block_guard BEFORE INSERT OR UPDATE OF status, user_id, group_id ON public.commander_home_members
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_block_guard();

-- 2. "I'm Here": one tap, no seat number needed, only around the game itself.
CREATE FUNCTION public.hg_player_here(p_game uuid)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid uuid := auth.uid(); reply record; seat record; old_guc text; stamp timestamptz;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 PERFORM 1 FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id = e.group_id
  WHERE e.id = p_game AND h.is_active AND e.status IN ('scheduled','confirmed','in_progress')
    AND (h.owner_id = uid OR EXISTS (SELECT 1 FROM public.commander_home_members m
      WHERE m.group_id = h.id AND m.user_id = uid AND m.status = 'approved' AND m.banned_at IS NULL))
  FOR UPDATE OF e;
 IF NOT FOUND THEN RAISE EXCEPTION 'GAME_UNAVAILABLE'; END IF;
 SELECT v.response, v.checked_in_at INTO reply FROM public.commander_home_rsvps v WHERE v.game_id = p_game AND v.user_id = uid FOR UPDATE;
 IF NOT FOUND OR reply.response IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'SEAT_REQUIRED'; END IF;
 SELECT s.id, s.arrival_at INTO seat FROM public.commander_home_seat_reservations s
  WHERE s.seat_event_id = p_game AND s.user_id = uid AND NOT s.is_guest AND s.status IN ('reserved','seated') LIMIT 1 FOR UPDATE;
 IF reply.checked_in_at IS NOT NULL AND (seat.id IS NULL OR seat.arrival_at IS NOT NULL) THEN
   RETURN jsonb_build_object('ok', true, 'here', reply.checked_in_at, 'already', true);
 END IF;
 CASE smarter_private.hg_arrival_window(p_game)
  WHEN 'early' THEN RAISE EXCEPTION 'ARRIVAL_NOT_OPEN';
  WHEN 'closed' THEN RAISE EXCEPTION 'ARRIVAL_CLOSED';
  ELSE NULL;
 END CASE;
 stamp := coalesce(reply.checked_in_at, seat.arrival_at, now());
 old_guc := current_setting('app.hg_self_checkin_allowed', true);
 PERFORM set_config('app.hg_self_checkin_allowed', '1', true);
 UPDATE public.commander_home_rsvps SET checked_in_at = stamp, checked_in_by = uid
  WHERE game_id = p_game AND user_id = uid AND checked_in_at IS NULL;
 PERFORM set_config('app.hg_self_checkin_allowed', coalesce(old_guc, ''), true);
 UPDATE public.commander_home_seat_reservations SET arrival_at = stamp, late_until = NULL WHERE id = seat.id AND arrival_at IS NULL;
 PERFORM public.hg_refresh_offers(p_game);
 RETURN jsonb_build_object('ok', true, 'here', stamp, 'already', false);
END $$;
REVOKE ALL ON FUNCTION public.hg_player_here(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hg_player_here(uuid) TO authenticated;

-- The host's correction: a check-in that was not true comes off again, whoever
-- recorded it. A player already dealt in is released or moved instead.
CREATE FUNCTION public.hg_undo_arrival(p_game uuid, p_reservation uuid DEFAULT NULL, p_member uuid DEFAULT NULL)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE who uuid; seat record;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 IF NOT smarter_private.hg_floor_host(p_game, auth.uid()) THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
 PERFORM 1 FROM public.commander_home_games e WHERE e.id = p_game AND e.status IN ('scheduled','confirmed','in_progress') FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'GAME_UNAVAILABLE'; END IF;
 IF p_reservation IS NOT NULL THEN
   SELECT s.user_id INTO who FROM public.commander_home_seat_reservations s
    WHERE s.id = p_reservation AND s.seat_event_id = p_game AND NOT s.is_guest AND s.status IN ('reserved','seated');
 ELSE
   SELECT m.user_id INTO who FROM public.commander_home_members m
    JOIN public.commander_home_games e ON e.group_id = m.group_id WHERE e.id = p_game AND m.id = p_member;
 END IF;
 IF who IS NULL THEN RAISE EXCEPTION 'PLAYER_UNAVAILABLE'; END IF;
 SELECT s.id, s.status INTO seat FROM public.commander_home_seat_reservations s
  WHERE s.seat_event_id = p_game AND s.user_id = who AND NOT s.is_guest AND s.status IN ('reserved','seated') LIMIT 1 FOR UPDATE;
 IF seat.status = 'seated' THEN RAISE EXCEPTION 'ALREADY_SEATED'; END IF;
 UPDATE public.commander_home_rsvps SET checked_in_at = NULL, checked_in_by = NULL WHERE game_id = p_game AND user_id = who AND checked_in_at IS NOT NULL;
 UPDATE public.commander_home_seat_reservations SET arrival_at = NULL WHERE id = seat.id AND arrival_at IS NOT NULL;
 RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.hg_undo_arrival(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hg_undo_arrival(uuid, uuid, uuid) TO authenticated;

-- 3. One review request per checked-in player, never to the host.
CREATE OR REPLACE FUNCTION public.fn_home_game_recap_prompt()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE sent_ int := 0; a record;
BEGIN
 -- The row a review needs (home_game_reviews_insert): a yes, a check-in, a
 -- completed game and a host who is somebody else. The clock runs from the
 -- game's start: updated_at moves whenever anything about a game changes.
 FOR a IN
   SELECT r.id, r.user_id, r.game_id, e.title, e.group_id
     FROM public.commander_home_rsvps r
     JOIN public.commander_home_games e ON e.id = r.game_id
     JOIN public.commander_home_groups h ON h.id = e.group_id
    WHERE r.review_prompt_sent_at IS NULL AND r.checked_in_at IS NOT NULL AND r.response = 'yes'
      AND e.status = 'completed' AND e.scheduled_date >= current_date - 9
      AND r.user_id <> e.host_id AND r.user_id <> h.owner_id
      AND smarter_private.hg_game_starts(e.id) BETWEEN now() - interval '7 days' AND now() - interval '8 hours'
      AND smarter_private.hg_daytime(coalesce(nullif(e.timezone,''), h.timezone))
      AND NOT EXISTS (SELECT 1 FROM public.commander_home_game_reviews v WHERE v.game_id = r.game_id AND v.reviewer_id = r.user_id)
    ORDER BY r.id LIMIT 500 FOR UPDATE OF r SKIP LOCKED
 LOOP
   -- Stamped only when the player has the request.
   IF smarter_private.hg_notice(a.user_id, 'home_game_review_prompt', 'home_game_review',
     'How Was ' || coalesce(nullif(btrim(a.title), ''), 'The Game') || '?',
     'You Were There. Leave A Quick Review For The Host And The Next Player.',
     '/hub/commander/home-games/' || a.group_id || '?review=' || a.game_id,
     jsonb_build_object('game_id', a.game_id, 'group_id', a.group_id)) THEN
     UPDATE public.commander_home_rsvps SET review_prompt_sent_at = now() WHERE id = a.id;
     sent_ := sent_ + 1;
   END IF;
 END LOOP;
 RETURN jsonb_build_object('success', true, 'prompts_sent', sent_, 'run_at', now());
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_home_game_recap_prompt() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_home_game_recap_prompt() TO service_role;

-- 6. When somebody who runs a group last did something for it. Not
-- last_activity_at: a stranger's join request moves that, so an abandoned
-- listing that players kept asking to join could never be found.
CREATE FUNCTION smarter_private.hg_host_active_at(p_group uuid)
 RETURNS timestamptz LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 WITH staff AS (
   SELECT owner_id AS id FROM public.commander_home_groups WHERE id = p_group
   UNION SELECT user_id FROM public.commander_home_members WHERE group_id = p_group AND role = 'admin' AND status = 'approved' AND user_id IS NOT NULL)
 SELECT greatest(h.created_at,
  -- A game on the books counts while it is ahead. One the calendar wrote by
  -- itself counts only once a player says yes: a typical day is not a game.
  (SELECT now() FROM public.commander_home_games e WHERE e.group_id = h.id AND e.status IN ('scheduled','confirmed','in_progress')
     AND e.scheduled_date >= current_date - 1
     AND (NOT EXISTS (SELECT 1 FROM public.commander_home_audit_log l WHERE l.group_id = h.id AND l.target_id = e.id AND l.action = 'auto_generated')
       OR EXISTS (SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id = e.id AND r.response = 'yes' AND r.user_id <> h.owner_id)) LIMIT 1),
  -- A finished game counts when somebody checked in or a table ran.
  (SELECT max(smarter_private.hg_game_starts(e.id)) FROM public.commander_home_games e WHERE e.group_id = h.id AND e.status = 'completed'
     AND (EXISTS (SELECT 1 FROM public.commander_home_rsvps r WHERE r.game_id = e.id AND r.checked_in_at IS NOT NULL)
       OR EXISTS (SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id = e.id AND t.started_at IS NOT NULL))),
  (SELECT max(e.created_at) FROM public.commander_home_games e WHERE e.group_id = h.id
     AND NOT EXISTS (SELECT 1 FROM public.commander_home_audit_log l WHERE l.group_id = h.id AND l.target_id = e.id AND l.action = 'auto_generated')),
  (SELECT max(l.created_at) FROM public.commander_home_audit_log l WHERE l.group_id = h.id AND l.actor_id IN (SELECT s.id FROM staff s)),
  (SELECT max(p.created_at) FROM public.commander_home_posts p WHERE p.group_id = h.id AND p.author_id IN (SELECT s.id FROM staff s)))
 FROM public.commander_home_groups h
 WHERE h.id = p_group
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_host_active_at(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_home_group_stale_sweep(p_warning_days integer DEFAULT 60, p_hide_days integer DEFAULT 74)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 -- Sixty quiet days, then fourteen days to answer. A caller may allow more
 -- time, never less: the nightly job still passes the 35 and 45 of the old rule.
 quiet int := greatest(60, coalesce(p_warning_days, 60));
 answer int := greatest(14, coalesce(p_hide_days, 74) - greatest(60, coalesce(p_warning_days, 60)));
 warned_ int := 0; hidden_ int := 0; back_ int := 0; g record;
BEGIN
 -- The host did something since: the question is answered and the listing is back.
 UPDATE public.commander_home_groups h SET inactivity_warning_sent_at = NULL, inactivity_hidden_sent_at = NULL
  WHERE coalesce(h.inactivity_warning_sent_at, h.inactivity_hidden_sent_at) IS NOT NULL
    AND smarter_private.hg_host_active_at(h.id) > coalesce(h.inactivity_warning_sent_at, h.inactivity_hidden_sent_at);
 GET DIAGNOSTICS back_ = ROW_COUNT;

 -- Hidden only behind a question that was delivered and left unanswered.
 FOR g IN SELECT h.id, h.name, h.owner_id FROM public.commander_home_groups h
   WHERE public.hg_listed(h.is_active, h.is_private, h.inactivity_hidden_sent_at)
     AND h.inactivity_warning_sent_at <= now() - make_interval(days => answer)
     AND (h.visibility_override_until IS NULL OR h.visibility_override_until <= now())
     AND smarter_private.hg_host_active_at(h.id) <= now() - make_interval(days => quiet)
   ORDER BY h.id FOR UPDATE OF h SKIP LOCKED
 LOOP
   UPDATE public.commander_home_groups SET inactivity_hidden_sent_at = now() WHERE id = g.id;
   INSERT INTO public.commander_home_audit_log(group_id, actor_id, target_type, target_id, action, metadata)
   VALUES (g.id, NULL, 'group', g.id, 'hidden_inactive', '{"source":"stale_sweep"}');
   PERFORM smarter_private.hg_notice(g.owner_id, 'home_group_hidden', 'home_group_request',
     g.name || ' Is Off Public Search',
     'We Did Not Hear Back. Your Group, Members And History Are Unchanged. Tap To List It Again.',
     '/hub/commander/home-games/' || g.id || '/manage', jsonb_build_object('group_id', g.id, 'action', 'keep_listing'));
   hidden_ := hidden_ + 1;
 END LOOP;

 FOR g IN SELECT h.id, h.name, h.owner_id FROM public.commander_home_groups h
   WHERE public.hg_listed(h.is_active, h.is_private, h.inactivity_hidden_sent_at) AND h.inactivity_warning_sent_at IS NULL
     AND h.created_at <= now() - make_interval(days => quiet)
     AND (h.visibility_override_until IS NULL OR h.visibility_override_until <= now())
     AND smarter_private.hg_host_active_at(h.id) <= now() - make_interval(days => quiet)
   ORDER BY h.id FOR UPDATE OF h SKIP LOCKED
 LOOP
   IF smarter_private.hg_notice(g.owner_id, 'home_group_stale_warning', 'home_group_request',
     'Is Your Game Still Running?',
     g.name || ' Has Had No Games Or Updates For ' || quiet || ' Days. Tap Yes, Keep It Listed Within ' || answer
       || ' Days, Or It Comes Off Public Search. Nothing Is Deleted.',
     '/hub/commander/home-games/' || g.id || '/manage', jsonb_build_object('group_id', g.id, 'action', 'keep_listing')) THEN
     UPDATE public.commander_home_groups SET inactivity_warning_sent_at = now() WHERE id = g.id;
     warned_ := warned_ + 1;
   END IF;
 END LOOP;
 RETURN jsonb_build_object('success', true, 'warnings_sent', warned_, 'hidden_notices_sent', hidden_, 'relisted', back_, 'run_at', now());
END;
$function$;
REVOKE ALL ON FUNCTION public.fn_home_group_stale_sweep(integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_home_group_stale_sweep(integer, integer) TO service_role;

-- "Yes, Keep It Listed" and "List It Again": one tap, by the owner or a co-host.
-- Without p_keep it only answers where the listing stands.
CREATE FUNCTION public.hg_keep_listing(p_group uuid, p_keep boolean DEFAULT false)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid uuid := auth.uid(); h public.commander_home_groups%ROWTYPE;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 SELECT * INTO h FROM public.commander_home_groups WHERE id = p_group AND is_active
  AND (owner_id = uid OR EXISTS (SELECT 1 FROM public.commander_home_members m WHERE m.group_id = p_group AND m.user_id = uid
    AND m.status = 'approved' AND m.role = 'admin' AND m.banned_at IS NULL));
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_GROUP_STAFF'; END IF;
 IF p_keep THEN
   PERFORM public.revive_home_group(p_group, uid);
   SELECT * INTO h FROM public.commander_home_groups WHERE id = p_group;
 END IF;
 RETURN jsonb_build_object('ok', true, 'group', h.id, 'kept', p_keep IS TRUE,
  'asked', h.inactivity_warning_sent_at IS NOT NULL AND h.inactivity_hidden_sent_at IS NULL,
  'hidden', h.inactivity_hidden_sent_at IS NOT NULL,
  'listed', public.hg_listed(h.is_active, h.is_private, h.inactivity_hidden_sent_at),
  'hides_at', CASE WHEN h.inactivity_hidden_sent_at IS NULL THEN h.inactivity_warning_sent_at + interval '14 days' END);
END $$;
REVOKE ALL ON FUNCTION public.hg_keep_listing(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hg_keep_listing(uuid, boolean) TO authenticated;

-- A new game answers the question too. Deferred to commit, so a game the
-- calendar wrote is already marked as one when this looks.
CREATE FUNCTION smarter_private.hg_relist_on_game()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
 UPDATE public.commander_home_groups h SET inactivity_warning_sent_at = NULL, inactivity_hidden_sent_at = NULL
  WHERE h.id = NEW.group_id AND coalesce(h.inactivity_warning_sent_at, h.inactivity_hidden_sent_at) IS NOT NULL
    AND smarter_private.hg_host_active_at(h.id) > coalesce(h.inactivity_warning_sent_at, h.inactivity_hidden_sent_at);
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_relist_on_game() FROM PUBLIC, anon, authenticated, service_role;
CREATE CONSTRAINT TRIGGER hg_relist_on_game AFTER INSERT ON public.commander_home_games DEFERRABLE INITIALLY DEFERRED
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_relist_on_game();

-- 4. "5 Players Near Austin Want NLH", to hosts who could schedule it. The
-- dispatcher groups the requests with the same code the public page uses and
-- passes the player ids, so the host is never counted among their own demand.
-- p_demand: [{city, key, states, game, label, players}], at most 200 groups.
CREATE FUNCTION public.hg_send_demand_alerts(p_demand jsonb)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE d jsonb; host_ record; people uuid[]; n int; sent_ int := 0; subject_ text; lat_ numeric; lng_ numeric;
BEGIN
 IF jsonb_typeof(p_demand) IS DISTINCT FROM 'array' OR jsonb_array_length(p_demand) > 200 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('public.hg_send_demand_alerts', 0));
 FOR d IN SELECT value FROM jsonb_array_elements(p_demand) LOOP
   SELECT array_agg(DISTINCT x::uuid) INTO people FROM jsonb_array_elements_text(d -> 'players') x
    WHERE NOT public.fn_ca_is_fixture_account(x::uuid);
   IF coalesce(cardinality(people), 0) < 3 THEN CONTINUE; END IF;
   subject_ := left(lower(d -> 'states' ->> 0) || '|' || (d ->> 'key') || '|' || (d ->> 'game'), 120);
   SELECT c.lat, c.lng INTO lat_, lng_ FROM public.geocode_us_city(d ->> 'city', d -> 'states' ->> 0) c;
   FOR host_ IN
     SELECT DISTINCT ON (h.owner_id) h.owner_id, h.id FROM public.commander_home_groups h
      WHERE h.is_active AND h.owner_id IS NOT NULL AND h.inactivity_hidden_sent_at IS NULL
        AND lower(btrim(h.state)) IN (SELECT lower(s) FROM jsonb_array_elements_text(d -> 'states') s)
        AND (regexp_replace(replace(translate(lower(btrim(h.city)), '.''', ''), '-', ' '), '^st ', 'saint ') = d ->> 'key'
          -- Within thirty miles of the city the players named.
          OR 3959 * acos(least(1, greatest(-1, sin(radians(h.latitude)) * sin(radians(lat_))
            + cos(radians(h.latitude)) * cos(radians(lat_)) * cos(radians(h.longitude - lng_))))) <= 30)
        AND smarter_private.hg_daytime(h.timezone) AND NOT smarter_private.hg_is_fixture_group(h.id)
        AND smarter_private.hg_host_active_at(h.id) > now() - interval '60 days'
        -- Once per place and game in fourteen days, and one such notice a day at most.
        AND NOT EXISTS (SELECT 1 FROM public.hg_host_notices k WHERE k.user_id = h.owner_id AND k.kind = 'demand'
          AND k.sent_at > now() - CASE WHEN k.subject = subject_ THEN interval '14 days' ELSE interval '20 hours' END)
      ORDER BY h.owner_id, h.last_activity_at DESC NULLS LAST, h.id
   LOOP
     n := cardinality(array_remove(people, host_.owner_id));
     IF n < 3 THEN CONTINUE; END IF;
     IF smarter_private.hg_notice(host_.owner_id, 'home_local_demand', 'home_host_tips',
       n || ' Players Near ' || (d ->> 'city') || ' Want ' || (d ->> 'label'),
       'They Are Looking For A Home Game Right Now. Schedule One And They Can Find It.',
       '/hub/commander/home-games/' || host_.id || '/manage?tab=events&action=schedule',
       jsonb_build_object('group_id', host_.id)) THEN
       INSERT INTO public.hg_host_notices(user_id, kind, subject, sent_at) VALUES (host_.owner_id, 'demand', subject_, now())
        ON CONFLICT (user_id, kind, subject) DO UPDATE SET sent_at = excluded.sent_at;
       sent_ := sent_ + 1;
     END IF;
   END LOOP;
 END LOOP;
 RETURN sent_;
END $$;
REVOKE ALL ON FUNCTION public.hg_send_demand_alerts(jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hg_send_demand_alerts(jsonb) TO service_role;

-- 5. A regular who hosts nothing: what they usually play, and nothing about
-- whose game it was. NULL unless they were checked in to three finished games
-- of somebody else's, own no group and never dismissed the card.
CREATE FUNCTION smarter_private.hg_host_invite_facts(p_user uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
 WITH played AS (
   SELECT e.game_type, e.stakes, e.buyin_min, e.buyin_max, e.max_players, e.scheduled_date, e.id
     FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id = r.game_id
     JOIN public.commander_home_groups h ON h.id = e.group_id
    WHERE r.user_id = p_user AND r.response = 'yes' AND r.checked_in_at IS NOT NULL AND e.status = 'completed'
      AND e.host_id IS DISTINCT FROM p_user AND h.owner_id IS DISTINCT FROM p_user
 ), usual AS (
   SELECT p.*, count(*) OVER (PARTITION BY p.game_type, p.stakes) AS times FROM played p
 )
 SELECT jsonb_build_object('games', (SELECT count(*) FROM played), 'game_type', u.game_type, 'stakes', u.stakes,
   'buyin_min', u.buyin_min, 'buyin_max', u.buyin_max, 'max_players', u.max_players)
  FROM usual u
 WHERE (SELECT count(*) FROM played) >= 3
   AND NOT EXISTS (SELECT 1 FROM public.commander_home_groups h WHERE h.owner_id = p_user)
   AND NOT EXISTS (SELECT 1 FROM public.hg_host_notices k WHERE k.user_id = p_user AND k.kind = 'host_invite' AND k.dismissed_at IS NOT NULL)
 ORDER BY u.times DESC, u.scheduled_date DESC, u.id LIMIT 1
$$;
REVOKE ALL ON FUNCTION smarter_private.hg_host_invite_facts(uuid) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.hg_host_invite(p_dismiss boolean DEFAULT false)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE uid uuid := auth.uid();
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 IF p_dismiss THEN
   INSERT INTO public.hg_host_notices(user_id, kind, dismissed_at) VALUES (uid, 'host_invite', now())
    ON CONFLICT (user_id, kind, subject) DO UPDATE SET dismissed_at = coalesce(public.hg_host_notices.dismissed_at, excluded.dismissed_at);
 END IF;
 RETURN jsonb_build_object('ok', true, 'invite', smarter_private.hg_host_invite_facts(uid));
END $$;
REVOKE ALL ON FUNCTION public.hg_host_invite(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.hg_host_invite(boolean) TO authenticated;

CREATE FUNCTION public.hg_send_host_invites()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE p record; sent_ int := 0;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('public.hg_send_host_invites', 0));
 FOR p IN
   SELECT r.user_id, (array_agg(coalesce(nullif(e.timezone,''), h.timezone) ORDER BY e.scheduled_date DESC))[1] AS zone
     FROM public.commander_home_rsvps r JOIN public.commander_home_games e ON e.id = r.game_id
     JOIN public.commander_home_groups h ON h.id = e.group_id
    WHERE r.checked_in_at IS NOT NULL AND e.status = 'completed'
      AND NOT EXISTS (SELECT 1 FROM public.hg_host_notices k WHERE k.user_id = r.user_id AND k.kind = 'host_invite')
      AND NOT EXISTS (SELECT 1 FROM public.commander_home_groups own WHERE own.owner_id = r.user_id)
    GROUP BY r.user_id HAVING count(*) >= 3 ORDER BY r.user_id LIMIT 200
 LOOP
   IF smarter_private.hg_daytime(p.zone) AND smarter_private.hg_host_invite_facts(p.user_id) IS NOT NULL
      AND smarter_private.hg_notice(p.user_id, 'home_host_invite', 'home_host_tips', 'Ready To Host Your Own Game?',
        'You Have Played Enough Home Games To Know What Works. Start Yours With Your Usual Game Already Filled In.',
        '/hub/my-poker-nights#host-your-own', '{}'::jsonb) THEN
     INSERT INTO public.hg_host_notices(user_id, kind, sent_at) VALUES (p.user_id, 'host_invite', now());
     sent_ := sent_ + 1;
   END IF;
 END LOOP;
 RETURN sent_;
END $$;
REVOKE ALL ON FUNCTION public.hg_send_host_invites() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hg_send_host_invites() TO service_role;

-- Edits to installed functions: each named fragment must appear exactly as
-- often as it did when it was read, and everything around it is kept.
DO $migration$
DECLARE r record; body text;
BEGIN
 FOR r IN SELECT * FROM (VALUES
  ('public.fn_hg_enforce_rsvp_membership_state()', 1, $x$    RAISE EXCEPTION 'RSVP_MEMBERSHIP_INVALID' USING ERRCODE = '42501';
  END IF;
$x$,
   $x$    RAISE EXCEPTION 'RSVP_MEMBERSHIP_INVALID' USING ERRCODE = '42501';
  END IF;
  -- A request still waiting for a host on either side of a block goes no further.
  IF v_membership_status = 'pending' AND (TG_OP = 'INSERT' OR NEW.response IS DISTINCT FROM OLD.response)
     AND public.fn_players_are_blocked(v_owner_id, NEW.user_id) THEN
    RAISE EXCEPTION 'GROUP_NOT_FOUND';
  END IF;
$x$),
  ('public.fn_list_user_public_home_groups(uuid,integer)', 2, $x$       AND COALESCE(g.is_active, true) = true$x$,
   $x$       AND public.hg_listed(g.is_active, g.is_private, g.inactivity_hidden_sent_at)$x$),
  ('public.get_daily_tournaments_unified(date,text,text,boolean,integer,integer)', 1, $x$grp.last_activity_at > NOW() - (p_inactivity_days || ' days')::interval$x$,
   $x$public.hg_listed(grp.is_active, grp.is_private, grp.inactivity_hidden_sent_at)$x$),
  ('public.get_friends_home_activity(uuid,integer)', 1, $x$      AND NOT g.is_private  --$x$,
   $x$      AND public.hg_listed(g.is_active, g.is_private, g.inactivity_hidden_sent_at)  --$x$),
  ('public.get_home_game_tournaments_for_date(date,text,integer)', 1, $x$      AND (
            g.last_activity_at          >= NOW() - (p_inactivity_days || ' days')::interval
         OR g.created_at                >= NOW() - (p_inactivity_days || ' days')::interval
         OR (g.visibility_override_until IS NOT NULL AND g.visibility_override_until > NOW())
      )$x$,
   $x$      AND public.hg_listed(g.is_active, g.is_private, g.inactivity_hidden_sent_at)$x$),
  ('public.get_home_group_public_detail(text,uuid,integer)', 1, $x$          WHEN g.visibility_override_until IS NOT NULL
               AND g.visibility_override_until > NOW() THEN true
          WHEN g.last_activity_at IS NULL THEN false
          WHEN g.last_activity_at < NOW() - (p_inactivity_days || ' days')::interval THEN false
          ELSE true$x$,
   $x$          WHEN v_is_member THEN true
          ELSE public.hg_listed(g.is_active, g.is_private, g.inactivity_hidden_sent_at)$x$),
  ('public.get_home_group_public_detail(text,uuid,integer)', 1, $x$          WHEN g.visibility_override_until IS NOT NULL
               AND g.visibility_override_until > NOW() THEN 'public'
          WHEN g.last_activity_at IS NULL THEN 'no_activity'
          WHEN g.last_activity_at < NOW() - (p_inactivity_days || ' days')::interval THEN 'stale'
$x$,
   $x$          WHEN NOT v_is_member AND g.inactivity_hidden_sent_at IS NOT NULL THEN 'stale'
$x$),
  ('public.get_home_group_visibility_status(uuid,integer)', 1, $x$    v_visible            boolean;
$x$,
   $x$    v_visible            boolean;
    v_hidden             timestamptz;
    v_warned             timestamptz;
$x$),
  ('public.get_home_group_visibility_status(uuid,integer)', 1, $x$g.created_at, g.visibility_override_until
$x$,
   $x$g.created_at, g.visibility_override_until,
           g.inactivity_hidden_sent_at, g.inactivity_warning_sent_at
$x$),
  ('public.get_home_group_visibility_status(uuid,integer)', 1, $x$v_created_at, v_override_until
$x$,
   $x$v_created_at, v_override_until, v_hidden, v_warned
$x$),
  ('public.get_home_group_visibility_status(uuid,integer)', 1, $x$    ELSIF v_override_active THEN
        v_visible := true;  v_reason := NULL; v_days_left := NULL;
    ELSIF v_last_activity IS NULL
          AND v_created_at < NOW() - (p_inactivity_days || ' days')::interval THEN
        v_visible := false; v_reason := 'no_activity'; v_days_left := 0;
    ELSIF v_last_activity IS NOT NULL AND v_days_stale > p_inactivity_days THEN
        v_visible := false; v_reason := 'stale'; v_days_left := 0;
    ELSE
        v_visible := true;  v_reason := NULL;
        IF v_last_activity IS NOT NULL THEN
            v_days_left := p_inactivity_days - v_days_stale;
        ELSE
            v_days_left := p_inactivity_days
                           - (EXTRACT(EPOCH FROM (NOW() - v_created_at))::int / 86400);
        END IF;
        IF v_days_left < 0 THEN v_days_left := 0; END IF;
    END IF;$x$,
   $x$    ELSIF NOT public.hg_listed(v_is_active, v_is_private, v_hidden) THEN
        v_visible := false; v_reason := 'stale'; v_days_left := 0;
    ELSE
        -- Days are counted only once the host was asked; nothing hides before that.
        v_visible := true;  v_reason := NULL;
        IF v_warned IS NOT NULL AND NOT v_override_active THEN
            v_days_left := greatest(0, 14 - EXTRACT(EPOCH FROM (NOW() - v_warned))::int / 86400);
        END IF;
    END IF;$x$),
  ('public.get_home_groups_facets()', 6, $x$last_activity_at > NOW() - INTERVAL '45 days'$x$,
   $x$public.hg_listed(is_active, is_private, inactivity_hidden_sent_at)$x$),
  ('public.get_host_dashboard(uuid,uuid,integer)', 1, $x$                       WHEN v_is_override THEN true
                       WHEN v_group.last_activity_at IS NULL THEN false
                       WHEN v_group.last_activity_at < NOW() - (p_inactivity_days || ' days')::interval THEN false
                       ELSE true$x$,
   $x$                       ELSE public.hg_listed(v_group.is_active, v_group.is_private, v_group.inactivity_hidden_sent_at)$x$),
  ('public.get_host_dashboard(uuid,uuid,integer)', 1, $x$                       WHEN v_is_override THEN 'override_active'
                       WHEN v_group.last_activity_at IS NULL THEN 'no_activity'
                       WHEN v_group.last_activity_at < NOW() - (p_inactivity_days || ' days')::interval THEN 'stale'
$x$,
   $x$                       WHEN v_group.inactivity_hidden_sent_at IS NOT NULL THEN 'stale'
                       WHEN v_is_override THEN 'override_active'
$x$),
  ('public.get_poker_near_me_unified(numeric,numeric,numeric,boolean,boolean,text,integer,integer)', 1, $x$grp.last_activity_at > NOW() - (p_inactivity_days || ' days')::interval$x$,
   $x$public.hg_listed(grp.is_active, grp.is_private, grp.inactivity_hidden_sent_at)$x$),
  ('public.get_recommended_home_groups(uuid,integer)', 1, $x$g.last_activity_at > NOW() - INTERVAL '45 days'$x$,
   $x$public.hg_listed(g.is_active, g.is_private, g.inactivity_hidden_sent_at)$x$),
  ('public.get_trending_home_groups(integer,numeric,numeric,integer)', 1, $x$     WHERE (v_point IS NULL OR p_radius_miles$x$,
   $x$     WHERE EXISTS (SELECT 1 FROM commander_home_groups h WHERE h.id = mv.group_id AND public.hg_listed(h.is_active, h.is_private, h.inactivity_hidden_sent_at))
       AND (v_point IS NULL OR p_radius_miles$x$),
  ('public.hg_board(uuid)', 1, $x$    'response', (SELECT response FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.user_id=viewer),
$x$,
   $x$    'response', (SELECT response FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.user_id=viewer),
    'here', (SELECT checked_in_at FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.user_id=viewer),
$x$),
  ('public.hg_lineup_action(uuid,text,jsonb)', 1, $x$     IF s.is_guest OR s.user_id IS NULL THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
     old_guc$x$,
   $x$     IF s.is_guest OR s.user_id IS NULL THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
     IF NOT host AND s.arrival_at IS NULL AND smarter_private.hg_arrival_window(p_game)<>'open' THEN RAISE EXCEPTION 'ARRIVAL_NOT_OPEN'; END IF;
     old_guc$x$),
  ('public.hg_listing(uuid,jsonb)', 1, $x$ fresh:=coalesce(greatest(g.created_at,g.last_activity_at)>=now()-interval '45 days'
         OR g.visibility_override_until>now(),false);$x$,
   $x$ fresh:=g.inactivity_hidden_sent_at IS NULL;$x$),
  ('public.hg_my_nights(boolean)', 1, $x$     e.scheduled_date>=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago'))::date)
$x$,
   $x$     (e.scheduled_date>=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago'))::date
       OR (e.scheduled_date>=current_date-2 AND smarter_private.hg_game_starts(e.id)>now()-interval '6 hours')))
$x$),
  ('public.hg_night_directory(uuid[])', 1, $x$g.is_active AND NOT g.is_private
 AND (greatest(g.last_activity_at,g.created_at)>=now()-interval '45 days' OR g.visibility_override_until>now())$x$,
   $x$public.hg_listed(g.is_active, g.is_private, g.inactivity_hidden_sent_at)$x$),
  ('public.hg_plan_ops()', 1, $x$WHERE is_active AND greatest(created_at,last_activity_at)<now()-interval '45 days'$x$,
   $x$WHERE is_active AND inactivity_hidden_sent_at IS NOT NULL$x$),
  ('public.hg_set_group_active(uuid,boolean)', 1, $x$         updated_at = now()
   WHERE id = p_group;$x$,
   $x$         inactivity_warning_sent_at = CASE WHEN p_active THEN NULL ELSE inactivity_warning_sent_at END,
         inactivity_hidden_sent_at = CASE WHEN p_active THEN NULL ELSE inactivity_hidden_sent_at END,
         updated_at = now()
   WHERE id = p_group;$x$),
  ('public.revive_home_group(uuid,uuid)', 1, $x$SET last_activity_at = NOW(), updated_at = NOW()
$x$,
   $x$SET last_activity_at = NOW(), updated_at = NOW(),
           inactivity_warning_sent_at = NULL, inactivity_hidden_sent_at = NULL
$x$),
  ('public.rpc_hg_list_public_tournaments(uuid)', 1, $x$(is_private IS FALSE OR owner_id=auth.uid()$x$,
   $x$(public.hg_listed(is_active, is_private, inactivity_hidden_sent_at) OR owner_id=auth.uid()$x$),
  ('public.search_home_groups(text,text,text,text,text,double precision,double precision,numeric,boolean,uuid,integer,integer)', 1, $x$           AND (
               (g.visibility_override_until IS NOT NULL AND g.visibility_override_until > NOW())
            OR (g.last_activity_at IS NOT NULL
                AND g.last_activity_at >= NOW() - (p_inactivity_days || ' days')::interval)
           )$x$,
   $x$           AND public.hg_listed(g.is_active, g.is_private, g.inactivity_hidden_sent_at)$x$),
  ('public.search_home_groups_v2(text,text,text,text,text,text[],numeric,numeric,integer,boolean,uuid,integer,integer)', 1, $x$ SET search_path TO 'public'
$x$,
   $x$ SET search_path TO 'public', 'extensions'
$x$),
  ('public.search_home_groups_v2(text,text,text,text,text,text[],numeric,numeric,integer,boolean,uuid,integer,integer)', 1, $x$g.last_activity_at > NOW() - (p_inactivity_days || ' days')::interval$x$,
   $x$public.hg_listed(g.is_active, g.is_private, g.inactivity_hidden_sent_at)$x$),
  ('public.search_poker_unified(text,text,text,boolean,boolean,integer,integer)', 1, $x$grp.last_activity_at > NOW() - (p_inactivity_days || ' days')::interval$x$,
   $x$public.hg_listed(grp.is_active, grp.is_private, grp.inactivity_hidden_sent_at)$x$),
  ('public.search_unified_entities(text,text,text,text,integer)', 1, $x$           AND g.is_private = false
$x$,
   $x$           AND public.hg_listed(g.is_active, g.is_private, g.inactivity_hidden_sent_at)
$x$)
 ) AS v(fn, times, was, becomes) LOOP
  body := pg_get_functiondef(r.fn::regprocedure);
  IF (length(body) - length(replace(body, r.was, ''))) / length(r.was) <> r.times THEN
   RAISE EXCEPTION 'HOME_GAMES_PREIMAGE_CHANGED: %', r.fn USING ERRCODE='55000'; END IF;
  EXECUTE replace(body, r.was, r.becomes);
 END LOOP;
END $migration$;

UPDATE public.commander_home_groups SET inactivity_warning_sent_at = NULL, inactivity_hidden_sent_at = NULL
 WHERE inactivity_warning_sent_at IS NOT NULL OR inactivity_hidden_sent_at IS NOT NULL;

DO $check$
BEGIN
 IF md5(pg_get_functiondef('public.fn_hg_enforce_rsvp_membership_state()'::regprocedure)) IS DISTINCT FROM 'fc17f79870a7519929ac31c41d52c46b' THEN
  RAISE EXCEPTION 'Post-image differs for fn_hg_enforce_rsvp_membership_state'; END IF;
 IF md5(pg_get_functiondef('public.fn_home_game_recap_prompt()'::regprocedure)) IS DISTINCT FROM '3ab442cab893b6c0897dfa8a17bcf704' THEN
  RAISE EXCEPTION 'Post-image differs for fn_home_game_recap_prompt'; END IF;
 IF md5(pg_get_functiondef('public.fn_home_group_stale_sweep(integer,integer)'::regprocedure)) IS DISTINCT FROM '3d83edfaeac770690479cc97cecb6953' THEN
  RAISE EXCEPTION 'Post-image differs for fn_home_group_stale_sweep'; END IF;
 IF md5(pg_get_functiondef('public.fn_list_user_public_home_groups(uuid,integer)'::regprocedure)) IS DISTINCT FROM 'dc81cdfe394af062bf66c3d5ba6d89f6' THEN
  RAISE EXCEPTION 'Post-image differs for fn_list_user_public_home_groups'; END IF;
 IF md5(pg_get_functiondef('public.get_daily_tournaments_unified(date,text,text,boolean,integer,integer)'::regprocedure)) IS DISTINCT FROM '0cb81b298237210fc77aa778d7021d10' THEN
  RAISE EXCEPTION 'Post-image differs for get_daily_tournaments_unified'; END IF;
 IF md5(pg_get_functiondef('public.get_friends_home_activity(uuid,integer)'::regprocedure)) IS DISTINCT FROM 'e4023073f24de9ca676bf5418fdd471a' THEN
  RAISE EXCEPTION 'Post-image differs for get_friends_home_activity'; END IF;
 IF md5(pg_get_functiondef('public.get_home_game_tournaments_for_date(date,text,integer)'::regprocedure)) IS DISTINCT FROM 'd8e44844a9742ae5f7bbdcd0a9ff02a3' THEN
  RAISE EXCEPTION 'Post-image differs for get_home_game_tournaments_for_date'; END IF;
 IF md5(pg_get_functiondef('public.get_home_group_public_detail(text,uuid,integer)'::regprocedure)) IS DISTINCT FROM 'c1591f95c712346815d412e594b35edf' THEN
  RAISE EXCEPTION 'Post-image differs for get_home_group_public_detail'; END IF;
 IF md5(pg_get_functiondef('public.get_home_group_visibility_status(uuid,integer)'::regprocedure)) IS DISTINCT FROM '8fcbed5f91fecc0f04012fb6b72c9559' THEN
  RAISE EXCEPTION 'Post-image differs for get_home_group_visibility_status'; END IF;
 IF md5(pg_get_functiondef('public.get_home_groups_facets()'::regprocedure)) IS DISTINCT FROM 'f1f30150e9119581ac6015746cd8ebb1' THEN
  RAISE EXCEPTION 'Post-image differs for get_home_groups_facets'; END IF;
 IF md5(pg_get_functiondef('public.get_host_dashboard(uuid,uuid,integer)'::regprocedure)) IS DISTINCT FROM '7e923ff9f06c91c6b2f14f95820f8930' THEN
  RAISE EXCEPTION 'Post-image differs for get_host_dashboard'; END IF;
 IF md5(pg_get_functiondef('public.get_poker_near_me_unified(numeric,numeric,numeric,boolean,boolean,text,integer,integer)'::regprocedure)) IS DISTINCT FROM '357ee9f77e5596a34252f16bd323da60' THEN
  RAISE EXCEPTION 'Post-image differs for get_poker_near_me_unified'; END IF;
 IF md5(pg_get_functiondef('public.get_recommended_home_groups(uuid,integer)'::regprocedure)) IS DISTINCT FROM '1bc271d4e048a0a911c631f28589d1d9' THEN
  RAISE EXCEPTION 'Post-image differs for get_recommended_home_groups'; END IF;
 IF md5(pg_get_functiondef('public.get_trending_home_groups(integer,numeric,numeric,integer)'::regprocedure)) IS DISTINCT FROM '2c181cb8284a644842eb6d5ac117b215' THEN
  RAISE EXCEPTION 'Post-image differs for get_trending_home_groups'; END IF;
 IF md5(pg_get_functiondef('public.hg_board(uuid)'::regprocedure)) IS DISTINCT FROM '967d31b32366e9327821a65c4728b495' THEN
  RAISE EXCEPTION 'Post-image differs for hg_board'; END IF;
 IF md5(pg_get_functiondef('public.hg_lineup_action(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '81c91adef3561ecb3d88b4d0032cd686' THEN
  RAISE EXCEPTION 'Post-image differs for hg_lineup_action'; END IF;
 IF md5(pg_get_functiondef('public.hg_listing(uuid,jsonb)'::regprocedure)) IS DISTINCT FROM '60c2b195aef71f31a97eef61a5edd763' THEN
  RAISE EXCEPTION 'Post-image differs for hg_listing'; END IF;
 IF md5(pg_get_functiondef('public.hg_my_nights(boolean)'::regprocedure)) IS DISTINCT FROM 'ccabfa81279a5b2f58d3437c36204016' THEN
  RAISE EXCEPTION 'Post-image differs for hg_my_nights'; END IF;
 IF md5(pg_get_functiondef('public.hg_night_directory(uuid[])'::regprocedure)) IS DISTINCT FROM '9622e04d524336eb5a16bc4e017b923b' THEN
  RAISE EXCEPTION 'Post-image differs for hg_night_directory'; END IF;
 IF md5(pg_get_functiondef('public.hg_plan_ops()'::regprocedure)) IS DISTINCT FROM 'e8ca518d1a0f56979a9e5a961770fdc0' THEN
  RAISE EXCEPTION 'Post-image differs for hg_plan_ops'; END IF;
 IF md5(pg_get_functiondef('public.hg_set_group_active(uuid,boolean)'::regprocedure)) IS DISTINCT FROM 'be52460fb4cc41c355ac21fe962f8fe4' THEN
  RAISE EXCEPTION 'Post-image differs for hg_set_group_active'; END IF;
 IF md5(pg_get_functiondef('public.revive_home_group(uuid,uuid)'::regprocedure)) IS DISTINCT FROM 'febb7c23eaf6010d81401e3fa6339537' THEN
  RAISE EXCEPTION 'Post-image differs for revive_home_group'; END IF;
 IF md5(pg_get_functiondef('public.rpc_hg_list_public_tournaments(uuid)'::regprocedure)) IS DISTINCT FROM '95fee7ecbbbfbc7184bd8a58b4c49c1e' THEN
  RAISE EXCEPTION 'Post-image differs for rpc_hg_list_public_tournaments'; END IF;
 IF md5(pg_get_functiondef('public.search_home_groups(text,text,text,text,text,double precision,double precision,numeric,boolean,uuid,integer,integer)'::regprocedure)) IS DISTINCT FROM 'f69d4445bfd06ae3a0bf7e9f18fd472f' THEN
  RAISE EXCEPTION 'Post-image differs for search_home_groups'; END IF;
 IF md5(pg_get_functiondef('public.search_home_groups_v2(text,text,text,text,text,text[],numeric,numeric,integer,boolean,uuid,integer,integer)'::regprocedure)) IS DISTINCT FROM 'f375f26f3137e7d9cdbd206fb92c787d' THEN
  RAISE EXCEPTION 'Post-image differs for search_home_groups_v2'; END IF;
 IF md5(pg_get_functiondef('public.search_poker_unified(text,text,text,boolean,boolean,integer,integer)'::regprocedure)) IS DISTINCT FROM 'd8226c1970dd0a38e910311cd1622f07' THEN
  RAISE EXCEPTION 'Post-image differs for search_poker_unified'; END IF;
 IF md5(pg_get_functiondef('public.search_unified_entities(text,text,text,text,integer)'::regprocedure)) IS DISTINCT FROM '3c7a1b92063a15f59d483d695f277bcf' THEN
  RAISE EXCEPTION 'Post-image differs for search_unified_entities'; END IF;
 IF has_function_privilege('anon','public.hg_player_here(uuid)','EXECUTE')
  OR has_function_privilege('anon','public.hg_undo_arrival(uuid,uuid,uuid)','EXECUTE')
  OR has_function_privilege('anon','public.hg_keep_listing(uuid,boolean)','EXECUTE')
  OR has_function_privilege('anon','public.hg_host_invite(boolean)','EXECUTE')
  OR has_function_privilege('authenticated','public.hg_send_demand_alerts(jsonb)','EXECUTE')
  OR has_function_privilege('authenticated','public.hg_send_host_invites()','EXECUTE')
  OR has_function_privilege('authenticated','public.fn_home_game_recap_prompt()','EXECUTE')
  OR has_function_privilege('authenticated','public.fn_home_group_stale_sweep(integer,integer)','EXECUTE')
  OR has_table_privilege('authenticated','public.hg_host_notices','SELECT')
  OR has_table_privilege('service_role','public.hg_host_notices','INSERT') THEN
  RAISE EXCEPTION 'post-apply assertion failed: grants'; END IF;
 IF EXISTS (SELECT 1 FROM public.commander_home_groups WHERE inactivity_hidden_sent_at IS NOT NULL) THEN
  RAISE EXCEPTION 'post-apply assertion failed: a group is hidden by the install'; END IF;
END $check$;

-- @probe-for: public.fn_home_game_recap_prompt
-- @probe-for: public.fn_home_group_stale_sweep
-- @probe-for: public.fn_list_user_public_home_groups
-- @probe-for: public.get_daily_tournaments_unified
-- @probe-for: public.get_friends_home_activity
-- @probe-for: public.get_home_game_tournaments_for_date
-- @probe-for: public.get_home_group_public_detail
-- @probe-for: public.get_home_group_visibility_status
-- @probe-for: public.get_home_groups_facets
-- @probe-for: public.get_host_dashboard
-- @probe-for: public.get_poker_near_me_unified
-- @probe-for: public.get_recommended_home_groups
-- @probe-for: public.get_trending_home_groups
-- @probe-for: public.hg_board
-- @probe-for: public.hg_lineup_action
-- @probe-for: public.hg_listing
-- @probe-for: public.hg_my_nights
-- @probe-for: public.hg_night_directory
-- @probe-for: public.hg_plan_ops
-- @probe-for: public.hg_set_group_active
-- @probe-for: public.revive_home_group
-- @probe-for: public.rpc_hg_list_public_tournaments
-- @probe-for: public.search_home_groups
-- @probe-for: public.search_home_groups_v2
-- @probe-for: public.search_poker_unified
-- @probe-for: public.search_unified_entities
-- @probe-for: public.hg_player_here
-- @probe-for: public.hg_undo_arrival
-- @probe-for: public.hg_keep_listing
-- @probe-for: public.hg_send_demand_alerts
-- @probe-for: public.hg_host_invite
-- @probe-for: public.hg_send_host_invites
-- @probe-for: smarter_private.hg_notice
DO $probe$
DECLARE who uuid := gen_random_uuid(); x uuid := gen_random_uuid();
BEGIN
 PERFORM set_config('request.jwt.claim.sub', who::text, true);
 PERFORM set_config('request.jwt.claim.role', 'authenticated', true);
 PERFORM set_config('request.jwt.claims', jsonb_build_object('sub', who, 'role', 'authenticated')::text, true);
 BEGIN PERFORM public.hg_player_here(x); EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN PERFORM public.hg_undo_arrival(x, x); EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN PERFORM public.hg_keep_listing(x, true); EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN PERFORM public.hg_lineup_action(x, 'checkin', '{}'); EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN PERFORM public.hg_set_group_active(x, true); EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN PERFORM public.hg_listing(x, NULL); EXCEPTION WHEN raise_exception THEN NULL; END;
 BEGIN PERFORM public.revive_home_group(x, who); EXCEPTION WHEN no_data_found THEN NULL; END;
 BEGIN PERFORM public.get_host_dashboard(x, who); EXCEPTION WHEN raise_exception OR insufficient_privilege THEN NULL; END;
 PERFORM public.hg_host_invite(false);
 PERFORM public.hg_board(x);
 PERFORM public.hg_my_nights(false);
 PERFORM public.hg_night_directory(ARRAY[x]);
 PERFORM public.rpc_hg_list_public_tournaments(x);
 PERFORM smarter_private.hg_notice(NULL, 'home_host_invite', 'home_host_tips', 'Probe', NULL, NULL, NULL);
 PERFORM public.get_home_groups_facets();
 PERFORM public.hg_plan_ops();
 PERFORM count(*) FROM public.get_home_group_visibility_status(x);
 PERFORM count(*) FROM public.get_home_group_public_detail(x::text);
 PERFORM count(*) FROM public.get_home_game_tournaments_for_date(current_date);
 PERFORM count(*) FROM public.get_daily_tournaments_unified(current_date);
 PERFORM count(*) FROM public.get_poker_near_me_unified(41.7, -87.7);
 PERFORM count(*) FROM public.get_trending_home_groups();
 PERFORM count(*) FROM public.fn_list_user_public_home_groups(who);
 PERFORM count(*) FROM public.search_home_groups();
 PERFORM count(*) FROM public.search_home_groups_v2();
 PERFORM count(*) FROM public.search_poker_unified('poker');
 PERFORM count(*) FROM public.search_unified_entities('poker');
 BEGIN PERFORM count(*) FROM public.get_recommended_home_groups(who); EXCEPTION WHEN raise_exception OR insufficient_privilege THEN NULL; END;
 BEGIN PERFORM count(*) FROM public.get_friends_home_activity(who); EXCEPTION WHEN raise_exception OR insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claim.sub', '', true);
 PERFORM set_config('request.jwt.claims', '', true);
 PERFORM public.fn_home_game_recap_prompt();
 PERFORM public.fn_home_group_stale_sweep(35, 45);
 PERFORM public.hg_send_demand_alerts('[]');
 PERFORM public.hg_send_host_invites();
 RAISE EXCEPTION 'probe-unwind';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'probe-unwind' THEN RAISE; END IF;
END $probe$;
COMMIT;
