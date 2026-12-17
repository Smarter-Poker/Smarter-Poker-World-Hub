-- Tier 3. Additive private home game settings; no effect on seat eligibility.
-- Roll back by restoring the pinned routines. Leave settings intact.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_lineup_action(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM 'adf05852801736a5587e5bc187fc0745' THEN RAISE EXCEPTION 'hg_lineup_action preimage drift'; END IF;
 IF md5(pg_get_functiondef('public.hg_refresh_offers(uuid)'::regprocedure)) IS DISTINCT FROM '38ca5c0b5ed07b70a8c8648e7e56bf56' THEN RAISE EXCEPTION 'hg_refresh_offers preimage drift'; END IF;
END $pre$;
ALTER TABLE public.hg_game_seat_rules ADD COLUMN layouts jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.hg_seat_preferences ADD COLUMN near_friends boolean NOT NULL DEFAULT false,
 ADD COLUMN accessible boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.hg_lineup_action(p_game uuid, p_action text, p_input jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
 uid uuid:=auth.uid(); g record; host boolean; s record; q record; seat_no int;
 reply text; source uuid; dest uuid; deadline timestamptz; old_guc text; selected uuid;
BEGIN
 IF uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 SELECT e.*,h.owner_id,coalesce(r.offer_minutes,10) mins,r.arrival_minutes
 INTO g FROM public.commander_home_games e JOIN public.commander_home_groups h ON e.group_id=h.id
 LEFT JOIN public.hg_game_seat_rules r ON r.game_id=e.id
 WHERE e.id=p_game AND h.is_active AND e.status IN ('scheduled','confirmed','in_progress')
 AND (h.owner_id=uid OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=e.group_id
   AND m.user_id=uid AND m.status='approved'))
 AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=e.group_id
   AND m.user_id=uid AND m.status IN ('banned','declined'))
 FOR UPDATE OF e;
 IF NOT FOUND THEN RAISE EXCEPTION 'GAME_UNAVAILABLE'; END IF;
 host:=coalesce(uid=g.owner_id OR uid=g.host_id,false);
 IF left(p_action,4)='cmd_' THEN RETURN smarter_private.hg_command(p_game,substr(p_action,5),p_input); END IF;
 IF p_action IN ('rules','move','release','remove','open','promote') AND NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
 IF p_action IN ('yes','maybe','no','wait','accept','decline') AND
    (g.rsvps_closed IS TRUE OR g.rsvp_closes_at<=clock_timestamp()) THEN RAISE EXCEPTION 'RSVPS_CLOSED'; END IF;

 IF p_action IN ('yes','maybe','no','wait') THEN
   IF p_action='wait' AND EXISTS(SELECT 1 FROM public.commander_home_seat_reservations
      WHERE seat_event_id=p_game AND user_id=uid AND NOT is_guest AND status IN ('reserved','seated'))
   THEN RAISE EXCEPTION 'ALREADY_SEATED'; END IF;
   IF p_action='wait' AND NOT EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE game_id=p_game AND status IN ('open_for_rsvp','running'))
   THEN RAISE EXCEPTION 'TABLE_NOT_OPEN'; END IF;
   SELECT response INTO reply FROM public.commander_home_rsvps WHERE game_id=p_game AND user_id=uid;
   IF p_action='wait' AND reply='yes' THEN
     INSERT INTO public.hg_seat_queue(game_id,user_id) VALUES(p_game,uid)
     ON CONFLICT(game_id,user_id) DO UPDATE SET state='waiting',joined_at=clock_timestamp(),offer_id=NULL,
        offered_until=NULL,table_id=NULL,seat_number=NULL WHERE hg_seat_queue.state NOT IN ('waiting','offered');
   ELSE
     reply:=CASE WHEN p_action='wait' THEN 'waitlist' ELSE p_action END;
     INSERT INTO public.commander_home_rsvps(game_id,user_id,response) VALUES(p_game,uid,reply)
       ON CONFLICT(game_id,user_id) DO UPDATE SET response=reply
       RETURNING response INTO reply;
   END IF;
   PERFORM public.hg_refresh_offers(p_game);
   RETURN jsonb_build_object('response',reply);
 ELSIF p_action IN ('accept','decline','leave','remove') THEN
   SELECT * INTO q FROM public.hg_seat_queue WHERE game_id=p_game AND state IN ('waiting','offered')
      AND CASE WHEN p_action='remove' THEN id=(p_input->>'queue')::uuid ELSE user_id=uid END FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
   IF p_action IN ('accept','decline') AND (q.state<>'offered' OR q.offer_id IS DISTINCT FROM (p_input->>'offer')::uuid)
   THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
   IF p_action='accept' THEN
     IF q.offered_until<=clock_timestamp() THEN
       PERFORM public.hg_refresh_offers(p_game);
       RETURN jsonb_build_object('expired',true);
     END IF;
     IF EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE id=q.table_id AND game_id=p_game AND status='running') THEN
       UPDATE public.hg_seat_queue SET ready_at=coalesce(ready_at,clock_timestamp()) WHERE id=q.id;
       RETURN jsonb_build_object('ok',true,'ready',true);
     END IF;
     UPDATE public.hg_seat_queue SET state='claiming' WHERE id=q.id;
     UPDATE public.commander_home_rsvps SET response='yes' WHERE game_id=p_game AND user_id=uid RETURNING response INTO reply;
     IF reply IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
     PERFORM public.rpc_hg_claim_seat(q.table_id,q.seat_number,false);
     UPDATE public.hg_seat_queue SET state='claimed' WHERE id=q.id;
   ELSE
     UPDATE public.hg_seat_queue SET state='declined' WHERE id=q.id;
     UPDATE public.commander_home_rsvps SET response='no' WHERE game_id=p_game AND user_id=q.user_id AND response='waitlist';
   END IF;
 ELSIF p_action='layout' THEN
   IF NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
   SELECT t.id,t.max_seats INTO s FROM public.commander_home_game_tables t WHERE t.id=(p_input->>'table')::uuid
      AND t.game_id=p_game AND t.status IN ('running','open_for_rsvp') FOR UPDATE;
   IF NOT FOUND OR coalesce(p_input->>'shape','') NOT IN ('oval','round','rectangle')
     OR coalesce((p_input->>'dealer')::int,0) NOT BETWEEN 0 AND s.max_seats
     OR jsonb_typeof(p_input->'accessible') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_input->'accessible')>s.max_seats
     OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_input->'accessible') v
          WHERE jsonb_typeof(v)<>'number' OR (v::text)::int NOT BETWEEN 1 AND s.max_seats)
   THEN RAISE EXCEPTION 'INVALID_LAYOUT'; END IF;
   INSERT INTO public.hg_game_seat_rules(game_id,layouts)
     VALUES(p_game,jsonb_build_object(s.id::text,jsonb_build_object('shape',p_input->>'shape',
        'dealer',nullif((p_input->>'dealer')::int,0),'accessible',p_input->'accessible')))
     ON CONFLICT(game_id) DO UPDATE SET layouts=hg_game_seat_rules.layouts||excluded.layouts;
 ELSIF p_action='placement' THEN
   INSERT INTO public.hg_seat_preferences(group_id,user_id,near_friends,accessible)
     VALUES(g.group_id,uid,coalesce((p_input->>'friends')::boolean,false),coalesce((p_input->>'accessible')::boolean,false))
     ON CONFLICT(group_id,user_id) DO UPDATE SET near_friends=excluded.near_friends,accessible=excluded.accessible;
 ELSIF p_action='preferred' THEN
   INSERT INTO public.hg_seat_preferences(group_id,user_id,preferred)
     VALUES(g.group_id,uid,(p_input->>'seat')::integer)
     ON CONFLICT(group_id,user_id) DO UPDATE SET preferred=excluded.preferred;
 ELSIF p_action='interest' THEN
   IF p_input->>'enabled'='true' THEN
     INSERT INTO public.hg_second_table(game_id,user_id) VALUES(p_game,uid) ON CONFLICT DO NOTHING;
   ELSE DELETE FROM public.hg_second_table WHERE game_id=p_game AND user_id=uid; END IF;
 ELSIF p_action IN ('checkin','late','move','release') THEN
   source:=(p_input->>'reservation')::uuid;
   SELECT * INTO s FROM public.commander_home_seat_reservations WHERE id=source AND seat_event_id=p_game
     AND status IN ('reserved','seated') AND (user_id=uid OR host) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
   IF p_action='move' THEN
     seat_no:=(p_input->>'seat')::integer;
     dest:=(p_input->>'table')::uuid;
     IF NOT EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=p_game AND t.id=dest
        AND t.status='open_for_rsvp' AND seat_no BETWEEN 1 AND t.max_seats) OR s.status<>'reserved'
     THEN RAISE EXCEPTION 'TABLE_NOT_OPEN'; END IF;
     UPDATE public.commander_home_seat_reservations SET table_id=dest,seat_number=seat_no WHERE id=source;
     IF NOT s.is_guest THEN UPDATE public.commander_home_rsvps SET seat_number=seat_no
       WHERE game_id=p_game AND user_id=s.user_id AND response='yes'; END IF;
   ELSIF p_action='release' THEN
     UPDATE public.commander_home_seat_reservations SET status='released',released_at=now() WHERE id=source;
     DELETE FROM public.commander_home_seats WHERE reservation_id=source;
     IF NOT s.is_guest THEN UPDATE public.commander_home_rsvps SET response='no',seat_number=NULL
       WHERE game_id=p_game AND user_id=s.user_id AND response='yes'; END IF;
   ELSIF p_action='late' THEN
     IF s.user_id IS DISTINCT FROM uid OR s.is_guest OR s.arrival_at IS NOT NULL OR s.status<>'reserved'
       OR s.late_until IS NOT NULL THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
     deadline:=greatest(now(),(g.scheduled_date+g.start_time) AT TIME ZONE coalesce(nullif(g.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=g.group_id),
        'America/Chicago'));
     UPDATE public.commander_home_seat_reservations SET late_until=deadline+make_interval(mins=>coalesce(g.arrival_minutes,0)+15)
       WHERE id=source;
   ELSE
     IF s.is_guest OR s.user_id IS NULL THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
     old_guc:=current_setting('app.hg_self_checkin_allowed',true);
     PERFORM set_config('app.hg_self_checkin_allowed','1',true);
     UPDATE public.commander_home_rsvps SET checked_in_at=now(),checked_in_by=uid
       WHERE game_id=p_game AND user_id=s.user_id AND response='yes' AND checked_in_at IS NULL;
     PERFORM set_config('app.hg_self_checkin_allowed',coalesce(old_guc,''),true);
     UPDATE public.commander_home_seat_reservations SET arrival_at=now(),late_until=NULL
       WHERE id=source AND arrival_at IS NULL;
   END IF;
 ELSIF p_action='rules' THEN
   INSERT INTO public.hg_game_seat_rules(game_id,offer_minutes,arrival_minutes,paused)
   VALUES(p_game,(p_input->>'minutes')::int,(p_input->>'arrival')::int,(p_input->>'paused')::boolean)
   ON CONFLICT(game_id) DO UPDATE SET offer_minutes=excluded.offer_minutes,
     arrival_minutes=excluded.arrival_minutes,paused=excluded.paused;
 ELSIF p_action='open' THEN
   seat_no:=(p_input->>'capacity')::int;
   IF (p_input->>'number')::int IS DISTINCT FROM (SELECT coalesce(max(table_number),0)+1
      FROM public.commander_home_game_tables WHERE game_id=p_game) THEN RAISE EXCEPTION 'TABLE_CHANGED'; END IF;
   IF (SELECT coalesce(sum(max_seats),0) FROM public.commander_home_game_tables
       WHERE game_id=p_game AND status IN ('open_for_rsvp','running'))+seat_no>100
   THEN RAISE EXCEPTION 'SEAT_LIMIT'; END IF;
   selected:=public.rpc_hg_create_table(p_game,g.game_type,g.stakes,g.format,g.buyin_min,g.buyin_max,seat_no,NULL);
   UPDATE public.commander_home_games SET max_players=greatest(max_players,
     (SELECT sum(max_seats) FROM public.commander_home_game_tables
       WHERE game_id=p_game AND status IN ('open_for_rsvp','running'))) WHERE id=p_game;
 ELSIF p_action='promote' THEN
   UPDATE public.hg_game_seat_rules SET paused=false WHERE game_id=p_game AND paused;
 ELSE RAISE EXCEPTION 'UNKNOWN_ACTION'; END IF;
 PERFORM public.hg_refresh_offers(p_game);
 RETURN jsonb_build_object('ok',true);
END $function$;
CREATE OR REPLACE FUNCTION public.hg_refresh_offers(p_game uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE g record; q record; slot record; room integer; now_at timestamptz;
BEGIN
 SELECT e.*,h.owner_id,h.is_active,r.layouts,coalesce(r.offer_minutes,10) mins,coalesce(r.paused,false) paused,
   coalesce(r.allocation,'fifo') allocation,coalesce(r.rolling,false) rolling
 INTO g FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id=e.group_id
 LEFT JOIN public.hg_game_seat_rules r ON r.game_id=e.id WHERE e.id=p_game FOR UPDATE OF e;
 IF NOT FOUND THEN RETURN; END IF;
 IF EXISTS(SELECT 1 FROM public.hg_exchange WHERE game_id=p_game AND state='moving') THEN RETURN; END IF;
 now_at:=clock_timestamp();
 IF g.status NOT IN ('scheduled','confirmed','in_progress') OR NOT g.is_active OR g.rsvps_closed IS TRUE
   OR g.rsvp_closes_at<=now_at THEN
   UPDATE public.hg_seat_queue SET state='cancelled' WHERE game_id=p_game AND state='offered';
   RETURN;
 END IF;
 UPDATE public.hg_seat_queue x SET state='cancelled'
 WHERE x.game_id=p_game AND x.state IN ('waiting','offered') AND x.user_id IS DISTINCT FROM g.owner_id
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.group_id
     AND m.user_id=x.user_id AND m.status='approved');
 UPDATE public.hg_seat_queue SET state='expired'
 WHERE game_id=p_game AND state='offered' AND offered_until<=now_at;
 UPDATE public.hg_seat_queue x SET state='waiting',offer_id=NULL,offered_until=NULL,table_id=NULL,seat_number=NULL
 WHERE x.game_id=p_game AND x.state='offered' AND NOT EXISTS(
   SELECT 1 FROM public.commander_home_game_tables t WHERE t.id=x.table_id AND t.game_id=p_game
   AND (t.status='open_for_rsvp' OR (g.rolling AND g.format='cash' AND t.status='running')) AND t.max_seats>=x.seat_number);
 IF g.paused THEN RETURN; END IF;
 SELECT coalesce(g.max_players,100)
   - coalesce((SELECT sum(1+coalesce(v.bringing_guests,0)) FROM public.commander_home_rsvps v
      WHERE v.game_id=p_game AND v.response='yes'),0)
   - coalesce((SELECT sum(1+coalesce(v.bringing_guests,0)) FROM public.hg_seat_queue x
      LEFT JOIN public.commander_home_rsvps v ON v.game_id=x.game_id AND v.user_id=x.user_id
      WHERE x.game_id=p_game AND x.state='offered' AND v.response IS DISTINCT FROM 'yes'),0)
 INTO room;
 FOR q IN
   SELECT x.id,x.user_id,p.preferred,p.near_friends,p.accessible,CASE WHEN v.response='yes' THEN 0 ELSE 1+coalesce(v.bringing_guests,0) END needed
   FROM public.hg_seat_queue x
   LEFT JOIN public.hg_seat_preferences p ON p.group_id=g.group_id AND p.user_id=x.user_id
   LEFT JOIN public.commander_home_rsvps v ON v.game_id=x.game_id AND v.user_id=x.user_id
   LEFT JOIN LATERAL (
     SELECT count(*) AS visits FROM public.commander_home_games prior
      JOIN public.commander_home_rsvps was ON was.game_id=prior.id AND was.user_id=x.user_id
      WHERE g.allocation IN ('regular','rotate','early') AND prior.group_id=g.group_id AND prior.status='completed'
        AND prior.scheduled_date BETWEEN current_date-90 AND current_date AND was.checked_in_at IS NOT NULL
   ) history ON true
   WHERE x.game_id=p_game AND x.state='waiting' AND (g.allocation<>'approval' OR x.approved_at IS NOT NULL)
     AND (g.allocation<>'early' OR history.visits>0)
     AND (x.user_id=g.owner_id OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.group_id
       AND m.user_id=x.user_id AND m.status='approved' AND m.banned_at IS NULL))
     AND NOT EXISTS(
     SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=p_game
       AND s.user_id=x.user_id AND NOT s.is_guest AND s.status IN ('reserved','seated'))
   ORDER BY CASE g.allocation WHEN 'draw' THEN md5(x.id::text||p_game::text) END,
      CASE g.allocation WHEN 'rotate' THEN history.visits WHEN 'regular' THEN -history.visits END,
      x.joined_at,x.id FOR UPDATE OF x
 LOOP
   IF q.needed>room THEN CONTINUE; END IF;
   SELECT t.id,n INTO slot FROM public.commander_home_game_tables t
   CROSS JOIN LATERAL generate_series(1,t.max_seats) n
   WHERE t.game_id=p_game AND (t.status='open_for_rsvp' OR (g.rolling AND g.format='cash' AND t.status='running'))
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_seats s WHERE s.table_id=t.id AND s.seat_number=n AND s.status<>'empty')
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
      WHERE s.table_id=t.id AND s.seat_number=n AND s.status IN ('reserved','seated'))
   AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue x WHERE x.table_id=t.id AND x.seat_number=n AND x.state IN ('offered','claiming'))
   -- Keep queue priority intact. Rank available seats only after selecting the player.
   ORDER BY coalesce(q.accessible AND (g.layouts->(t.id::text)->'accessible') @> to_jsonb(n),false) DESC,
     coalesce(q.near_friends AND EXISTS(SELECT 1 FROM public.commander_home_seat_reservations r
       WHERE r.table_id=t.id AND r.status IN ('reserved','seated') AND NOT r.is_guest
         AND abs(n-r.seat_number) IN (1,t.max_seats-1) AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
           AND ((f.user_id=q.user_id AND f.friend_id=r.user_id) OR (f.friend_id=q.user_id AND f.user_id=r.user_id)))),false) DESC,
     (n=q.preferred) DESC NULLS LAST,t.table_number,n LIMIT 1;
   IF NOT FOUND THEN EXIT; END IF;
   UPDATE public.hg_seat_queue SET state='offered',offer_id=gen_random_uuid(),
     offered_until=least(now_at+make_interval(mins=>g.mins),g.rsvp_closes_at),
     table_id=slot.id,seat_number=slot.n WHERE id=q.id;
   room:=room-q.needed;
 END LOOP;
END $function$;
DO $verify$
BEGIN
 IF has_function_privilege('anon','public.hg_lineup_action(uuid,text,jsonb)','execute')
   OR NOT has_function_privilege('authenticated','public.hg_lineup_action(uuid,text,jsonb)','execute')
   OR has_function_privilege('authenticated','public.hg_refresh_offers(uuid)','execute')
   OR has_table_privilege('authenticated','public.hg_game_seat_rules','select')
   OR has_table_privilege('authenticated','public.hg_seat_preferences','select')
 THEN RAISE EXCEPTION 'Seat configuration privilege drift'; END IF;
END $verify$;
-- ROLLBACK: apply in a new migration after pinning the replacement bodies.
-- CREATE OR REPLACE FUNCTION public.hg_lineup_action(p_game uuid, p_action text, p_input jsonb DEFAULT '{}'::jsonb)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE
--  uid uuid:=auth.uid(); g record; host boolean; s record; q record; seat_no int;
--  reply text; source uuid; dest uuid; deadline timestamptz; old_guc text; selected uuid;
-- BEGIN
--  IF uid IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
--  SELECT e.*,h.owner_id,coalesce(r.offer_minutes,10) mins,r.arrival_minutes
--  INTO g FROM public.commander_home_games e JOIN public.commander_home_groups h ON e.group_id=h.id
--  LEFT JOIN public.hg_game_seat_rules r ON r.game_id=e.id
--  WHERE e.id=p_game AND h.is_active AND e.status IN ('scheduled','confirmed','in_progress')
--  AND (h.owner_id=uid OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=e.group_id
--    AND m.user_id=uid AND m.status='approved'))
--  AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=e.group_id
--    AND m.user_id=uid AND m.status IN ('banned','declined'))
--  FOR UPDATE OF e;
--  IF NOT FOUND THEN RAISE EXCEPTION 'GAME_UNAVAILABLE'; END IF;
--  host:=coalesce(uid=g.owner_id OR uid=g.host_id,false);
--  IF left(p_action,4)='cmd_' THEN RETURN smarter_private.hg_command(p_game,substr(p_action,5),p_input); END IF;
--  IF p_action IN ('rules','move','release','remove','open','promote') AND NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
--  IF p_action IN ('yes','maybe','no','wait','accept','decline') AND
--     (g.rsvps_closed IS TRUE OR g.rsvp_closes_at<=clock_timestamp()) THEN RAISE EXCEPTION 'RSVPS_CLOSED'; END IF;
--
--  IF p_action IN ('yes','maybe','no','wait') THEN
--    IF p_action='wait' AND EXISTS(SELECT 1 FROM public.commander_home_seat_reservations
--       WHERE seat_event_id=p_game AND user_id=uid AND NOT is_guest AND status IN ('reserved','seated'))
--    THEN RAISE EXCEPTION 'ALREADY_SEATED'; END IF;
--    IF p_action='wait' AND NOT EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE game_id=p_game AND status IN ('open_for_rsvp','running'))
--    THEN RAISE EXCEPTION 'TABLE_NOT_OPEN'; END IF;
--    SELECT response INTO reply FROM public.commander_home_rsvps WHERE game_id=p_game AND user_id=uid;
--    IF p_action='wait' AND reply='yes' THEN
--      INSERT INTO public.hg_seat_queue(game_id,user_id) VALUES(p_game,uid)
--      ON CONFLICT(game_id,user_id) DO UPDATE SET state='waiting',joined_at=clock_timestamp(),offer_id=NULL,
--         offered_until=NULL,table_id=NULL,seat_number=NULL WHERE hg_seat_queue.state NOT IN ('waiting','offered');
--    ELSE
--      reply:=CASE WHEN p_action='wait' THEN 'waitlist' ELSE p_action END;
--      INSERT INTO public.commander_home_rsvps(game_id,user_id,response) VALUES(p_game,uid,reply)
--        ON CONFLICT(game_id,user_id) DO UPDATE SET response=reply
--        RETURNING response INTO reply;
--    END IF;
--    PERFORM public.hg_refresh_offers(p_game);
--    RETURN jsonb_build_object('response',reply);
--  ELSIF p_action IN ('accept','decline','leave','remove') THEN
--    SELECT * INTO q FROM public.hg_seat_queue WHERE game_id=p_game AND state IN ('waiting','offered')
--       AND CASE WHEN p_action='remove' THEN id=(p_input->>'queue')::uuid ELSE user_id=uid END FOR UPDATE;
--    IF NOT FOUND THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
--    IF p_action IN ('accept','decline') AND (q.state<>'offered' OR q.offer_id IS DISTINCT FROM (p_input->>'offer')::uuid)
--    THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
--    IF p_action='accept' THEN
--      IF q.offered_until<=clock_timestamp() THEN
--        PERFORM public.hg_refresh_offers(p_game);
--        RETURN jsonb_build_object('expired',true);
--      END IF;
--      IF EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE id=q.table_id AND game_id=p_game AND status='running') THEN
--        UPDATE public.hg_seat_queue SET ready_at=coalesce(ready_at,clock_timestamp()) WHERE id=q.id;
--        RETURN jsonb_build_object('ok',true,'ready',true);
--      END IF;
--      UPDATE public.hg_seat_queue SET state='claiming' WHERE id=q.id;
--      UPDATE public.commander_home_rsvps SET response='yes' WHERE game_id=p_game AND user_id=uid RETURNING response INTO reply;
--      IF reply IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
--      PERFORM public.rpc_hg_claim_seat(q.table_id,q.seat_number,false);
--      UPDATE public.hg_seat_queue SET state='claimed' WHERE id=q.id;
--    ELSE
--      UPDATE public.hg_seat_queue SET state='declined' WHERE id=q.id;
--      UPDATE public.commander_home_rsvps SET response='no' WHERE game_id=p_game AND user_id=q.user_id AND response='waitlist';
--    END IF;
--  ELSIF p_action='preferred' THEN
--    INSERT INTO public.hg_seat_preferences(group_id,user_id,preferred)
--      VALUES(g.group_id,uid,(p_input->>'seat')::integer)
--      ON CONFLICT(group_id,user_id) DO UPDATE SET preferred=excluded.preferred;
--  ELSIF p_action='interest' THEN
--    IF p_input->>'enabled'='true' THEN
--      INSERT INTO public.hg_second_table(game_id,user_id) VALUES(p_game,uid) ON CONFLICT DO NOTHING;
--    ELSE DELETE FROM public.hg_second_table WHERE game_id=p_game AND user_id=uid; END IF;
--  ELSIF p_action IN ('checkin','late','move','release') THEN
--    source:=(p_input->>'reservation')::uuid;
--    SELECT * INTO s FROM public.commander_home_seat_reservations WHERE id=source AND seat_event_id=p_game
--      AND status IN ('reserved','seated') AND (user_id=uid OR host) FOR UPDATE;
--    IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
--    IF p_action='move' THEN
--      seat_no:=(p_input->>'seat')::integer;
--      dest:=(p_input->>'table')::uuid;
--      IF NOT EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=p_game AND t.id=dest
--         AND t.status='open_for_rsvp' AND seat_no BETWEEN 1 AND t.max_seats) OR s.status<>'reserved'
--      THEN RAISE EXCEPTION 'TABLE_NOT_OPEN'; END IF;
--      UPDATE public.commander_home_seat_reservations SET table_id=dest,seat_number=seat_no WHERE id=source;
--      IF NOT s.is_guest THEN UPDATE public.commander_home_rsvps SET seat_number=seat_no
--        WHERE game_id=p_game AND user_id=s.user_id AND response='yes'; END IF;
--    ELSIF p_action='release' THEN
--      UPDATE public.commander_home_seat_reservations SET status='released',released_at=now() WHERE id=source;
--      DELETE FROM public.commander_home_seats WHERE reservation_id=source;
--      IF NOT s.is_guest THEN UPDATE public.commander_home_rsvps SET response='no',seat_number=NULL
--        WHERE game_id=p_game AND user_id=s.user_id AND response='yes'; END IF;
--    ELSIF p_action='late' THEN
--      IF s.user_id IS DISTINCT FROM uid OR s.is_guest OR s.arrival_at IS NOT NULL OR s.status<>'reserved'
--        OR s.late_until IS NOT NULL THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
--      deadline:=greatest(now(),(g.scheduled_date+g.start_time) AT TIME ZONE coalesce(nullif(g.timezone,''),
--         (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=g.group_id),
--         'America/Chicago'));
--      UPDATE public.commander_home_seat_reservations SET late_until=deadline+make_interval(mins=>coalesce(g.arrival_minutes,0)+15)
--        WHERE id=source;
--    ELSE
--      IF s.is_guest OR s.user_id IS NULL THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
--      old_guc:=current_setting('app.hg_self_checkin_allowed',true);
--      PERFORM set_config('app.hg_self_checkin_allowed','1',true);
--      UPDATE public.commander_home_rsvps SET checked_in_at=now(),checked_in_by=uid
--        WHERE game_id=p_game AND user_id=s.user_id AND response='yes' AND checked_in_at IS NULL;
--      PERFORM set_config('app.hg_self_checkin_allowed',coalesce(old_guc,''),true);
--      UPDATE public.commander_home_seat_reservations SET arrival_at=now(),late_until=NULL
--        WHERE id=source AND arrival_at IS NULL;
--    END IF;
--  ELSIF p_action='rules' THEN
--    INSERT INTO public.hg_game_seat_rules(game_id,offer_minutes,arrival_minutes,paused)
--    VALUES(p_game,(p_input->>'minutes')::int,(p_input->>'arrival')::int,(p_input->>'paused')::boolean)
--    ON CONFLICT(game_id) DO UPDATE SET offer_minutes=excluded.offer_minutes,
--      arrival_minutes=excluded.arrival_minutes,paused=excluded.paused;
--  ELSIF p_action='open' THEN
--    seat_no:=(p_input->>'capacity')::int;
--    IF (p_input->>'number')::int IS DISTINCT FROM (SELECT coalesce(max(table_number),0)+1
--       FROM public.commander_home_game_tables WHERE game_id=p_game) THEN RAISE EXCEPTION 'TABLE_CHANGED'; END IF;
--    IF (SELECT coalesce(sum(max_seats),0) FROM public.commander_home_game_tables
--        WHERE game_id=p_game AND status IN ('open_for_rsvp','running'))+seat_no>100
--    THEN RAISE EXCEPTION 'SEAT_LIMIT'; END IF;
--    selected:=public.rpc_hg_create_table(p_game,g.game_type,g.stakes,g.format,g.buyin_min,g.buyin_max,seat_no,NULL);
--    UPDATE public.commander_home_games SET max_players=greatest(max_players,
--      (SELECT sum(max_seats) FROM public.commander_home_game_tables
--        WHERE game_id=p_game AND status IN ('open_for_rsvp','running'))) WHERE id=p_game;
--  ELSIF p_action='promote' THEN
--    UPDATE public.hg_game_seat_rules SET paused=false WHERE game_id=p_game AND paused;
--  ELSE RAISE EXCEPTION 'UNKNOWN_ACTION'; END IF;
--  PERFORM public.hg_refresh_offers(p_game);
--  RETURN jsonb_build_object('ok',true);
-- END $function$;
-- CREATE OR REPLACE FUNCTION public.hg_refresh_offers(p_game uuid)
--  RETURNS void
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE g record; q record; slot record; room integer; now_at timestamptz;
-- BEGIN
--  SELECT e.*,h.owner_id,h.is_active,coalesce(r.offer_minutes,10) mins,coalesce(r.paused,false) paused,
--    coalesce(r.allocation,'fifo') allocation,coalesce(r.rolling,false) rolling
--  INTO g FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id=e.group_id
--  LEFT JOIN public.hg_game_seat_rules r ON r.game_id=e.id WHERE e.id=p_game FOR UPDATE OF e;
--  IF NOT FOUND THEN RETURN; END IF;
--  IF EXISTS(SELECT 1 FROM public.hg_exchange WHERE game_id=p_game AND state='moving') THEN RETURN; END IF;
--  now_at:=clock_timestamp();
--  IF g.status NOT IN ('scheduled','confirmed','in_progress') OR NOT g.is_active OR g.rsvps_closed IS TRUE
--    OR g.rsvp_closes_at<=now_at THEN
--    UPDATE public.hg_seat_queue SET state='cancelled' WHERE game_id=p_game AND state='offered';
--    RETURN;
--  END IF;
--  UPDATE public.hg_seat_queue x SET state='cancelled'
--  WHERE x.game_id=p_game AND x.state IN ('waiting','offered') AND x.user_id IS DISTINCT FROM g.owner_id
--    AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.group_id
--      AND m.user_id=x.user_id AND m.status='approved');
--  UPDATE public.hg_seat_queue SET state='expired'
--  WHERE game_id=p_game AND state='offered' AND offered_until<=now_at;
--  UPDATE public.hg_seat_queue x SET state='waiting',offer_id=NULL,offered_until=NULL,table_id=NULL,seat_number=NULL
--  WHERE x.game_id=p_game AND x.state='offered' AND NOT EXISTS(
--    SELECT 1 FROM public.commander_home_game_tables t WHERE t.id=x.table_id AND t.game_id=p_game
--    AND (t.status='open_for_rsvp' OR (g.rolling AND g.format='cash' AND t.status='running')) AND t.max_seats>=x.seat_number);
--  IF g.paused THEN RETURN; END IF;
--  SELECT coalesce(g.max_players,100)
--    - coalesce((SELECT sum(1+coalesce(v.bringing_guests,0)) FROM public.commander_home_rsvps v
--       WHERE v.game_id=p_game AND v.response='yes'),0)
--    - coalesce((SELECT sum(1+coalesce(v.bringing_guests,0)) FROM public.hg_seat_queue x
--       LEFT JOIN public.commander_home_rsvps v ON v.game_id=x.game_id AND v.user_id=x.user_id
--       WHERE x.game_id=p_game AND x.state='offered' AND v.response IS DISTINCT FROM 'yes'),0)
--  INTO room;
--  FOR q IN
--    SELECT x.id,x.user_id,p.preferred,CASE WHEN v.response='yes' THEN 0 ELSE 1+coalesce(v.bringing_guests,0) END needed
--    FROM public.hg_seat_queue x
--    LEFT JOIN public.hg_seat_preferences p ON p.group_id=g.group_id AND p.user_id=x.user_id
--    LEFT JOIN public.commander_home_rsvps v ON v.game_id=x.game_id AND v.user_id=x.user_id
--    LEFT JOIN LATERAL (
--      SELECT count(*) AS visits FROM public.commander_home_games prior
--       JOIN public.commander_home_rsvps was ON was.game_id=prior.id AND was.user_id=x.user_id
--       WHERE g.allocation IN ('regular','rotate','early') AND prior.group_id=g.group_id AND prior.status='completed'
--         AND prior.scheduled_date BETWEEN current_date-90 AND current_date AND was.checked_in_at IS NOT NULL
--    ) history ON true
--    WHERE x.game_id=p_game AND x.state='waiting' AND (g.allocation<>'approval' OR x.approved_at IS NOT NULL)
--      AND (g.allocation<>'early' OR history.visits>0)
--      AND (x.user_id=g.owner_id OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.group_id
--        AND m.user_id=x.user_id AND m.status='approved' AND m.banned_at IS NULL))
--      AND NOT EXISTS(
--      SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=p_game
--        AND s.user_id=x.user_id AND NOT s.is_guest AND s.status IN ('reserved','seated'))
--    ORDER BY CASE g.allocation WHEN 'draw' THEN md5(x.id::text||p_game::text) END,
--       CASE g.allocation WHEN 'rotate' THEN history.visits WHEN 'regular' THEN -history.visits END,
--       x.joined_at,x.id FOR UPDATE OF x
--  LOOP
--    IF q.needed>room THEN CONTINUE; END IF;
--    SELECT t.id,n INTO slot FROM public.commander_home_game_tables t
--    CROSS JOIN LATERAL generate_series(1,t.max_seats) n
--    WHERE t.game_id=p_game AND (t.status='open_for_rsvp' OR (g.rolling AND g.format='cash' AND t.status='running'))
--    AND NOT EXISTS(SELECT 1 FROM public.commander_home_seats s WHERE s.table_id=t.id AND s.seat_number=n AND s.status<>'empty')
--    AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
--       WHERE s.table_id=t.id AND s.seat_number=n AND s.status IN ('reserved','seated'))
--    AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue x WHERE x.table_id=t.id AND x.seat_number=n AND x.state IN ('offered','claiming'))
--    ORDER BY (n=q.preferred) DESC NULLS LAST,t.table_number,n LIMIT 1;
--    IF NOT FOUND THEN EXIT; END IF;
--    UPDATE public.hg_seat_queue SET state='offered',offer_id=gen_random_uuid(),
--      offered_until=least(now_at+make_interval(mins=>g.mins),g.rsvp_closes_at),
--      table_id=slot.id,seat_number=slot.n WHERE id=q.id;
--    room:=room-q.needed;
--  END LOOP;
-- END $function$;
COMMIT;
