-- Tier 3. One queue per cash event, serialized on the event row. No public
-- reads or writes. The signed-in projection controls every disclosure.
BEGIN;
SET LOCAL lock_timeout='3s';

CREATE TABLE public.hg_seat_queue (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  joined_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  state text NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','offered','claiming','expired','declined','claimed','cancelled')),
  offer_id uuid,
  offered_until timestamptz,
  table_id uuid,
  seat_number integer,
  UNIQUE(game_id,user_id),
  FOREIGN KEY(game_id,user_id) REFERENCES public.commander_home_rsvps(game_id,user_id) ON DELETE CASCADE,
  CHECK(state<>'offered' OR (offer_id IS NOT NULL AND offered_until IS NOT NULL AND table_id IS NOT NULL AND seat_number BETWEEN 1 AND 10))
);
CREATE INDEX hg_seat_queue_order ON public.hg_seat_queue(game_id,state,joined_at,id);
CREATE INDEX hg_seat_queue_user ON public.hg_seat_queue(user_id);
CREATE INDEX hg_offer_expiry ON public.hg_seat_queue(offered_until) WHERE state='offered';
CREATE UNIQUE INDEX hg_only_offer ON public.hg_seat_queue(table_id,seat_number) WHERE state='offered';
CREATE TABLE public.hg_game_seat_rules (
  game_id uuid PRIMARY KEY REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
  offer_minutes integer NOT NULL DEFAULT 10 CHECK(offer_minutes BETWEEN 1 AND 60),
  arrival_minutes integer CHECK(arrival_minutes BETWEEN 5 AND 180),
  paused boolean NOT NULL DEFAULT false
);
CREATE TABLE public.hg_seat_preferences (
  group_id uuid NOT NULL REFERENCES public.commander_home_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  preferred integer CHECK(preferred BETWEEN 1 AND 10),
  PRIMARY KEY(group_id,user_id)
);
CREATE INDEX hg_preferences_user ON public.hg_seat_preferences(user_id);
CREATE TABLE public.hg_second_table (
  game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  PRIMARY KEY(game_id,user_id)
);
CREATE INDEX hg_second_table_user ON public.hg_second_table(user_id);
ALTER TABLE public.hg_seat_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_game_seat_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_seat_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_second_table ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.hg_seat_queue, public.hg_game_seat_rules, public.hg_seat_preferences, public.hg_second_table FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON public.hg_seat_queue, public.hg_game_seat_rules, public.hg_seat_preferences, public.hg_second_table TO service_role;
ALTER TABLE public.commander_home_seat_reservations ADD COLUMN late_until timestamptz, ADD COLUMN arrival_at timestamptz;
CREATE TRIGGER hg_queue_changed AFTER INSERT OR UPDATE OR DELETE ON public.hg_seat_queue
FOR EACH ROW EXECUTE FUNCTION public.hg_seats_changed();
CREATE TRIGGER hg_rules_changed AFTER INSERT OR UPDATE OR DELETE ON public.hg_game_seat_rules
FOR EACH ROW EXECUTE FUNCTION public.hg_seats_changed();
CREATE TRIGGER hg_second_table_changed AFTER INSERT OR DELETE ON public.hg_second_table
FOR EACH ROW EXECUTE FUNCTION public.hg_seats_changed();

-- Hold capacity as well as the exact seat. An RSVP without a number already
-- occupies its party's capacity. It may still wait for a numbered position.
CREATE FUNCTION public.hg_refresh_offers(p_game uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE g record; q record; slot record; room integer; now_at timestamptz;
BEGIN
 SELECT e.*,h.owner_id,h.is_active,coalesce(r.offer_minutes,10) mins,coalesce(r.paused,false) paused
 INTO g FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id=e.group_id
 LEFT JOIN public.hg_game_seat_rules r ON r.game_id=e.id WHERE e.id=p_game FOR UPDATE OF e;
 IF NOT FOUND THEN RETURN; END IF;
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
   AND t.status='open_for_rsvp' AND t.max_seats>=x.seat_number);
 IF g.paused THEN RETURN; END IF;
 SELECT coalesce(g.max_players,100)
   - coalesce((SELECT sum(1+coalesce(v.bringing_guests,0)) FROM public.commander_home_rsvps v
      WHERE v.game_id=p_game AND v.response='yes'),0)
   - coalesce((SELECT sum(1+coalesce(v.bringing_guests,0)) FROM public.hg_seat_queue x
      LEFT JOIN public.commander_home_rsvps v ON v.game_id=x.game_id AND v.user_id=x.user_id
      WHERE x.game_id=p_game AND x.state='offered' AND v.response IS DISTINCT FROM 'yes'),0)
 INTO room;
 FOR q IN
   SELECT x.id,x.user_id,p.preferred,CASE WHEN v.response='yes' THEN 0 ELSE 1+coalesce(v.bringing_guests,0) END needed
   FROM public.hg_seat_queue x
   LEFT JOIN public.hg_seat_preferences p ON p.group_id=g.group_id AND p.user_id=x.user_id
   LEFT JOIN public.commander_home_rsvps v ON v.game_id=x.game_id AND v.user_id=x.user_id
   WHERE x.game_id=p_game AND x.state='waiting' AND NOT EXISTS(
     SELECT 1 FROM public.commander_home_seat_reservations s WHERE s.seat_event_id=p_game
       AND s.user_id=x.user_id AND NOT s.is_guest AND s.status IN ('reserved','seated'))
   ORDER BY x.joined_at,x.id FOR UPDATE OF x
 LOOP
   IF q.needed>room THEN CONTINUE; END IF;
   SELECT t.id,n INTO slot FROM public.commander_home_game_tables t
   CROSS JOIN LATERAL generate_series(1,t.max_seats) n
   WHERE t.game_id=p_game AND t.status='open_for_rsvp'
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_seat_reservations s
      WHERE s.table_id=t.id AND s.seat_number=n AND s.status IN ('reserved','seated'))
   AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue x WHERE x.table_id=t.id AND x.seat_number=n AND x.state IN ('offered','claiming'))
   ORDER BY (n=q.preferred) DESC NULLS LAST,t.table_number,n LIMIT 1;
   IF NOT FOUND THEN EXIT; END IF;
   UPDATE public.hg_seat_queue SET state='offered',offer_id=gen_random_uuid(),
     offered_until=least(now_at+make_interval(mins=>g.mins),g.rsvp_closes_at),
     table_id=slot.id,seat_number=slot.n WHERE id=q.id;
   room:=room-q.needed;
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.hg_refresh_offers(uuid) FROM PUBLIC,anon,authenticated,service_role;

-- Preferences belong to the membership, not the global profile. Owners
-- need no membership row. Room deletion cascades through the group/event.
CREATE FUNCTION public.hg_forget_seat_preferences() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 IF OLD.user_id IS NOT NULL AND (TG_OP='DELETE' OR NEW.status IS DISTINCT FROM 'approved') THEN
   DELETE FROM public.hg_seat_preferences WHERE group_id=OLD.group_id AND user_id=OLD.user_id;
   DELETE FROM public.hg_second_table x USING public.commander_home_games g
     WHERE x.game_id=g.id AND g.group_id=OLD.group_id AND x.user_id=OLD.user_id;
   UPDATE public.hg_seat_queue q SET state='cancelled' FROM public.commander_home_games g
     WHERE q.game_id=g.id AND g.group_id=OLD.group_id AND q.user_id=OLD.user_id AND q.state IN ('waiting','offered');
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.hg_forget_seat_preferences() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_forget_seat_preferences AFTER UPDATE OF status OR DELETE ON public.commander_home_members
 FOR EACH ROW EXECUTE FUNCTION public.hg_forget_seat_preferences();

-- Prevent direct client writes of check-in/ETA metadata. These columns are
-- populated through the owner-checked action, even on legacy REST clients.
CREATE FUNCTION public.hg_protect_attendance() RETURNS trigger
LANGUAGE plpgsql SET search_path=public,extensions AS $$
BEGIN
 IF current_user IN ('anon','authenticated') AND
    ((TG_OP='INSERT' AND (NEW.arrival_at IS NOT NULL OR NEW.late_until IS NOT NULL))
      OR (TG_OP='UPDATE' AND (NEW.arrival_at IS DISTINCT FROM OLD.arrival_at OR NEW.late_until IS DISTINCT FROM OLD.late_until)))
 THEN RAISE EXCEPTION 'SYSTEM_ONLY_FIELD'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hg_protect_attendance() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_protect_attendance BEFORE INSERT OR UPDATE ON public.commander_home_seat_reservations
 FOR EACH ROW EXECUTE FUNCTION public.hg_protect_attendance();

CREATE FUNCTION public.hg_guard_offer() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 IF NEW.status NOT IN ('reserved','seated') OR (TG_OP='UPDATE' AND OLD.status IN ('reserved','seated')
   AND NEW.seat_number=OLD.seat_number AND NEW.table_id=OLD.table_id) THEN RETURN NEW; END IF;
 -- hg_event_seat runs first, deriving seat_event_id and locking its event.
 IF EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=NEW.seat_event_id AND
    ((q.table_id=NEW.table_id AND q.seat_number=NEW.seat_number AND q.state='offered')
      OR (NOT NEW.is_guest AND q.user_id=NEW.user_id AND q.state IN ('waiting','offered'))))
 THEN RAISE EXCEPTION 'SEAT_OFFER_REQUIRED'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hg_guard_offer() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_guard_offer BEFORE INSERT OR UPDATE OF table_id,seat_number,status ON public.commander_home_seat_reservations
 FOR EACH ROW EXECUTE FUNCTION public.hg_guard_offer();

CREATE FUNCTION public.hg_hold_capacity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE occupied integer; held integer; capacity integer;
BEGIN
 IF NEW.response IS DISTINCT FROM 'yes' THEN RETURN NEW; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.hg_seat_queue WHERE game_id=NEW.game_id AND state IN ('waiting','offered')) THEN RETURN NEW; END IF;
 SELECT max_players INTO capacity FROM public.commander_home_games WHERE id=NEW.game_id FOR UPDATE;
 SELECT coalesce(sum(1+coalesce(v.bringing_guests,0)),0) INTO occupied FROM public.commander_home_rsvps v
 WHERE v.game_id=NEW.game_id AND v.user_id<>NEW.user_id AND v.response='yes';
 SELECT coalesce(sum(1+coalesce(v.bringing_guests,0)),0) INTO held FROM public.hg_seat_queue q
 LEFT JOIN public.commander_home_rsvps v ON v.game_id=q.game_id AND v.user_id=q.user_id
 WHERE q.game_id=NEW.game_id AND q.state='offered' AND v.response IS DISTINCT FROM 'yes' AND q.user_id<>NEW.user_id;
 IF occupied+held+1+coalesce(NEW.bringing_guests,0)>capacity
 OR (EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=NEW.game_id AND q.user_id=NEW.user_id AND q.state IN ('waiting','offered'))
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_rsvps v WHERE v.game_id=NEW.game_id AND v.user_id=NEW.user_id AND v.response='yes'))
 THEN NEW.response:='waitlist'; NEW.seat_number:=NULL; NEW.is_confirmed:=false; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hg_hold_capacity() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER trg_hg_hold_capacity BEFORE INSERT OR UPDATE OF response,bringing_guests ON public.commander_home_rsvps
 FOR EACH ROW EXECUTE FUNCTION public.hg_hold_capacity();

CREATE FUNCTION public.hg_queue_transition() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE eid uuid; person uuid;
BEGIN
 IF TG_TABLE_NAME='commander_home_rsvps' THEN
   eid:=coalesce(NEW.game_id,OLD.game_id);
   person:=coalesce(NEW.user_id,OLD.user_id);
   IF NOT EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.game_id=eid AND t.status IN ('open_for_rsvp','running')) THEN RETURN NULL; END IF;
   IF TG_OP='DELETE' OR NEW.response IN ('no','maybe') THEN
     UPDATE public.hg_seat_queue SET state='cancelled' WHERE game_id=eid AND user_id=person AND state IN ('waiting','offered');
   ELSIF NEW.response='waitlist' THEN
     INSERT INTO public.hg_seat_queue(game_id,user_id) VALUES(eid,person)
     ON CONFLICT(game_id,user_id) DO UPDATE SET state='waiting',joined_at=clock_timestamp(),offer_id=NULL,
        offered_until=NULL,table_id=NULL,seat_number=NULL WHERE hg_seat_queue.state NOT IN ('waiting','offered');
   END IF;
   PERFORM realtime.send('{}'::jsonb,'changed','hg-board-'||(SELECT group_id FROM public.commander_home_games WHERE id=eid)::text,false);
 ELSIF TG_TABLE_NAME='commander_home_seat_reservations' THEN
   eid:=coalesce(NEW.seat_event_id,OLD.seat_event_id);
   IF TG_OP='UPDATE' AND NEW.status=OLD.status AND NEW.seat_number=OLD.seat_number AND NEW.table_id=OLD.table_id THEN RETURN NULL; END IF;
 ELSIF TG_TABLE_NAME='commander_home_games' THEN
   eid:=NEW.id;
 ELSE
   eid:=coalesce(NEW.game_id,OLD.game_id);
 END IF;
 IF EXISTS(SELECT 1 FROM public.hg_seat_queue WHERE game_id=eid AND state IN ('waiting','offered')) THEN
   PERFORM public.hg_refresh_offers(eid);
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.hg_queue_transition() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_queue_transition AFTER INSERT OR UPDATE OF response,bringing_guests OR DELETE ON public.commander_home_rsvps
 FOR EACH ROW EXECUTE FUNCTION public.hg_queue_transition();
CREATE TRIGGER hg_queue_transition AFTER UPDATE OF status,seat_number,table_id OR DELETE ON public.commander_home_seat_reservations
 FOR EACH ROW EXECUTE FUNCTION public.hg_queue_transition();
CREATE TRIGGER hg_queue_transition AFTER INSERT OR UPDATE OF status,max_seats OR DELETE ON public.commander_home_game_tables
 FOR EACH ROW EXECUTE FUNCTION public.hg_queue_transition();
CREATE TRIGGER hg_queue_transition AFTER UPDATE OF max_players,status,rsvps_closed,rsvp_closes_at ON public.commander_home_games
 FOR EACH ROW EXECUTE FUNCTION public.hg_queue_transition();

-- A claim is an INSERT ... ON CONFLICT UPDATE. BEFORE INSERT must not
-- count this same user's current affirmative RSVP twice at a full event.
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.fn_hg_enforce_rsvp_capacity()'::regprocedure))
   IS DISTINCT FROM '6570fa7241324bfb54c926bac1575198' THEN RAISE EXCEPTION 'capacity preimage drift'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.fn_hg_enforce_rsvp_capacity()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_max_players integer;
  v_seats_taken integer;
  v_requested_seats integer;
BEGIN
  IF NEW.response <> 'yes' THEN RETURN NEW; END IF;

  SELECT max_players
    INTO v_max_players
    FROM public.commander_home_games
   WHERE id = NEW.game_id
   FOR UPDATE;

  IF NOT FOUND OR v_max_players IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    SELECT coalesce(sum(1 + greatest(coalesce(r.bringing_guests, 0), 0)), 0)::integer
      INTO v_seats_taken
      FROM public.commander_home_rsvps r
     WHERE r.game_id = NEW.game_id
       AND r.response = 'yes'
       AND r.id <> OLD.id;
  ELSE
    SELECT coalesce(sum(1 + greatest(coalesce(r.bringing_guests, 0), 0)), 0)::integer
      INTO v_seats_taken
      FROM public.commander_home_rsvps r
     WHERE r.game_id = NEW.game_id
       AND r.response = 'yes' AND r.user_id IS DISTINCT FROM NEW.user_id;
  END IF;

  v_requested_seats := 1 + greatest(coalesce(NEW.bringing_guests, 0), 0);
  IF v_seats_taken + v_requested_seats > v_max_players THEN
    NEW.response := 'waitlist';
    NEW.is_confirmed := false;
    NEW.seat_number := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

-- Make the current automatic and manual promotion paths offer, not silently
-- book, when this event is running a numbered queue.
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.promote_home_game_waitlist(uuid,uuid)'::regprocedure))
   IS DISTINCT FROM '233e2a69047b8898b66e2a3e78e26dfb' THEN RAISE EXCEPTION 'promotion preimage drift'; END IF;
 IF md5(pg_get_functiondef('public.fn_enforce_seat_reservation_deadline()'::regprocedure))
   IS DISTINCT FROM 'b85615d0f1c12968972d897f29b4309f' THEN RAISE EXCEPTION 'deadline preimage drift'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.promote_home_game_waitlist(p_game_id uuid, p_caller_user_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_game RECORD; v_group RECORD;
    v_seats_open int; v_promoted_ids uuid[] := ARRAY[]::uuid[];
    v_rsvp RECORD; v_is_trigger_call boolean; v_is_service_role boolean;
    v_uid uuid;
BEGIN
    v_is_trigger_call := (current_setting('app.hg_waitlist_auto_promote', true) = '1');
    v_is_service_role := (auth.role() = 'service_role');

    IF v_is_trigger_call OR v_is_service_role THEN NULL;
    ELSE
        IF p_caller_user_id IS NULL THEN
            RAISE EXCEPTION 'UNAUTHORIZED' USING HINT = 'promote_home_game_waitlist requires p_caller_user_id';
        END IF;
        IF auth.uid() IS NULL OR auth.uid() <> p_caller_user_id THEN
            RAISE EXCEPTION 'UNAUTHORIZED' USING HINT = 'auth.uid() must match p_caller_user_id';
        END IF;
    END IF;

    SELECT * INTO v_game FROM commander_home_games WHERE id = p_game_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'GAME_NOT_FOUND'; END IF;
    IF v_game.status NOT IN ('scheduled','confirmed') THEN RAISE EXCEPTION 'GAME_NOT_OPEN'; END IF;

    IF NOT v_is_trigger_call AND NOT v_is_service_role THEN
        SELECT * INTO v_group FROM commander_home_groups WHERE id = v_game.group_id;
        IF v_game.host_id <> p_caller_user_id
           AND v_group.owner_id <> p_caller_user_id
           AND NOT EXISTS (SELECT 1 FROM commander_home_members
                            WHERE group_id = v_game.group_id AND user_id = p_caller_user_id
                              AND role = 'admin' AND status = 'approved')
        THEN RAISE EXCEPTION 'NOT_AUTHORIZED'; END IF;
    END IF;

    IF EXISTS (SELECT 1 FROM public.hg_seat_queue WHERE game_id=p_game_id AND state IN ('waiting','offered')) THEN
        PERFORM public.hg_refresh_offers(p_game_id);
        RETURN jsonb_build_object('success',true,'promoted_count',0,'promoted_user_ids','[]'::jsonb,
          'offered_count',(SELECT count(*) FROM public.hg_seat_queue WHERE game_id=p_game_id AND state='offered'));
    END IF;
    v_seats_open := GREATEST(0,
        COALESCE(v_game.max_players, 9) - COALESCE(v_game.rsvp_yes, 0));
    IF v_seats_open = 0 THEN
        RETURN jsonb_build_object('success', true, 'promoted_count', 0, 'seats_full', true);
    END IF;

    FOR v_rsvp IN
        SELECT id, user_id FROM commander_home_rsvps
         WHERE game_id = p_game_id AND response = 'waitlist'
         ORDER BY responded_at LIMIT v_seats_open FOR UPDATE SKIP LOCKED
    LOOP
        UPDATE commander_home_rsvps
           SET response = 'yes', updated_at = NOW()
         WHERE id = v_rsvp.id;
        v_promoted_ids := array_append(v_promoted_ids, v_rsvp.user_id);
    END LOOP;

    IF array_length(v_promoted_ids, 1) > 0 THEN
      FOREACH v_uid IN ARRAY v_promoted_ids LOOP
        BEGIN
          PERFORM public.fn_emit_home_notification(
            p_user_id => v_uid, p_type => 'home_game_waitlist_promoted',
            p_title => 'You''re off the waitlist!',
            p_message => 'A seat opened up and you''re in for the game.',
            p_link => '/hub/home-games/' || p_game_id::text,
            p_data => jsonb_build_object('game_id', p_game_id, 'group_id', v_game.group_id),
            p_pref_column => NULL);
        EXCEPTION WHEN OTHERS THEN
          RAISE WARNING 'promote notify failed for user %: %', v_uid, SQLERRM;
        END;
      END LOOP;

      -- ★ NEW: audit log the promotion batch
      INSERT INTO public.commander_home_audit_log
        (group_id, actor_id, target_type, target_id, action, metadata)
      VALUES (
        v_game.group_id,
        COALESCE(p_caller_user_id,
                 CASE WHEN v_is_trigger_call THEN NULL
                      WHEN v_is_service_role THEN NULL
                      ELSE auth.uid() END),
        'game', p_game_id,
        CASE WHEN v_is_trigger_call THEN 'waitlist.auto_promoted'
             ELSE 'waitlist.promoted' END,
        jsonb_build_object(
          'promoted_count', array_length(v_promoted_ids, 1),
          'promoted_user_ids', v_promoted_ids));
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'promoted_count', COALESCE(array_length(v_promoted_ids, 1), 0),
        'promoted_user_ids', v_promoted_ids);
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_enforce_seat_reservation_deadline()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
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
         scheduled_date, start_time, cancelled_at, timezone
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
    v_cutoff := (v_game.scheduled_date + v_game.start_time) AT TIME ZONE coalesce(nullif(v_game.timezone,''),'America/Chicago');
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


-- A timed-out offer cannot later be promoted by the legacy RSVP flow.
-- Never clear an existing yes from someone waiting only for a seat number.
CREATE FUNCTION public.hg_expired_reply() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 UPDATE public.commander_home_rsvps SET response='no'
 WHERE game_id=NEW.game_id AND user_id=NEW.user_id AND response='waitlist';
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.hg_expired_reply() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_expired_reply AFTER UPDATE OF state ON public.hg_seat_queue
 FOR EACH ROW WHEN(NEW.state='expired' AND OLD.state='offered') EXECUTE FUNCTION public.hg_expired_reply();

-- The existing notification-dispatch minute slot calls this bounded, service-only
-- operation. Expiration is checked at claim time as well as during delivery.
CREATE FUNCTION public.hg_due_offers() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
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
            coalesce(nullif(e.timezone,''),'America/Chicago'))+make_interval(mins=>rules.arrival_minutes))<=now())))
   ORDER BY e.scheduled_date,e.id LIMIT 100 FOR UPDATE OF e SKIP LOCKED
 LOOP
   BEGIN
     UPDATE public.commander_home_rsvps v SET response='no',seat_number=NULL
     FROM public.commander_home_seat_reservations s JOIN public.commander_home_games e ON s.seat_event_id=e.id
     JOIN public.hg_game_seat_rules rules ON rules.game_id=e.id
     WHERE e.id=eid AND v.game_id=eid AND v.user_id=s.user_id AND v.response='yes'
       AND s.status='reserved' AND NOT s.is_guest AND s.arrival_at IS NULL AND v.checked_in_at IS NULL
       AND rules.arrival_minutes IS NOT NULL AND greatest(s.late_until,
          greatest(s.claimed_at,(e.scheduled_date+e.start_time) AT TIME ZONE coalesce(nullif(e.timezone,''),'America/Chicago'))
            +make_interval(mins=>rules.arrival_minutes))<=now();
     PERFORM public.hg_refresh_offers(eid);
     processed:=processed+1;
   EXCEPTION WHEN OTHERS THEN
     failed:=failed+1;
     RAISE WARNING 'Home Game offer transition failed: %', SQLSTATE;
   END;
 END LOOP;
 RETURN jsonb_build_object('ok',failed=0,'processed',processed,'failed',failed);
END $$;
REVOKE ALL ON FUNCTION public.hg_due_offers() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hg_due_offers() TO service_role;

CREATE FUNCTION public.hg_lineup_action(p_game uuid,p_action text,p_input jsonb DEFAULT '{}'::jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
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
     deadline:=greatest(now(),(g.scheduled_date+g.start_time) AT TIME ZONE coalesce(nullif(g.timezone,''),'America/Chicago'));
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
END $$;
REVOKE ALL ON FUNCTION public.hg_lineup_action(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hg_lineup_action(uuid,text,jsonb) TO authenticated;


DO $verify$
BEGIN
 IF has_function_privilege('anon','public.hg_lineup_action(uuid,text,jsonb)','execute')
    OR has_function_privilege('authenticated','public.hg_due_offers()','execute')
    OR has_table_privilege('authenticated','public.hg_seat_queue','select')
    OR NOT has_function_privilege('authenticated','public.hg_lineup_action(uuid,text,jsonb)','execute')
    OR NOT has_function_privilege('service_role','public.hg_due_offers()','execute')
 THEN RAISE EXCEPTION 'Seat queue permission mismatch'; END IF;
END $verify$;
COMMIT;

-- Rollback in a new migration only, after disabling the service dispatcher
-- and preserving queue data. Restore the three pinned preimages from the
-- installed baseline before removing these dependencies. Disable new RPCs:
-- BEGIN;
-- REVOKE EXECUTE ON FUNCTION public.hg_lineup_action(uuid,text,jsonb) FROM authenticated;
-- REVOKE EXECUTE ON FUNCTION public.hg_due_offers() FROM service_role;
-- UPDATE public.hg_game_seat_rules SET paused=true,arrival_minutes=NULL;
-- COMMIT;

