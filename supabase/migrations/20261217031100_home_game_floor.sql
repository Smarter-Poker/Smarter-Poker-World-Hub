-- Tier 3. Physical home-game floor controls for cash tables only.
-- No change to tournament seating, stakes, payments or guest rules.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_lineup_action(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '9d405f5412d7b4c6fb2b7364c62622e5' THEN RAISE EXCEPTION 'hg_lineup_action preimage drift'; END IF;
 IF md5(pg_get_functiondef('public.fn_enforce_seat_reservation_deadline()'::regprocedure)) IS DISTINCT FROM '8ab5ea1b81c5ca9ce68ad5bac29edc88' THEN RAISE EXCEPTION 'fn_enforce_seat_reservation_deadline preimage drift'; END IF;
 IF md5(pg_get_functiondef('public.hg_board(uuid)'::regprocedure)) IS DISTINCT FROM '87568ca7d8b3762335eb11a2273ffc03' THEN RAISE EXCEPTION 'hg_board preimage drift'; END IF;
 IF md5(pg_get_functiondef('public.hg_my_nights(boolean)'::regprocedure)) IS DISTINCT FROM '60f2573079cdc5d4b564bc783bf53334' THEN RAISE EXCEPTION 'hg_my_nights preimage drift'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.hg_lineup_action(p_game uuid, p_action text, p_input jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
 uid uuid:=auth.uid(); g record; host boolean; s record; q record; seat_no int;
 reply text; source uuid; dest uuid; deadline timestamptz; old_guc text; selected uuid; assigned int:=0;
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
 ELSIF p_action IN ('draw_seats','seat_player') THEN
   -- Only unassigned affirmative RSVPs. Preserve every active reservation
   -- and guest seat, and never pass a pending waitlist or an exclusive hold.
   IF NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
   IF g.format IS DISTINCT FROM 'cash' OR g.rsvps_closed OR g.rsvp_closes_at<=clock_timestamp()
     OR EXISTS(SELECT 1 FROM public.hg_game_seat_rules WHERE game_id=p_game AND allocation<>'fifo')
   THEN RAISE EXCEPTION 'RSVPS_CLOSED'; END IF;
   IF EXISTS(SELECT 1 FROM public.hg_seat_queue WHERE game_id=p_game AND state IN ('waiting','offered','claiming'))
   THEN RAISE EXCEPTION 'WAITING_FIRST'; END IF;
   FOR q IN
     SELECT v.user_id,m.id AS member,v.checked_in_at,coalesce(pref.accessible,false) accessible
       FROM public.commander_home_rsvps v JOIN public.commander_home_members m ON m.group_id=g.group_id AND m.user_id=v.user_id
       LEFT JOIN public.hg_seat_preferences pref ON pref.group_id=g.group_id AND pref.user_id=v.user_id
       WHERE v.game_id=p_game AND v.response='yes' AND m.status='approved' AND m.banned_at IS NULL
         AND (p_action='draw_seats' OR m.id=(p_input->>'member')::uuid)
         AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations r
           WHERE r.seat_event_id=p_game AND r.user_id=v.user_id AND NOT r.is_guest AND r.status IN ('reserved','seated'))
       ORDER BY gen_random_uuid() FOR UPDATE OF v,m
   LOOP
     IF p_action='draw_seats' AND NOT coalesce((p_input->'members') @> to_jsonb(q.member),false)
     THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
     SELECT t.id,n,t.status INTO s FROM public.commander_home_game_tables t
       CROSS JOIN LATERAL generate_series(1,t.max_seats) n
       LEFT JOIN public.hg_game_seat_rules rule ON rule.game_id=t.game_id
       WHERE t.game_id=p_game AND (
         (p_action='draw_seats' AND t.status='open_for_rsvp')
         OR (p_action='seat_player' AND t.id=(p_input->>'table')::uuid AND n=(p_input->>'seat')::int
           AND t.status IN ('open_for_rsvp','running')))
       AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations r WHERE r.table_id=t.id
         AND r.seat_number=n AND r.status IN ('reserved','seated'))
       AND NOT EXISTS(SELECT 1 FROM public.commander_home_seats physical WHERE physical.table_id=t.id
         AND physical.seat_number=n AND physical.status<>'empty')
       ORDER BY (q.accessible=coalesce((rule.layouts->(t.id::text)->'accessible') @> to_jsonb(n),false)) DESC,
         gen_random_uuid() LIMIT 1 FOR UPDATE OF t;
     IF NOT FOUND THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
     source:=gen_random_uuid();
     IF s.status='running' THEN
       INSERT INTO public.hg_ticket(reservation,admission) VALUES(source,pg_current_xact_id());
     END IF;
     INSERT INTO public.commander_home_seat_reservations(id,table_id,seat_number,user_id,member_id,
       is_guest,claimed_by_user_id,status,seated_at,arrival_at)
       VALUES(source,s.id,s.n,q.user_id,q.member,false,uid,
         CASE WHEN s.status='running' THEN 'seated' ELSE 'reserved' END,
         CASE WHEN s.status='running' THEN now() END,
         CASE WHEN s.status='running' THEN coalesce(q.checked_in_at,now()) ELSE q.checked_in_at END);
     IF s.status='running' THEN
       INSERT INTO public.commander_home_seats(game_id,table_id,seat_number,user_id,player_name,status,seated_at,reservation_id)
         VALUES(p_game,s.id,s.n,q.user_id,left(public.fn_hg_caller_display_name(q.user_id),120),'seated',now(),source);
     END IF;
     UPDATE public.commander_home_rsvps SET seat_number=s.n,
       checked_in_at=CASE WHEN s.status='running' THEN coalesce(checked_in_at,now()) ELSE checked_in_at END,
       checked_in_by=CASE WHEN s.status='running' AND checked_in_at IS NULL THEN uid ELSE checked_in_by END
       WHERE game_id=p_game AND user_id=q.user_id AND response='yes';
     assigned:=assigned+1;
   END LOOP;
   IF assigned=0 OR (p_action='draw_seats' AND assigned IS DISTINCT FROM jsonb_array_length(p_input->'members'))
   THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
 ELSIF p_action='layout' THEN
   IF NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
   SELECT t.id,t.max_seats INTO s FROM public.commander_home_game_tables t WHERE t.id=(p_input->>'table')::uuid
      AND t.game_id=p_game AND t.status IN ('running','open_for_rsvp') FOR UPDATE;
   IF NOT FOUND OR coalesce(p_input->>'shape','') NOT IN ('oval','round','rectangle')
     OR coalesce((p_input->>'rotation')::int,0) NOT IN (0,90,180,270)
     OR coalesce((p_input->>'dealer')::int,0) NOT BETWEEN 0 AND s.max_seats
     OR jsonb_typeof(p_input->'accessible') IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_input->'accessible')>s.max_seats
     OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_input->'accessible') v
          WHERE jsonb_typeof(v)<>'number' OR (v::text)::int NOT BETWEEN 1 AND s.max_seats)
   THEN RAISE EXCEPTION 'INVALID_LAYOUT'; END IF;
   INSERT INTO public.hg_game_seat_rules(game_id,layouts)
     VALUES(p_game,jsonb_build_object(s.id::text,jsonb_build_object('shape',p_input->>'shape',
        'rotation',coalesce((p_input->>'rotation')::int,0),'dealer',nullif((p_input->>'dealer')::int,0),'accessible',p_input->'accessible')))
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
     IF s.status='seated' THEN
       IF g.format IS DISTINCT FROM 'cash' OR NOT EXISTS(
          SELECT 1 FROM public.commander_home_game_tables t
          WHERE t.game_id=p_game AND t.id=dest AND t.status='running' AND seat_no BETWEEN 1 AND t.max_seats FOR UPDATE)
         OR EXISTS(SELECT 1 FROM public.commander_home_seats p
            WHERE p.table_id=dest AND p.seat_number=seat_no AND p.status<>'empty')
       THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
       UPDATE public.commander_home_seats SET table_id=dest, seat_number=seat_no WHERE game_id=p_game
         AND reservation_id=source AND table_id=s.table_id AND seat_number=s.seat_number AND status IN ('seated','away');
       IF NOT FOUND THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
       INSERT INTO public.hg_ticket(reservation,admission) VALUES(source,pg_current_xact_id())
         ON CONFLICT(reservation) DO UPDATE SET admission=excluded.admission;
     ELSIF NOT EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=p_game AND t.id=dest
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
 RETURN jsonb_build_object('ok',true,'assigned',assigned);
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
    -- Only a new host-admitted cash seat with an uncommitted private ticket
    -- created by hg_command in this transaction may materialize after start.
    IF TG_OP='INSERT' AND NEW.status='seated' AND NEW.claimed_by_user_id=auth.uid()
      AND NEW.seat_number BETWEEN 1 AND v_table.max_seats AND EXISTS(
        SELECT 1 FROM public.hg_ticket k JOIN public.commander_home_games e ON e.id=v_table.game_id
        JOIN public.commander_home_groups h ON h.id=e.group_id WHERE k.reservation=NEW.id
         AND k.admission=pg_current_xact_id() AND e.format='cash' AND auth.uid() IN (e.host_id,h.owner_id))
    THEN RETURN NEW; END IF;
    -- A host may move an already occupied cash seat only after a matching
    -- physical seat and private transaction ticket are written together.
    IF TG_OP='UPDATE' AND OLD.status='seated' AND NEW.status='seated' AND OLD.id=NEW.id
      AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id AND NEW.seat_event_id=v_table.game_id
      AND NEW.seat_number BETWEEN 1 AND v_table.max_seats AND EXISTS(
        SELECT 1 FROM public.hg_ticket k JOIN public.commander_home_games e ON e.id=v_table.game_id
        JOIN public.commander_home_groups h ON h.id=e.group_id
        JOIN public.commander_home_seats p ON p.reservation_id=k.reservation AND p.game_id=e.id
        WHERE k.reservation=NEW.id AND k.admission=pg_current_xact_id()
          AND p.table_id=NEW.table_id AND p.seat_number=NEW.seat_number AND p.status IN ('seated','away')
          AND e.format='cash' AND auth.uid() IN (e.host_id,h.owner_id))
    THEN RETURN NEW; END IF;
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
    'allocation',coalesce((SELECT allocation FROM public.hg_game_seat_rules WHERE game_id=g.id),'fifo'),
    'rolling',coalesce((SELECT rolling FROM public.hg_game_seat_rules WHERE game_id=g.id),false),
    'transfers',coalesce((SELECT transfers FROM public.hg_game_seat_rules WHERE game_id=g.id),true),
    'unassigned',CASE WHEN g.host AND g.format='cash' THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object('member',m.id,'name',public.fn_hg_caller_display_name(v.user_id),
        'here',v.checked_in_at IS NOT NULL) ORDER BY v.responded_at,m.id),'[]'::jsonb)
      FROM public.commander_home_rsvps v JOIN public.commander_home_members m ON m.group_id=p_group_id AND m.user_id=v.user_id
      WHERE v.game_id=g.id AND v.response='yes' AND m.status='approved' AND m.banned_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations r WHERE
          r.seat_event_id=g.id AND r.user_id=v.user_id AND NOT r.is_guest AND r.status IN ('reserved','seated'))) END,
    'roster',CASE WHEN g.host AND g.allow_guests AND g.guest_limit>0 AND g.format='cash' THEN (
      SELECT coalesce(jsonb_agg(jsonb_build_object('member',m.id,'name',coalesce(m.display_name,'Guest')) ORDER BY m.display_name,m.id),'[]'::jsonb)
      FROM public.commander_home_members m WHERE m.group_id=p_group_id AND m.status='approved'
        AND m.user_id IS NULL AND m.is_roster_only AND m.banned_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=g.id AND s.member_id=m.id AND s.status IN ('reserved','seated'))
    ) END,
    'exchange',CASE WHEN member_ok THEN (SELECT jsonb_build_object('id',z.id,'incoming',dst.user_id=viewer,
      'expires',z.created_at+interval '10 minutes','seat',CASE WHEN dst.user_id=viewer THEN z.old_seat ELSE z.new_seat END,
      'table',CASE WHEN dst.user_id=viewer THEN z.old_table ELSE z.new_table END)
      FROM public.hg_exchange z JOIN public.commander_home_seat_reservations src ON src.id=z.initiator
      JOIN public.commander_home_seat_reservations dst ON dst.id=z.recipient
      WHERE z.game_id=g.id AND viewer IN (src.user_id,dst.user_id) AND z.state='pending' AND z.created_at>now()-interval '10 minutes'
        AND src.status='reserved' AND dst.status='reserved' AND src.table_id=z.old_table AND dst.table_id=z.new_table
        AND src.seat_number=z.old_seat AND dst.seat_number=z.new_seat ORDER BY z.created_at DESC LIMIT 1) END,
    'nextNumber',coalesce(g.max_table,0)+1,
    'waiting',(SELECT count(*) FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state='waiting'),
    'interested',(SELECT count(*) FROM public.hg_second_table x WHERE x.game_id=g.id),
    'interest',EXISTS(SELECT 1 FROM public.hg_second_table x WHERE x.game_id=g.id AND x.user_id=viewer),
    'response', (SELECT response FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.user_id=viewer),
    'coming',(SELECT count(*) FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.response='yes'),
    'myQueue',CASE WHEN member_ok THEN (SELECT jsonb_build_object(
      'state',q.state,'offer',q.offer_id,'until',q.offered_until,'seat',q.seat_number,
      'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),
      'ready',q.ready_at IS NOT NULL,'position',(SELECT count(*) FROM public.hg_seat_queue a WHERE a.game_id=g.id AND a.state='waiting'
                     AND (a.joined_at,a.id)<=(q.joined_at,q.id)))
      FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.user_id=viewer AND q.state IN ('waiting','offered','expired')) END,
    'queue',CASE WHEN g.host THEN (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',q.id,'offer',q.offer_id,'ready',q.ready_at IS NOT NULL,'approved',q.approved_at IS NOT NULL,'joined',q.joined_at,
      'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),'name',public.fn_hg_caller_display_name(q.user_id),'state',q.state,'until',q.offered_until,
      'seat',q.seat_number) ORDER BY q.joined_at,q.id),'[]'::jsonb)
      FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state IN ('waiting','offered')) END,
    'tables', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'number',t.table_number,'capacity',t.max_seats,'status',t.status,
      'layout',(SELECT layouts->(t.id::text) FROM public.hg_game_seat_rules WHERE game_id=g.id),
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
        'onWay',CASE WHEN member_ok AND r.status='reserved' AND coalesce(r.arrival_at,v.checked_in_at) IS NULL THEN k.eta IS NOT NULL END,
        'away',CASE WHEN member_ok THEN k.away_since END,
        'ticket',CASE WHEN member_ok AND (g.host OR r.user_id=viewer) THEN jsonb_build_object(
           'eta',k.eta,'relief',k.relief,'access',k.access_request,'deadline',CASE WHEN r.status='reserved'
             AND coalesce(r.arrival_at,v.checked_in_at,r.late_until) IS NULL THEN k.confirm_by END,
           'confirmed',k.confirmed,'guestName',CASE WHEN g.host AND r.is_guest THEN r.guest_name END) END,
        'manage',CASE WHEN g.host THEN r.id END,'guest',r.is_guest,
        'friend',CASE WHEN member_ok AND NOT r.is_guest THEN EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
           AND ((f.user_id=viewer AND f.friend_id=r.user_id) OR (f.friend_id=viewer AND f.user_id=r.user_id))) END,
        'mine',CASE WHEN r.user_id=viewer AND NOT r.is_guest THEN r.id END,
        'shared',CASE WHEN r.user_id=viewer THEN r.show_to_followers END
      ) ORDER BY r.seat_number),'[]'::jsonb) FROM public.commander_home_seat_reservations r
       LEFT JOIN public.hg_ticket k ON k.reservation=r.id
       LEFT JOIN public.commander_home_rsvps v ON v.game_id=g.id AND v.user_id=r.user_id AND NOT r.is_guest
       WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))
      ) ORDER BY t.table_number),'[]'::jsonb) FROM public.commander_home_game_tables t
      WHERE t.game_id=g.id AND t.status IN ('open_for_rsvp','running'))
    ) ORDER BY g.running DESC,g.scheduled_date,g.start_time,g.id),'[]'::jsonb) INTO events
    FROM (SELECT e.id,e.title,e.scheduled_date,e.start_time,e.max_players,e.allow_guests,e.guest_limit,e.format,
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
  RETURN jsonb_build_object('events',events,'canReserve',member_ok,'placement',(SELECT jsonb_build_object(
    'friends',near_friends,'accessible',accessible) FROM public.hg_seat_preferences WHERE group_id=p_group_id AND user_id=viewer),
    'preferred',(SELECT preferred FROM public.hg_seat_preferences WHERE group_id=p_group_id AND user_id=viewer));
END $function$;
CREATE OR REPLACE FUNCTION public.hg_my_nights(p_compact boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE viewer uuid:=auth.uid(); result jsonb;
BEGIN
 IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 WITH mine AS (
   SELECT e.id,e.group_id,e.title,coalesce(e.host_id,h.owner_id) AS host_id,e.scheduled_date,e.start_time,e.end_time,e.status,e.game_type,e.stakes,
     coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago') timezone,
     h.name,h.club_code,v.response AS my_rsvp,v.is_confirmed AS my_confirmed,
     v.checked_in_at IS NOT NULL AS arrived,q.state AS queue,q.offered_until AS deadline,
     e.status='completed' AS past
   FROM public.commander_home_groups h JOIN public.commander_home_games e ON e.group_id=h.id
   LEFT JOIN public.commander_home_rsvps v ON v.game_id=e.id AND v.user_id=viewer
   LEFT JOIN public.hg_seat_queue q ON q.game_id=e.id AND q.user_id=viewer AND (q.state='waiting' OR (q.state='offered' AND q.offered_until>now()))
   WHERE h.is_active AND (h.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m
     WHERE m.group_id=h.id AND m.user_id=viewer AND m.status='approved' AND m.banned_at IS NULL))
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=h.id AND m.user_id=viewer
       AND (m.status IN ('declined','banned') OR m.banned_at IS NOT NULL))
   AND (e.status='in_progress' OR (e.status IN ('scheduled','confirmed') AND
     e.scheduled_date>=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago'))::date)
     OR (NOT p_compact AND e.status='completed' AND (v.response='yes' OR v.checked_in_at IS NOT NULL)))
   AND (NOT p_compact OR v.response='yes' OR q.state='offered')
 ), ranked AS (
   SELECT mine.*,row_number() OVER (PARTITION BY past ORDER BY coalesce(queue='offered',false) DESC,
     (status='in_progress') DESC,CASE WHEN past THEN scheduled_date END DESC,
     (scheduled_date+start_time) AT TIME ZONE timezone,id) AS pos FROM mine
 )
 SELECT coalesce(jsonb_agg(to_jsonb(g)||jsonb_build_object(
   'commander_home_groups',jsonb_build_object('name',g.name,'timezone',g.timezone),
   'coming',(SELECT count(*) FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.response='yes'),
   'friends',CASE WHEN NOT g.past THEN (SELECT count(DISTINCT r.user_id)
     FROM public.commander_home_seat_reservations r JOIN public.commander_home_game_tables t ON t.id=r.table_id
     WHERE t.game_id=g.id AND t.status IN ('running','open_for_rsvp') AND r.status IN ('reserved','seated')
       AND NOT r.is_guest AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
           AND ((f.user_id=viewer AND f.friend_id=r.user_id) OR (f.friend_id=viewer AND f.user_id=r.user_id)))) END,
   'spot',(SELECT jsonb_build_object('table',t.table_number,'seat',r.seat_number,'status',r.status)
     FROM public.commander_home_seat_reservations r JOIN public.commander_home_game_tables t ON t.id=r.table_id
     WHERE t.game_id=g.id AND t.status IN ('running','open_for_rsvp') AND r.user_id=viewer
       AND NOT r.is_guest AND r.status IN ('reserved','seated') LIMIT 1),
   'playing',CASE WHEN NOT p_compact AND NOT g.past THEN (
     SELECT count(*) FROM public.commander_home_seat_reservations r JOIN public.commander_home_game_tables t ON t.id=r.table_id
       LEFT JOIN public.hg_ticket k ON k.reservation=r.id
     WHERE t.game_id=g.id AND t.status='running' AND r.status='seated' AND k.away_since IS NULL) END,
   'open',CASE WHEN NOT p_compact AND NOT g.past THEN (SELECT coalesce(sum(greatest(0,t.max_seats-
      (SELECT count(*) FROM public.commander_home_seat_reservations r WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))-
      (SELECT count(*) FROM public.hg_seat_queue q WHERE q.table_id=t.id AND q.state='offered'))),0)
     FROM public.commander_home_game_tables t WHERE t.game_id=g.id AND t.status='open_for_rsvp') END
 ) ORDER BY g.past,g.pos),'[]'::jsonb) INTO result FROM ranked g WHERE g.pos<=CASE WHEN p_compact THEN 1 WHEN g.past THEN 20 ELSE 100 END;
 RETURN jsonb_build_object('events',result,'rooms',CASE WHEN NOT p_compact THEN (
   SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'name',h.name,'code',CASE WHEN h.owner_id=viewer OR m.status='approved' THEN h.club_code END,
       'pending',CASE WHEN h.owner_id=viewer THEN false ELSE m.status='pending' END) ORDER BY h.name,h.id),'[]'::jsonb)
   FROM public.commander_home_groups h LEFT JOIN public.commander_home_members m ON m.group_id=h.id AND m.user_id=viewer
   WHERE h.is_active AND m.banned_at IS NULL AND coalesce(m.status,'') NOT IN ('banned','declined')
     AND (h.owner_id=viewer OR m.status IN ('approved','pending'))
 ) END);
END $function$;
DO $verify$
BEGIN
 IF has_function_privilege('anon','public.hg_lineup_action(uuid,text,jsonb)','execute')
 OR has_function_privilege('anon','public.hg_my_nights(boolean)','execute')
 OR has_function_privilege('anon','public.hg_board(uuid)','execute')
 OR NOT has_function_privilege('authenticated','public.hg_lineup_action(uuid,text,jsonb)','execute')
 OR position('draw_seats' IN pg_get_functiondef('public.hg_lineup_action(uuid,text,jsonb)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Floor access mismatch'; END IF;
END $verify$;
-- ROLLBACK: pin the new bodies and restore all four in one new migration.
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
--  ELSIF p_action='layout' THEN
--    IF NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
--    SELECT t.id,t.max_seats INTO s FROM public.commander_home_game_tables t WHERE t.id=(p_input->>'table')::uuid
--       AND t.game_id=p_game AND t.status IN ('running','open_for_rsvp') FOR UPDATE;
--    IF NOT FOUND OR coalesce(p_input->>'shape','') NOT IN ('oval','round','rectangle')
--      OR coalesce((p_input->>'dealer')::int,0) NOT BETWEEN 0 AND s.max_seats
--      OR jsonb_typeof(p_input->'accessible') IS DISTINCT FROM 'array'
--      OR jsonb_array_length(p_input->'accessible')>s.max_seats
--      OR EXISTS(SELECT 1 FROM jsonb_array_elements(p_input->'accessible') v
--           WHERE jsonb_typeof(v)<>'number' OR (v::text)::int NOT BETWEEN 1 AND s.max_seats)
--    THEN RAISE EXCEPTION 'INVALID_LAYOUT'; END IF;
--    INSERT INTO public.hg_game_seat_rules(game_id,layouts)
--      VALUES(p_game,jsonb_build_object(s.id::text,jsonb_build_object('shape',p_input->>'shape',
--         'dealer',nullif((p_input->>'dealer')::int,0),'accessible',p_input->'accessible')))
--      ON CONFLICT(game_id) DO UPDATE SET layouts=hg_game_seat_rules.layouts||excluded.layouts;
--  ELSIF p_action='placement' THEN
--    INSERT INTO public.hg_seat_preferences(group_id,user_id,near_friends,accessible)
--      VALUES(g.group_id,uid,coalesce((p_input->>'friends')::boolean,false),coalesce((p_input->>'accessible')::boolean,false))
--      ON CONFLICT(group_id,user_id) DO UPDATE SET near_friends=excluded.near_friends,accessible=excluded.accessible;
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
-- CREATE OR REPLACE FUNCTION public.fn_enforce_seat_reservation_deadline()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE
--   v_table  RECORD;
--   v_game   RECORD;
--   v_cutoff timestamptz;
--   v_must_gate boolean := false;
--   v_is_materialization boolean := false;
-- BEGIN
--   IF auth.uid() IS NULL THEN RETURN NEW; END IF;
--
--   IF TG_OP = 'INSERT' THEN
--     v_must_gate := true;
--   ELSIF TG_OP = 'UPDATE' THEN
--     -- Detect legitimate start_table materialization shape: reserved→seated
--     -- with no other field changes. This is ONLY produced by rpc_hg_start_table.
--     v_is_materialization := (
--       OLD.status = 'reserved'
--       AND NEW.status = 'seated'
--       AND OLD.table_id = NEW.table_id
--       AND OLD.seat_number = NEW.seat_number
--       AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id
--       AND OLD.is_guest = NEW.is_guest
--       AND OLD.claimed_by_user_id = NEW.claimed_by_user_id
--     );
--
--     IF NOT v_is_materialization THEN
--       -- Transition into an active state (other than the exempt one) → gate
--       IF NEW.status IN ('reserved','seated')
--          AND (OLD.status IS DISTINCT FROM NEW.status) THEN
--         v_must_gate := true;
--       END IF;
--       -- Seat-number change while active → gate (Dan's #6)
--       IF NEW.status IN ('reserved','seated')
--          AND NEW.seat_number IS DISTINCT FROM OLD.seat_number THEN
--         v_must_gate := true;
--       END IF;
--     END IF;
--   END IF;
--
--   IF NOT v_must_gate THEN
--     RETURN NEW;
--   END IF;
--
--   SELECT id, game_id, status, max_seats
--     INTO v_table
--     FROM public.commander_home_game_tables
--    WHERE id = NEW.table_id;
--   IF NOT FOUND THEN
--     RAISE EXCEPTION 'TABLE_NOT_FOUND' USING HINT = 'table_id does not exist';
--   END IF;
--
--   IF v_table.status = 'cancelled' THEN RAISE EXCEPTION 'TABLE_CANCELLED'; END IF;
--   IF v_table.status = 'ended'     THEN RAISE EXCEPTION 'TABLE_ENDED';     END IF;
--   IF v_table.status = 'running' THEN
--     -- Only a new host-admitted cash seat with an uncommitted private ticket
--     -- created by hg_command in this transaction may materialize after start.
--     IF TG_OP='INSERT' AND NEW.status='seated' AND NEW.claimed_by_user_id=auth.uid()
--       AND NEW.seat_number BETWEEN 1 AND v_table.max_seats AND EXISTS(
--         SELECT 1 FROM public.hg_ticket k JOIN public.commander_home_games e ON e.id=v_table.game_id
--         JOIN public.commander_home_groups h ON h.id=e.group_id WHERE k.reservation=NEW.id
--          AND k.admission=pg_current_xact_id() AND e.format='cash' AND auth.uid() IN (e.host_id,h.owner_id))
--     THEN RETURN NEW; END IF;
--     RAISE EXCEPTION 'TABLE_RUNNING'
--       USING HINT = 'once a table is running, seating is managed via Club Commander';
--   END IF;
--   IF v_table.status = 'draft' THEN
--     RAISE EXCEPTION 'TABLE_NOT_OPEN_FOR_RSVP'
--       USING HINT = 'host has not opened this table for RSVPs yet';
--   END IF;
--
--   IF NEW.seat_number > v_table.max_seats THEN
--     RAISE EXCEPTION 'SEAT_OUT_OF_BOUNDS'
--       USING HINT = format('seat %s exceeds table max_seats %s',
--                            NEW.seat_number, v_table.max_seats);
--   END IF;
--
--   SELECT id, status, rsvps_closed, rsvp_closes_at,
--          scheduled_date, start_time, cancelled_at, timezone, group_id
--     INTO v_game
--     FROM public.commander_home_games
--    WHERE id = v_table.game_id;
--   IF NOT FOUND THEN RETURN NEW; END IF;
--
--   IF v_game.cancelled_at IS NOT NULL OR v_game.status = 'cancelled' THEN
--     RAISE EXCEPTION 'GAME_CANCELLED';
--   END IF;
--   IF v_game.rsvps_closed = true THEN
--     RAISE EXCEPTION 'RSVPS_CLOSED'
--       USING HINT = 'host has closed RSVPs for this game';
--   END IF;
--   IF v_game.rsvp_closes_at IS NOT NULL AND v_game.rsvp_closes_at < now() THEN
--     RAISE EXCEPTION 'RSVP_DEADLINE_PASSED'
--       USING HINT = 'RSVP deadline was ' || v_game.rsvp_closes_at::text;
--   END IF;
--
--   IF v_game.scheduled_date IS NOT NULL AND v_game.start_time IS NOT NULL THEN
--     v_cutoff := (v_game.scheduled_date + v_game.start_time) AT TIME ZONE coalesce(nullif(v_game.timezone,''),
--         (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=v_game.group_id),
--         'America/Chicago');
--     -- Before the host starts this table a late arrival window or a
--     -- current exclusive seat offer may continue past its advertised start.
--     IF EXISTS(SELECT 1 FROM public.hg_game_seat_rules r WHERE r.game_id=v_table.game_id
--               AND r.arrival_minutes IS NOT NULL AND v_cutoff+make_interval(mins=>r.arrival_minutes)>now())
--        OR EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=v_table.game_id AND q.user_id=NEW.user_id
--           AND q.state='claiming' AND q.table_id=NEW.table_id AND q.seat_number=NEW.seat_number AND q.offered_until>now())
--     THEN RETURN NEW; END IF;
--     IF v_cutoff < now() THEN
--       RAISE EXCEPTION 'GAME_START_TIME_PASSED'
--         USING HINT = 'game started at ' || v_cutoff::text
--                   || '; live seating is owned by Club Commander after start';
--     END IF;
--   END IF;
--
--   RETURN NEW;
-- END
-- $function$;
-- CREATE OR REPLACE FUNCTION public.hg_board(p_group_id uuid)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  STABLE SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE viewer uuid:=auth.uid(); member_ok boolean; listed boolean; events jsonb;
-- BEGIN
--   IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
--   SELECT h.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE
--       m.group_id=h.id AND m.user_id=viewer AND m.status='approved'), NOT h.is_private
--   INTO member_ok,listed FROM public.commander_home_groups h WHERE h.id=p_group_id AND h.is_active
--     AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE
--       m.group_id=h.id AND m.user_id=viewer AND m.status IN ('banned','declined'));
--   IF NOT FOUND THEN RETURN NULL; END IF;
--   IF member_ok IS NOT TRUE AND NOT (listed IS TRUE AND EXISTS(
--     SELECT 1 FROM public.social_pages s JOIN public.social_page_followers f ON f.page_id=s.id
--     WHERE s.linked_entity_type='home_group' AND s.linked_entity_id=p_group_id::text
--       AND s.is_public IS TRUE AND f.user_id=viewer AND f.status='approved'
--   )) THEN RETURN NULL; END IF;
--   SELECT coalesce(jsonb_agg(jsonb_build_object(
--     'id', g.id, 'title', g.title, 'date',g.scheduled_date, 'time',g.start_time,
--     'host',g.host,'closed',g.closed,'capacity',g.max_players,'starts',g.starts,'arrivalMinutes',g.grace,
--     'offerMinutes',coalesce((SELECT offer_minutes FROM public.hg_game_seat_rules WHERE game_id=g.id),10),
--     'paused',coalesce((SELECT paused FROM public.hg_game_seat_rules WHERE game_id=g.id),false),
--     'allocation',coalesce((SELECT allocation FROM public.hg_game_seat_rules WHERE game_id=g.id),'fifo'),
--     'rolling',coalesce((SELECT rolling FROM public.hg_game_seat_rules WHERE game_id=g.id),false),
--     'transfers',coalesce((SELECT transfers FROM public.hg_game_seat_rules WHERE game_id=g.id),true),
--     'roster',CASE WHEN g.host AND g.allow_guests AND g.guest_limit>0 AND g.format='cash' THEN (
--       SELECT coalesce(jsonb_agg(jsonb_build_object('member',m.id,'name',coalesce(m.display_name,'Guest')) ORDER BY m.display_name,m.id),'[]'::jsonb)
--       FROM public.commander_home_members m WHERE m.group_id=p_group_id AND m.status='approved'
--         AND m.user_id IS NULL AND m.is_roster_only AND m.banned_at IS NULL
--         AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=g.id AND s.member_id=m.id AND s.status IN ('reserved','seated'))
--     ) END,
--     'exchange',CASE WHEN member_ok THEN (SELECT jsonb_build_object('id',z.id,'incoming',dst.user_id=viewer,
--       'expires',z.created_at+interval '10 minutes','seat',CASE WHEN dst.user_id=viewer THEN z.old_seat ELSE z.new_seat END,
--       'table',CASE WHEN dst.user_id=viewer THEN z.old_table ELSE z.new_table END)
--       FROM public.hg_exchange z JOIN public.commander_home_seat_reservations src ON src.id=z.initiator
--       JOIN public.commander_home_seat_reservations dst ON dst.id=z.recipient
--       WHERE z.game_id=g.id AND viewer IN (src.user_id,dst.user_id) AND z.state='pending' AND z.created_at>now()-interval '10 minutes'
--         AND src.status='reserved' AND dst.status='reserved' AND src.table_id=z.old_table AND dst.table_id=z.new_table
--         AND src.seat_number=z.old_seat AND dst.seat_number=z.new_seat ORDER BY z.created_at DESC LIMIT 1) END,
--     'nextNumber',coalesce(g.max_table,0)+1,
--     'waiting',(SELECT count(*) FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state='waiting'),
--     'interested',(SELECT count(*) FROM public.hg_second_table x WHERE x.game_id=g.id),
--     'interest',EXISTS(SELECT 1 FROM public.hg_second_table x WHERE x.game_id=g.id AND x.user_id=viewer),
--     'response', (SELECT response FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.user_id=viewer),
--     'coming',(SELECT count(*) FROM public.commander_home_rsvps v WHERE v.game_id=g.id AND v.response='yes'),
--     'myQueue',CASE WHEN member_ok THEN (SELECT jsonb_build_object(
--       'state',q.state,'offer',q.offer_id,'until',q.offered_until,'seat',q.seat_number,
--       'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),
--       'ready',q.ready_at IS NOT NULL,'position',(SELECT count(*) FROM public.hg_seat_queue a WHERE a.game_id=g.id AND a.state='waiting'
--                      AND (a.joined_at,a.id)<=(q.joined_at,q.id)))
--       FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.user_id=viewer AND q.state IN ('waiting','offered','expired')) END,
--     'queue',CASE WHEN g.host THEN (SELECT coalesce(jsonb_agg(jsonb_build_object(
--       'id',q.id,'offer',q.offer_id,'ready',q.ready_at IS NOT NULL,'approved',q.approved_at IS NOT NULL,'joined',q.joined_at,
--       'table',(SELECT table_number FROM public.commander_home_game_tables WHERE id=q.table_id),'name',public.fn_hg_caller_display_name(q.user_id),'state',q.state,'until',q.offered_until,
--       'seat',q.seat_number) ORDER BY q.joined_at,q.id),'[]'::jsonb)
--       FROM public.hg_seat_queue q WHERE q.game_id=g.id AND q.state IN ('waiting','offered')) END,
--     'tables', (SELECT coalesce(jsonb_agg(jsonb_build_object(
--       'number',t.table_number,'capacity',t.max_seats,'status',t.status,
--       'layout',(SELECT layouts->(t.id::text) FROM public.hg_game_seat_rules WHERE game_id=g.id),
--       'id',CASE WHEN member_ok THEN t.id END,'gameType',t.game_type,'stakes',t.stakes,
--       'offers',(SELECT coalesce(jsonb_agg(q.seat_number),'[]'::jsonb) FROM public.hg_seat_queue q
--          WHERE q.table_id=t.id AND q.state='offered'),
--       'seats',(SELECT coalesce(jsonb_agg(jsonb_build_object(
--         'seat',r.seat_number,'status',r.status,
--         'name',CASE WHEN member_ok OR r.show_to_followers THEN
--           CASE WHEN r.is_guest THEN 'Guest' ELSE public.fn_hg_caller_display_name(r.user_id) END END,
--         'avatar',CASE WHEN member_ok AND NOT r.is_guest THEN
--            (SELECT avatar_url FROM public.profiles WHERE id=r.user_id) END,
--         'arrival',CASE WHEN member_ok THEN coalesce(r.arrival_at,v.checked_in_at) END,
--         'late',CASE WHEN member_ok AND r.late_until>now() THEN r.late_until END,
--         'expires',CASE WHEN (g.host OR r.user_id=viewer) AND g.grace IS NOT NULL AND r.status='reserved' AND
--           coalesce(r.arrival_at,v.checked_in_at) IS NULL THEN greatest(r.late_until,greatest(g.starts,r.claimed_at)+make_interval(mins=>g.grace)) END,
--         'away',CASE WHEN member_ok THEN k.away_since END,
--         'ticket',CASE WHEN member_ok AND (g.host OR r.user_id=viewer) THEN jsonb_build_object(
--            'eta',k.eta,'relief',k.relief,'access',k.access_request,'deadline',CASE WHEN r.status='reserved'
--              AND coalesce(r.arrival_at,v.checked_in_at,r.late_until) IS NULL THEN k.confirm_by END,
--            'confirmed',k.confirmed,'guestName',CASE WHEN g.host AND r.is_guest THEN r.guest_name END) END,
--         'manage',CASE WHEN g.host THEN r.id END,'guest',r.is_guest,
--         'friend',CASE WHEN member_ok AND NOT r.is_guest THEN EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
--            AND ((f.user_id=viewer AND f.friend_id=r.user_id) OR (f.friend_id=viewer AND f.user_id=r.user_id))) END,
--         'mine',CASE WHEN r.user_id=viewer AND NOT r.is_guest THEN r.id END,
--         'shared',CASE WHEN r.user_id=viewer THEN r.show_to_followers END
--       ) ORDER BY r.seat_number),'[]'::jsonb) FROM public.commander_home_seat_reservations r
--        LEFT JOIN public.hg_ticket k ON k.reservation=r.id
--        LEFT JOIN public.commander_home_rsvps v ON v.game_id=g.id AND v.user_id=r.user_id AND NOT r.is_guest
--        WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))
--       ) ORDER BY t.table_number),'[]'::jsonb) FROM public.commander_home_game_tables t
--       WHERE t.game_id=g.id AND t.status IN ('open_for_rsvp','running'))
--     ) ORDER BY g.running DESC,g.scheduled_date,g.start_time,g.id),'[]'::jsonb) INTO events
--     FROM (SELECT e.id,e.title,e.scheduled_date,e.start_time,e.max_players,e.allow_guests,e.guest_limit,e.format,
--       (e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),
--         (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
--         'America/Chicago') AS starts,
--       member_ok AND (e.host_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_groups h
--        WHERE h.id=e.group_id AND h.owner_id=viewer)) AS host,
--       e.rsvps_closed IS TRUE OR coalesce(e.rsvp_closes_at<=now(),false) AS closed,
--       (SELECT max(table_number) FROM public.commander_home_game_tables t WHERE t.game_id=e.id) max_table,
--       (SELECT arrival_minutes FROM public.hg_game_seat_rules h WHERE h.game_id=e.id) grace,
--       EXISTS(
--       SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'
--     ) running FROM public.commander_home_games e WHERE e.group_id=p_group_id
--       AND e.status IN ('scheduled','confirmed','in_progress')
--       AND (e.scheduled_date>=current_date-1 OR e.status='in_progress' OR EXISTS(
--         SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.status='running'))
--       ORDER BY running DESC,e.scheduled_date,e.start_time,e.id LIMIT 20) g;
--   RETURN jsonb_build_object('events',events,'canReserve',member_ok,'placement',(SELECT jsonb_build_object(
--     'friends',near_friends,'accessible',accessible) FROM public.hg_seat_preferences WHERE group_id=p_group_id AND user_id=viewer),
--     'preferred',(SELECT preferred FROM public.hg_seat_preferences WHERE group_id=p_group_id AND user_id=viewer));
-- END $function$;
-- CREATE OR REPLACE FUNCTION public.hg_my_nights(p_compact boolean DEFAULT false)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  STABLE SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE viewer uuid:=auth.uid(); result jsonb;
-- BEGIN
--  IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
--  WITH mine AS (
--    SELECT e.id,e.group_id,e.title,e.scheduled_date,e.start_time,e.end_time,e.status,e.game_type,e.stakes,
--      coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago') timezone,
--      h.name,h.club_code,v.response AS my_rsvp,v.is_confirmed AS my_confirmed,
--      v.checked_in_at IS NOT NULL AS arrived,q.state AS queue,q.offered_until AS deadline,
--      e.status='completed' AS past
--    FROM public.commander_home_groups h JOIN public.commander_home_games e ON e.group_id=h.id
--    LEFT JOIN public.commander_home_rsvps v ON v.game_id=e.id AND v.user_id=viewer
--    LEFT JOIN public.hg_seat_queue q ON q.game_id=e.id AND q.user_id=viewer AND (q.state='waiting' OR (q.state='offered' AND q.offered_until>now()))
--    WHERE h.is_active AND (h.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m
--      WHERE m.group_id=h.id AND m.user_id=viewer AND m.status='approved' AND m.banned_at IS NULL))
--    AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=h.id AND m.user_id=viewer
--        AND (m.status IN ('declined','banned') OR m.banned_at IS NOT NULL))
--    AND (e.status='in_progress' OR (e.status IN ('scheduled','confirmed') AND
--      e.scheduled_date>=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(h.timezone,''),'America/Chicago'))::date)
--      OR (NOT p_compact AND e.status='completed' AND (v.response='yes' OR v.checked_in_at IS NOT NULL)))
--    AND (NOT p_compact OR v.response='yes' OR q.state='offered')
--  ), ranked AS (
--    SELECT mine.*,row_number() OVER (PARTITION BY past ORDER BY coalesce(queue='offered',false) DESC,
--      (status='in_progress') DESC,CASE WHEN past THEN scheduled_date END DESC,
--      (scheduled_date+start_time) AT TIME ZONE timezone,id) AS pos FROM mine
--  )
--  SELECT coalesce(jsonb_agg(to_jsonb(g)||jsonb_build_object(
--    'commander_home_groups',jsonb_build_object('name',g.name,'timezone',g.timezone),
--    'friends',CASE WHEN NOT p_compact AND NOT g.past THEN (SELECT count(DISTINCT r.user_id)
--      FROM public.commander_home_seat_reservations r JOIN public.commander_home_game_tables t ON t.id=r.table_id
--      WHERE t.game_id=g.id AND t.status IN ('running','open_for_rsvp') AND r.status IN ('reserved','seated')
--        AND NOT r.is_guest AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
--            AND ((f.user_id=viewer AND f.friend_id=r.user_id) OR (f.friend_id=viewer AND f.user_id=r.user_id)))) END,
--    'spot',(SELECT jsonb_build_object('table',t.table_number,'seat',r.seat_number,'status',r.status)
--      FROM public.commander_home_seat_reservations r JOIN public.commander_home_game_tables t ON t.id=r.table_id
--      WHERE t.game_id=g.id AND t.status IN ('running','open_for_rsvp') AND r.user_id=viewer
--        AND NOT r.is_guest AND r.status IN ('reserved','seated') LIMIT 1),
--    'playing',CASE WHEN NOT p_compact AND NOT g.past THEN (
--      SELECT count(*) FROM public.commander_home_seat_reservations r JOIN public.commander_home_game_tables t ON t.id=r.table_id
--        LEFT JOIN public.hg_ticket k ON k.reservation=r.id
--      WHERE t.game_id=g.id AND t.status='running' AND r.status='seated' AND k.away_since IS NULL) END,
--    'open',CASE WHEN NOT p_compact AND NOT g.past THEN (SELECT coalesce(sum(greatest(0,t.max_seats-
--       (SELECT count(*) FROM public.commander_home_seat_reservations r WHERE r.table_id=t.id AND r.status IN ('reserved','seated'))-
--       (SELECT count(*) FROM public.hg_seat_queue q WHERE q.table_id=t.id AND q.state='offered'))),0)
--      FROM public.commander_home_game_tables t WHERE t.game_id=g.id AND t.status='open_for_rsvp') END
--  ) ORDER BY g.past,g.pos),'[]'::jsonb) INTO result FROM ranked g WHERE g.pos<=CASE WHEN p_compact THEN 1 WHEN g.past THEN 20 ELSE 100 END;
--  RETURN jsonb_build_object('events',result,'rooms',CASE WHEN NOT p_compact THEN (
--    SELECT coalesce(jsonb_agg(jsonb_build_object('id',h.id,'name',h.name,
--        'pending',CASE WHEN h.owner_id=viewer THEN false ELSE m.status='pending' END) ORDER BY h.name,h.id),'[]'::jsonb)
--    FROM public.commander_home_groups h LEFT JOIN public.commander_home_members m ON m.group_id=h.id AND m.user_id=viewer
--    WHERE h.is_active AND m.banned_at IS NULL AND coalesce(m.status,'') NOT IN ('banned','declined')
--      AND (h.owner_id=viewer OR m.status IN ('approved','pending'))
--  ) END);
-- END $function$;
COMMIT;
