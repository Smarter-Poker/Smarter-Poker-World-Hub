-- Tier 2. Seat deadlines use an event override, then the owning home
-- game's time zone, then the legacy fallback for missing values. No row
-- rewrite. Roll back by restoring the four pinned preimages together.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_board(uuid)'::regprocedure)) IS DISTINCT FROM 'f69624a267732817528b72f11be7ee3b'
 THEN RAISE EXCEPTION 'preimage drift: hg_board(uuid)'; END IF;
 IF md5(pg_get_functiondef('public.hg_due_offers()'::regprocedure)) IS DISTINCT FROM '4f7f1c0439e5291448cdcd6d937378fd'
 THEN RAISE EXCEPTION 'preimage drift: hg_due_offers()'; END IF;
 IF md5(pg_get_functiondef('public.hg_lineup_action(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM 'ca3269dc41769613f90a390545fa1b75'
 THEN RAISE EXCEPTION 'preimage drift: hg_lineup_action(uuid,text,jsonb)'; END IF;
 IF md5(pg_get_functiondef('public.fn_enforce_seat_reservation_deadline()'::regprocedure)) IS DISTINCT FROM '2f212832b6dd77de83eda73a8badfb70'
 THEN RAISE EXCEPTION 'preimage drift: fn_enforce_seat_reservation_deadline()'; END IF;
END $pre$;

CREATE OR REPLACE FUNCTION public.hg_board(p_group_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE viewer uuid:=auth.uid(); member_ok boolean; listed boolean; events jsonb;
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  SELECT h.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE
      m.group_id=h.id AND m.user_id=viewer AND m.status='approved'), NOT h.is_private
  INTO member_ok,listed FROM public.commander_home_groups h WHERE h.id=p_group_id AND h.is_active
    AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE
      m.group_id=h.id AND m.user_id=viewer AND m.status IN ('banned','declined'));
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF member_ok IS NOT TRUE AND NOT (listed IS TRUE AND EXISTS(
    SELECT 1 FROM public.social_pages s JOIN public.social_page_followers f ON f.page_id=s.id
    WHERE s.linked_entity_type='home_group' AND s.linked_entity_id=p_group_id::text
      AND s.is_public IS TRUE AND f.user_id=viewer AND f.status='approved'
  )) THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', g.id, 'title', g.title, 'date',g.scheduled_date, 'time',g.start_time,
    'host',g.host,'closed',g.closed,'capacity',g.max_players,'starts',g.starts,'arrivalMinutes',g.grace,
    'offerMinutes',coalesce((SELECT offer_minutes FROM public.hg_game_seat_rules WHERE game_id=g.id),10),
    'paused',coalesce((SELECT paused FROM public.hg_game_seat_rules WHERE game_id=g.id),false),
    'nextNumber',coalesce(g.max_table,0)+1,
    'waiting',(SELECT count(*) FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state='waiting'),
    'interested',(SELECT count(*) FROM public.hg_second_table x WHERE x.game_id=g.id),
    'interest',EXISTS(SELECT 1 FROM public.hg_second_table x WHERE x.game_id=g.id AND x.user_id=viewer),
    'response', (SELECT response FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.user_id=viewer),
    'coming',(SELECT count(*) FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.response='yes'),
    'myQueue',CASE WHEN member_ok THEN (SELECT jsonb_build_object(
      'state',q.state,'offer',q.offer_id,'until',q.offered_until,'seat',q.seat_number,
      'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),
      'position',(SELECT count(*) FROM public.hg_seat_queue a WHERE a.game_id=g.id AND a.state='waiting'
                     AND (a.joined_at,a.id)<=(q.joined_at,q.id)))
      FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.user_id=viewer AND q.state IN ('waiting','offered','expired')) END,
    'queue',CASE WHEN g.host THEN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',q.id,'name',public.fn_hg_caller_display_name(q.user_id),'state',q.state,'until',q.offered_until,
      'seat',q.seat_number) ORDER BY q.joined_at,q.id),'[]'::jsonb)
      FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state IN ('waiting','offered')) END,
    'tables', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'number',t.table_number,'capacity',t.max_seats,'status',t.status,
      'id',CASE WHEN member_ok THEN t.id END,'gameType',t.game_type,'stakes',t.stakes,
      'offers',(SELECT coalesce(jsonb_agg(q.seat_number),'[]'::jsonb) FROM public.hg_seat_queue q
         WHERE q.table_id=t.id AND q.state='offered'),
      'seats',(SELECT coalesce(jsonb_agg(jsonb_build_object(
        'seat',r.seat_number,'status',r.status,
        'name',CASE WHEN member_ok OR r.show_to_followers THEN
          CASE WHEN r.is_guest THEN 'Guest' ELSE public.fn_hg_caller_display_name(r.user_id) END END,
        'avatar',CASE WHEN member_ok AND NOT r.is_guest THEN
           (SELECT avatar_url FROM public.profiles WHERE id=r.user_id) END,
        'arrival',CASE WHEN member_ok THEN coalesce(r.arrival_at,v.checked_in_at) END,
        'late',CASE WHEN member_ok AND r.late_until>now() THEN r.late_until END,
        'expires',CASE WHEN (g.host OR r.user_id=viewer) AND g.grace IS NOT NULL AND r.status='reserved' AND
          coalesce(r.arrival_at,v.checked_in_at) IS NULL THEN greatest(r.late_until,greatest(g.starts,r.claimed_at)+make_interval(mins=>g.grace)) END,
        'manage',CASE WHEN g.host THEN r.id END,'guest',r.is_guest,
        'mine',CASE WHEN r.user_id=viewer AND NOT r.is_guest THEN r.id END,
        'shared',CASE WHEN r.user_id=viewer THEN r.show_to_followers END
      ) ORDER BY r.seat_number),'[]'::jsonb) FROM public.commander_home_seat_reservations r
       LEFT JOIN public.commander_home_rsvps v ON v.game_id=g.id AND v.user_id=r.user_id AND NOT r.is_guest
       WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))
      ) ORDER BY t.table_number),'[]'::jsonb) FROM public.commander_home_game_tables t
      WHERE t.game_id=g.id AND t.status IN ('open_for_rsvp','running'))
    ) ORDER BY g.running DESC,g.scheduled_date,g.start_time,g.id),'[]'::jsonb) INTO events
    FROM (SELECT e.id,e.title,e.scheduled_date,e.start_time,e.max_players,
      (e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
        'America/Chicago') AS starts,
      member_ok AND (e.host_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_groups h
       WHERE h.id=e.group_id AND h.owner_id=viewer)) AS host,
      e.rsvps_closed IS TRUE OR coalesce(e.rsvp_closes_at<=now(),false) AS closed,
      (SELECT max(table_number) FROM public.commander_home_game_tables t WHERE t.game_id=e.id) max_table,
      (SELECT arrival_minutes FROM public.hg_game_seat_rules h WHERE h.game_id=e.id) grace,
      EXISTS(
      SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'
    ) running FROM public.commander_home_games e WHERE e.group_id=p_group_id
      AND e.status IN ('scheduled','confirmed','in_progress')
      AND (e.scheduled_date>=current_date-1 OR e.status='in_progress' OR EXISTS(
        SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'))
      ORDER BY running DESC,e.scheduled_date,e.start_time,e.id LIMIT 20) g;
  RETURN jsonb_build_object('events',events,'canReserve',member_ok,'preferred',(SELECT preferred FROM public.hg_seat_preferences WHERE group_id=p_group_id AND user_id=viewer));
END $function$;

CREATE OR REPLACE FUNCTION public.hg_due_offers()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE eid uuid; processed integer:=0; failed integer:=0;
BEGIN
 FOR eid IN
   SELECT e.id FROM public.commander_home_games e
   LEFT JOIN public.hg_game_seat_rules rules ON rules.game_id=e.id
   WHERE e.status IN ('scheduled','confirmed','in_progress') AND (
      EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=e.id AND q.state='offered' AND q.offered_until<=now())
      OR (rules.arrival_minutes IS NOT NULL AND EXISTS(
        SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=e.id AND s.status='reserved'
         AND NOT s.is_guest AND s.arrival_at IS NULL AND s.user_id IS NOT NULL
         AND greatest(s.late_until, greatest(s.claimed_at,(e.scheduled_date+e.start_time) AT TIME ZONE
            coalesce(nullif(e.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
        'America/Chicago'))+make_interval(mins=>rules.arrival_minutes))<=now())))
   ORDER BY e.scheduled_date,e.id LIMIT 100 FOR UPDATE OF e SKIP LOCKED
 LOOP
   BEGIN
     UPDATE public.commander_home_rsvps v SET response='no',seat_number=NULL
     FROM public.commander_home_seat_reservations s JOIN public.commander_home_games e ON s.seat_event_id=e.id
     JOIN public.hg_game_seat_rules rules ON rules.game_id=e.id
     WHERE e.id=eid AND v.game_id=eid AND v.user_id=s.user_id AND v.response='yes'
       AND s.status='reserved' AND NOT s.is_guest AND s.arrival_at IS NULL AND v.checked_in_at IS NULL
       AND rules.arrival_minutes IS NOT NULL AND greatest(s.late_until,
          greatest(s.claimed_at,(e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
        'America/Chicago'))
            +make_interval(mins=>rules.arrival_minutes))<=now();
     PERFORM public.hg_refresh_offers(eid);
     processed:=processed+1;
   EXCEPTION WHEN OTHERS THEN
     failed:=failed+1;
     RAISE WARNING 'Home Game offer transition failed: %', SQLSTATE;
   END;
 END LOOP;
 RETURN jsonb_build_object('ok',failed=0,'processed',processed,'failed',failed);
END $function$;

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
     UPDATE public.hg_seat_queue SET state='claiming' WHERE id=q.id;
     UPDATE public.commander_home_rsvps SET response='yes' WHERE game_id=p_game AND user_id=uid RETURNING response INTO reply;
     IF reply IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
     PERFORM public.rpc_hg_claim_seat(q.table_id,q.seat_number,false);
     UPDATE public.hg_seat_queue SET state='claimed' WHERE id=q.id;
   ELSE
     UPDATE public.hg_seat_queue SET state='declined' WHERE id=q.id;
     UPDATE public.commander_home_rsvps SET response='no' WHERE game_id=p_game AND user_id=q.user_id AND response='waitlist';
   END IF;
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

CREATE OR REPLACE FUNCTION public.fn_enforce_seat_reservation_deadline()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  v_table  RECORD;
  v_game   RECORD;
  v_cutoff timestamptz;
  v_must_gate boolean := false;
  v_is_materialization boolean := false;
BEGIN
  IF auth.uid() IS NULL THEN RETURN NEW; END IF;

  IF TG_OP = 'INSERT' THEN
    v_must_gate := true;
  ELSIF TG_OP = 'UPDATE' THEN
    -- Detect legitimate start_table materialization shape: reserved→seated
    -- with no other field changes. This is ONLY produced by rpc_hg_start_table.
    v_is_materialization := (
      OLD.status = 'reserved'
      AND NEW.status = 'seated'
      AND OLD.table_id = NEW.table_id
      AND OLD.seat_number = NEW.seat_number
      AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id
      AND OLD.is_guest = NEW.is_guest
      AND OLD.claimed_by_user_id = NEW.claimed_by_user_id
    );

    IF NOT v_is_materialization THEN
      -- Transition into an active state (other than the exempt one) → gate
      IF NEW.status IN ('reserved','seated')
         AND (OLD.status IS DISTINCT FROM NEW.status) THEN
        v_must_gate := true;
      END IF;
      -- Seat-number change while active → gate (Dan's #6)
      IF NEW.status IN ('reserved','seated')
         AND NEW.seat_number IS DISTINCT FROM OLD.seat_number THEN
        v_must_gate := true;
      END IF;
    END IF;
  END IF;

  IF NOT v_must_gate THEN
    RETURN NEW;
  END IF;

  SELECT id, game_id, status, max_seats
    INTO v_table
    FROM public.commander_home_game_tables
   WHERE id = NEW.table_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'TABLE_NOT_FOUND' USING HINT = 'table_id does not exist';
  END IF;

  IF v_table.status = 'cancelled' THEN RAISE EXCEPTION 'TABLE_CANCELLED'; END IF;
  IF v_table.status = 'ended'     THEN RAISE EXCEPTION 'TABLE_ENDED';     END IF;
  IF v_table.status = 'running' THEN
    RAISE EXCEPTION 'TABLE_RUNNING'
      USING HINT = 'once a table is running, seating is managed via Club Commander';
  END IF;
  IF v_table.status = 'draft' THEN
    RAISE EXCEPTION 'TABLE_NOT_OPEN_FOR_RSVP'
      USING HINT = 'host has not opened this table for RSVPs yet';
  END IF;

  IF NEW.seat_number > v_table.max_seats THEN
    RAISE EXCEPTION 'SEAT_OUT_OF_BOUNDS'
      USING HINT = format('seat %s exceeds table max_seats %s',
                           NEW.seat_number, v_table.max_seats);
  END IF;

  SELECT id, status, rsvps_closed, rsvp_closes_at,
         scheduled_date, start_time, cancelled_at, timezone, group_id
    INTO v_game
    FROM public.commander_home_games
   WHERE id = v_table.game_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  IF v_game.cancelled_at IS NOT NULL OR v_game.status = 'cancelled' THEN
    RAISE EXCEPTION 'GAME_CANCELLED';
  END IF;
  IF v_game.rsvps_closed = true THEN
    RAISE EXCEPTION 'RSVPS_CLOSED'
      USING HINT = 'host has closed RSVPs for this game';
  END IF;
  IF v_game.rsvp_closes_at IS NOT NULL AND v_game.rsvp_closes_at < now() THEN
    RAISE EXCEPTION 'RSVP_DEADLINE_PASSED'
      USING HINT = 'RSVP deadline was ' || v_game.rsvp_closes_at::text;
  END IF;

  IF v_game.scheduled_date IS NOT NULL AND v_game.start_time IS NOT NULL THEN
    v_cutoff := (v_game.scheduled_date + v_game.start_time) AT TIME ZONE coalesce(nullif(v_game.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=v_game.group_id),
        'America/Chicago');
    -- Before the host starts this table a late arrival window or a
    -- current exclusive seat offer may continue past its advertised start.
    IF EXISTS(SELECT 1 FROM public.hg_game_seat_rules r WHERE r.game_id=v_table.game_id
              AND r.arrival_minutes IS NOT NULL AND v_cutoff+make_interval(mins=>r.arrival_minutes)>now())
       OR EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=v_table.game_id AND q.user_id=NEW.user_id
          AND q.state='claiming' AND q.table_id=NEW.table_id AND q.seat_number=NEW.seat_number AND q.offered_until>now())
    THEN RETURN NEW; END IF;
    IF v_cutoff < now() THEN
      RAISE EXCEPTION 'GAME_START_TIME_PASSED'
        USING HINT = 'game started at ' || v_cutoff::text
                  || '; live seating is owned by Club Commander after start';
    END IF;
  END IF;

  RETURN NEW;
END
$function$;

DO $verify$
BEGIN
 IF has_function_privilege('anon','public.hg_board(uuid)','execute')
    OR has_function_privilege('anon','public.hg_lineup_action(uuid,text,jsonb)','execute')
    OR has_function_privilege('authenticated','public.hg_due_offers()','execute')
    OR NOT has_function_privilege('service_role','public.hg_due_offers()','execute')
    OR (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace
         AND proname IN ('hg_board','hg_lineup_action','hg_due_offers','fn_enforce_seat_reservation_deadline')
         AND position('home.timezone' IN prosrc)>0)<>4
 THEN RAISE EXCEPTION 'Home time zone function or privilege mismatch'; END IF;
END $verify$;
COMMIT;
