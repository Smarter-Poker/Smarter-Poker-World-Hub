-- 20270101044500_a_host_reward_run_stops_on_a_lock.sql
-- TIER: 3 (Diamonds). AUTHOR: Poker Near Me (claude).
-- AFFECTS: the body of public.hg_pay_first_game_rewards() only. No table, row or
-- grant changes, and nothing is paid while this is installed.
-- IRREVERSIBLE: no. Roll back by installing the body of 20270101042000 again.
-- periodic-work: none added. The hourly step of the push dispatcher calls it.
--
-- WHY: the first body treated a deadlock, a lock wait or a time limit as one
-- host's failure and carried on. Those belong to the whole run: it now stops,
-- pays nothing it has not finished, and the next hourly run tries again.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.hg_pay_first_game_rewards()'::regprocedure)) <> 'c5526b19320a5c24198f7f234277cbbc' THEN RAISE EXCEPTION 'pre-flight failed: hg_pay_first_game_rewards is not the body this replaces'; END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.hg_pay_first_game_rewards() RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d record; minted jsonb; paid_ int := 0;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('public.hg_pay_first_game_rewards',0));
 FOR d IN
  SELECT DISTINCT ON (e.host_id) e.host_id AS host, e.id AS game, e.group_id AS room
   FROM public.commander_home_games e
   JOIN public.commander_home_groups h ON h.id=e.group_id
   JOIN public.profiles p ON p.id=e.host_id AND p.phone_verified IS TRUE
   JOIN auth.users u ON u.id=e.host_id AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now())
  WHERE e.status='completed' AND e.scheduled_date>=DATE '2026-12-31'
    AND (e.scheduled_date+coalesce(e.start_time,TIME '00:00')) AT TIME ZONE coalesce(e.timezone,h.timezone,'America/Chicago')<=now()
    AND NOT smarter_private.hg_is_fixture_group(e.group_id) AND NOT public.fn_ca_is_fixture_account(e.host_id)
    AND NOT EXISTS(SELECT 1 FROM public.diamond_transactions t WHERE t.user_id=e.host_id AND t.reference_id='host-first-game:'||e.host_id)
    AND 4<=(SELECT count(DISTINCT r.user_id) FROM public.commander_home_rsvps r JOIN public.profiles q ON q.id=r.user_id AND q.phone_verified IS TRUE
      WHERE r.game_id=e.id AND r.user_id<>e.host_id AND r.response='yes' AND r.checked_in_at IS NOT NULL AND r.flaked IS NOT TRUE AND NOT public.fn_ca_is_fixture_account(r.user_id))
  ORDER BY e.host_id,e.scheduled_date,e.id LIMIT 25
 LOOP
  BEGIN
   minted:=public.fn_ca_mint('diamonds','player',d.host,500,'First Home Game Hosted: 500 Diamonds','host-first-game:'||d.host,'promotional');
   IF minted->>'ok' IS DISTINCT FROM 'true' THEN RAISE WARNING 'first game reward for % refused: %',d.host,minted->>'reason'; CONTINUE; END IF;
   CONTINUE WHEN minted->>'replayed'='true';
   INSERT INTO public.notifications(user_id,type,title,message,link,action_url,data,metadata)
   VALUES(d.host,'diamond_received','You Earned 500 Diamonds','Your First Home Game Is In The Books. Thank You For Hosting.','/hub/commander/home-games/'||d.room||'/manage','/hub/commander/home-games/'||d.room||'/manage',
    jsonb_build_object('game_id',d.game,'amount',500),jsonb_build_object('source','host_first_game','game_id',d.game));
   paid_:=paid_+1;
  EXCEPTION WHEN OTHERS THEN
   IF SQLSTATE IN ('40P01','40001','55P03','57014') THEN RAISE; END IF;
   RAISE WARNING 'first game reward for % failed: %',d.host,SQLERRM;
  END;
 END LOOP;
 RETURN paid_;
END $$;
REVOKE ALL ON FUNCTION public.hg_pay_first_game_rewards() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_pay_first_game_rewards() TO service_role;


DO $post$ BEGIN
 IF has_function_privilege('anon','public.hg_pay_first_game_rewards()','EXECUTE') OR has_function_privilege('authenticated','public.hg_pay_first_game_rewards()','EXECUTE')
  OR NOT has_function_privilege('service_role','public.hg_pay_first_game_rewards()','EXECUTE') THEN RAISE EXCEPTION 'first game reward access is wrong'; END IF;
END $post$;
COMMIT;
