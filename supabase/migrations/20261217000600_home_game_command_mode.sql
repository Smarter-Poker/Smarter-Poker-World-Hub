-- Tier 3. Event-scoped check-in tickets, mutual transfers, fair invitations and
-- host controlled rolling admissions. No financial, public or cross-room data.
-- All command mutations reuse hg_lineup_action's authenticated event row lock.
-- Rollback: turn off rolling and draws, resolve outstanding offers, restore
-- the six pinned preimages together. Retain the private ticket history.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_due_offers()'::regprocedure)) IS DISTINCT FROM '361c931668e0ba8e796129e14136e1f4' THEN RAISE EXCEPTION 'hg_due_offers() preimage drift'; END IF;
 IF md5(pg_get_functiondef('public.hg_lineup_action(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '112afd4ece5fadaba16939d31f67b2bc' THEN RAISE EXCEPTION 'hg_lineup_action(uuid,text,jsonb) preimage drift'; END IF;
 IF md5(pg_get_functiondef('public.hg_refresh_offers(uuid)'::regprocedure)) IS DISTINCT FROM '026f633321745b08e7bfa57c41259a39' THEN RAISE EXCEPTION 'hg_refresh_offers(uuid) preimage drift'; END IF;
 IF md5(pg_get_functiondef('public.fn_enforce_seat_reservation_deadline()'::regprocedure)) IS DISTINCT FROM '89d591d2062cccab7f137565e9a5e407' THEN RAISE EXCEPTION 'fn_enforce_seat_reservation_deadline() preimage drift'; END IF;
 IF md5(pg_get_functiondef('smarter_private.hg_event_alert()'::regprocedure)) IS DISTINCT FROM '4d604686b779bbd09446f63b08783847' THEN RAISE EXCEPTION 'smarter_private.hg_event_alert() preimage drift'; END IF;
 IF md5(pg_get_functiondef('public.hg_withdraw_numbered_seats()'::regprocedure)) IS DISTINCT FROM '81f65869c45e82f78352b59839fd9e5a' THEN RAISE EXCEPTION 'withdraw preimage drift'; END IF;
END $pre$;

-- Unlinked approved roster entries can occupy exactly one seat in the event,
-- whether assigned through the existing roster picker or as a walk-in.
CREATE UNIQUE INDEX hg_one_roster_seat_per_event ON public.commander_home_seat_reservations(seat_event_id,member_id)
 WHERE member_id IS NOT NULL AND user_id IS NULL AND status IN ('reserved','seated');

-- A host attending as a player can leave without removing independently
-- admitted walk-ins. Ordinary plus-one guests still leave with their sponsor.
CREATE OR REPLACE FUNCTION public.hg_withdraw_numbered_seats()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
BEGIN
 IF OLD.response='yes' AND (TG_OP='DELETE' OR NEW.response IS DISTINCT FROM 'yes') AND EXISTS(
   SELECT 1 FROM public.commander_home_games g WHERE g.id=OLD.game_id AND g.status NOT IN ('cancelled','completed')
 ) THEN
   WITH released AS (
     UPDATE public.commander_home_seat_reservations SET status='released',released_at=now()
     WHERE seat_event_id=OLD.game_id AND status IN ('reserved','seated')
       AND (user_id=OLD.user_id OR (is_guest AND member_id IS NULL AND claimed_by_user_id=OLD.user_id))
     RETURNING id
   )
   DELETE FROM public.commander_home_seats s USING released WHERE s.reservation_id=released.id;
   IF TG_OP='UPDATE' THEN NEW.seat_number:=NULL; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $function$;


ALTER TABLE public.hg_game_seat_rules
 ADD COLUMN allocation text NOT NULL DEFAULT 'fifo' CHECK(allocation IN ('fifo','approval','draw','rotate','regular','early')),
 ADD COLUMN transfers boolean NOT NULL DEFAULT true,
 ADD COLUMN rolling boolean NOT NULL DEFAULT false;
ALTER TABLE public.hg_seat_queue ADD COLUMN approved_at timestamptz, ADD COLUMN ready_at timestamptz;
CREATE TABLE public.hg_ticket (
 reservation uuid PRIMARY KEY REFERENCES public.commander_home_seat_reservations(id) ON DELETE CASCADE DEFERRABLE INITIALLY DEFERRED,
 admission xid8, eta timestamptz, away_since timestamptz, relief timestamptz,
 confirm_by timestamptz, confirmed timestamptz, requested timestamptz, access_request boolean NOT NULL DEFAULT false
);
CREATE TABLE public.hg_exchange (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 game_id uuid NOT NULL REFERENCES public.commander_home_games(id) ON DELETE CASCADE,
 initiator uuid NOT NULL REFERENCES public.commander_home_seat_reservations(id) ON DELETE CASCADE,
 recipient uuid NOT NULL REFERENCES public.commander_home_seat_reservations(id) ON DELETE CASCADE,
 old_table uuid NOT NULL, new_table uuid NOT NULL, old_seat int NOT NULL, new_seat int NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 state text NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','moving','done','closed'))
);
CREATE INDEX hg_exchange_game ON public.hg_exchange(game_id,state);
CREATE INDEX hg_exchange_requester ON public.hg_exchange(initiator);
CREATE INDEX hg_exchange_recipient ON public.hg_exchange(recipient);
REVOKE ALL ON public.hg_ticket,public.hg_exchange FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.hg_ticket ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hg_exchange ENABLE ROW LEVEL SECURITY;

-- A queue row can be reused after a decline or expiry. Never carry over
-- permission to take a seat, or consent to appear at a running table.
CREATE FUNCTION smarter_private.hg_reset_admission() RETURNS trigger
LANGUAGE plpgsql SET search_path=public,extensions AS $$
BEGIN
 IF NEW.joined_at IS DISTINCT FROM OLD.joined_at OR NEW.state='waiting' AND OLD.state<>'waiting' THEN NEW.approved_at:=NULL; END IF;
 IF NEW.offer_id IS DISTINCT FROM OLD.offer_id OR NEW.state='waiting' THEN NEW.ready_at:=NULL; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_reset_admission() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_reset_admission BEFORE UPDATE ON public.hg_seat_queue
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_reset_admission();

-- Seat allocation also applies to legacy picker/API claims. Transfers of an
-- existing reservation never allocate a second seat.
CREATE FUNCTION smarter_private.hg_check_allocation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 IF NEW.status NOT IN ('reserved','seated') OR
   (TG_OP='UPDATE' AND OLD.status IN ('reserved','seated') AND OLD.seat_event_id=NEW.seat_event_id AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id)
 THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.hg_game_seat_rules WHERE game_id=NEW.seat_event_id AND allocation<>'fifo')
  AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue WHERE game_id=NEW.seat_event_id AND user_id=NEW.user_id
    AND state='claiming' AND table_id=NEW.table_id AND seat_number=NEW.seat_number)
  AND NOT EXISTS(SELECT 1 FROM public.hg_exchange WHERE game_id=NEW.seat_event_id AND initiator=NEW.id AND state='moving')
  AND NOT EXISTS(SELECT 1 FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id=e.group_id
    WHERE e.id=NEW.seat_event_id AND auth.uid() IN (e.host_id,h.owner_id) AND NEW.claimed_by_user_id=auth.uid() AND
      (NEW.is_guest OR NEW.user_id IS DISTINCT FROM auth.uid()))
 THEN RAISE EXCEPTION 'SEAT_OFFER_REQUIRED'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_check_allocation() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_policy_allocation BEFORE INSERT OR UPDATE OF status,user_id,table_id ON public.commander_home_seat_reservations
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_check_allocation();

-- The existing RSVP field-permissions trigger only permits a peer's update
-- as a nested system transition. This trigger fires solely on a checked,
-- accepted private exchange. The moving state never survives the transaction.
CREATE FUNCTION smarter_private.hg_move_pair() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE a record; b record;
BEGIN
 SELECT * INTO STRICT a FROM public.commander_home_seat_reservations WHERE id=NEW.initiator FOR UPDATE;
 SELECT * INTO STRICT b FROM public.commander_home_seat_reservations WHERE id=NEW.recipient FOR UPDATE;
 IF (a.table_id,b.table_id,a.seat_number,b.seat_number) IS DISTINCT FROM
     (NEW.old_table,NEW.new_table,NEW.old_seat,NEW.new_seat)
    OR b.user_id IS DISTINCT FROM auth.uid() OR a.status<>'reserved' OR b.status<>'reserved'
    OR a.is_guest OR b.is_guest OR a.seat_event_id<>NEW.game_id OR b.seat_event_id<>NEW.game_id
    OR NOT EXISTS(SELECT 1 FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id=e.group_id
      WHERE e.id=NEW.game_id AND (a.user_id=h.owner_id OR EXISTS(SELECT 1 FROM public.commander_home_members m
        WHERE m.group_id=e.group_id AND m.user_id=a.user_id AND m.status='approved')))
 THEN RAISE EXCEPTION 'SWAP_CHANGED'; END IF;
 UPDATE public.commander_home_seat_reservations SET status='released' WHERE id=a.id;
 UPDATE public.commander_home_seat_reservations SET table_id=a.table_id,seat_number=a.seat_number WHERE id=b.id;
 UPDATE public.commander_home_seat_reservations SET table_id=b.table_id,seat_number=b.seat_number,status='reserved' WHERE id=a.id;
 UPDATE public.commander_home_rsvps SET seat_number=CASE WHEN user_id=a.user_id THEN b.seat_number ELSE a.seat_number END
   WHERE game_id=NEW.game_id AND user_id IN (a.user_id,b.user_id) AND response='yes';
 UPDATE public.hg_exchange SET state='done' WHERE id=NEW.id;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_move_pair() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER hg_move_pair AFTER UPDATE OF state ON public.hg_exchange
 FOR EACH ROW WHEN(OLD.state='pending' AND NEW.state='moving') EXECUTE FUNCTION smarter_private.hg_move_pair();

CREATE FUNCTION smarter_private.hg_command(eid uuid,cmd text,p jsonb) RETURNS jsonb
LANGUAGE plpgsql SET search_path=public,extensions AS $$
DECLARE
 actor uuid:=auth.uid(); e record; host boolean; a record; b record; q record; t record; person record;
 x uuid; cmd_id uuid; dest uuid; n int; mins int; guest boolean; label text; title text; due timestamptz; changed int:=0;
BEGIN
 SELECT g.*,h.owner_id,coalesce(r.rolling,false) rolling,coalesce(r.transfers,true) transfers
 INTO STRICT e FROM public.commander_home_games g JOIN public.commander_home_groups h ON h.id=g.group_id
 LEFT JOIN public.hg_game_seat_rules r ON r.game_id=g.id WHERE g.id=eid FOR UPDATE OF g;
 host:=coalesce(actor IN (e.host_id,e.owner_id),false);
 IF cmd IN ('policy','approve','challenge','walkin','admit') AND NOT host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
 IF cmd='policy' THEN
   IF e.format IS DISTINCT FROM 'cash' AND p->>'rolling'='true' THEN RAISE EXCEPTION 'CASH_ONLY'; END IF;
   INSERT INTO public.hg_game_seat_rules(game_id,allocation,rolling,transfers,paused)
     VALUES(eid,p->>'allocation',(p->>'rolling')::boolean,(p->>'transfers')::boolean,(p->>'paused')::boolean)
   ON CONFLICT(game_id) DO UPDATE SET allocation=excluded.allocation,rolling=excluded.rolling,
     transfers=excluded.transfers,paused=excluded.paused;
   IF p->>'transfers'='false' THEN UPDATE public.hg_exchange SET state='closed' WHERE game_id=eid AND state='pending'; END IF;
 ELSIF cmd='approve' THEN
   UPDATE public.hg_seat_queue SET approved_at=clock_timestamp() WHERE id=(p->>'queue')::uuid
     AND game_id=eid AND state='waiting' AND joined_at=(p->>'joined')::timestamptz;
   IF NOT FOUND THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
 ELSIF cmd='challenge' THEN
   mins:=(p->>'minutes')::int;
   IF mins IS NULL OR mins NOT BETWEEN 10 AND 1440 OR e.rsvps_closed IS TRUE OR e.rsvp_closes_at<=now()+make_interval(mins=>mins)
   THEN RAISE EXCEPTION 'INVALID_WINDOW'; END IF;
   due:=now()+make_interval(mins=>mins);
   FOR a IN
     SELECT s.id,s.user_id FROM public.commander_home_seat_reservations s
      JOIN public.commander_home_rsvps v ON v.user_id=s.user_id AND v.game_id=eid
     WHERE s.seat_event_id=eid AND s.status='reserved' AND NOT s.is_guest AND v.response='yes'
       AND s.arrival_at IS NULL AND v.checked_in_at IS NULL AND s.late_until IS NULL
       AND NOT EXISTS(SELECT 1 FROM public.hg_ticket k WHERE k.reservation=s.id AND k.requested IS NOT NULL)
     FOR UPDATE OF s
   LOOP
     INSERT INTO public.hg_ticket(reservation,confirm_by,requested) VALUES(a.id,due,now())
      ON CONFLICT(reservation) DO UPDATE SET confirm_by=excluded.confirm_by,requested=excluded.requested;
     PERFORM smarter_private.hg_deliver_alert(e.group_id,eid,'reserved','direct','Confirm Your Seat',
       'Reconfirm In The Lineup Within '||mins||' Minutes To Keep Your Seat.','reconfirm:'||a.id,a.user_id,NULL,NULL,true,due);
     changed:=changed+1;
   END LOOP;
 ELSIF cmd IN ('walkin','admit') THEN
   guest:=cmd='walkin';
   IF e.format IS DISTINCT FROM 'cash' OR e.rsvps_closed OR e.rsvp_closes_at<=now() THEN RAISE EXCEPTION 'RSVPS_CLOSED'; END IF;
   IF guest THEN
     IF NOT coalesce(e.allow_guests,false) OR coalesce(e.guest_limit,0)<1 THEN RAISE EXCEPTION 'GUESTS_DISABLED'; END IF;
     SELECT m.id,m.user_id,m.display_name INTO person FROM public.commander_home_members m
       WHERE m.id=(p->>'member')::uuid AND m.group_id=e.group_id AND m.status='approved' AND m.is_roster_only
         AND m.user_id IS NULL AND m.banned_at IS NULL FOR UPDATE;
     IF NOT FOUND OR EXISTS(SELECT 1 FROM public.commander_home_seat_reservations WHERE seat_event_id=eid AND
          member_id=person.id AND status IN ('reserved','seated')) THEN RAISE EXCEPTION 'PLAYER_UNAVAILABLE'; END IF;
     IF EXISTS(SELECT 1 FROM public.hg_seat_queue WHERE game_id=eid AND state='waiting') THEN RAISE EXCEPTION 'WAITING_FIRST'; END IF;
     dest:=(p->>'table')::uuid; n:=(p->>'seat')::int;
     label:=coalesce(nullif(trim(person.display_name),''),'Guest');
   ELSE
     SELECT * INTO q FROM public.hg_seat_queue WHERE game_id=eid AND state='offered' AND offer_id=(p->>'offer')::uuid
       AND ready_at IS NOT NULL AND offered_until>clock_timestamp() FOR UPDATE;
     IF NOT FOUND OR NOT e.rolling THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
     SELECT m.id,q.user_id AS user_id INTO person FROM public.commander_home_members m
       WHERE m.group_id=e.group_id AND m.user_id=q.user_id AND m.status='approved' AND m.banned_at IS NULL FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION 'PLAYER_UNAVAILABLE'; END IF;
     dest:=q.table_id; n:=q.seat_number; label:=public.fn_hg_caller_display_name(q.user_id);
     UPDATE public.hg_seat_queue SET state='claiming' WHERE id=q.id;
     UPDATE public.commander_home_rsvps SET response='yes',seat_number=n,checked_in_at=now(),checked_in_by=actor
       WHERE game_id=eid AND user_id=q.user_id RETURNING response INTO title;
     IF title IS DISTINCT FROM 'yes' THEN RAISE EXCEPTION 'OFFER_UNAVAILABLE'; END IF;
   END IF;
   SELECT * INTO t FROM public.commander_home_game_tables WHERE id=dest AND game_id=eid
      AND status IN ('running','open_for_rsvp') AND n BETWEEN 1 AND max_seats FOR UPDATE;
   IF NOT FOUND OR (NOT guest AND t.status<>'running') THEN RAISE EXCEPTION 'TABLE_CHANGED'; END IF;
   x:=gen_random_uuid();
   IF t.status='running' THEN
     INSERT INTO public.hg_ticket(reservation,admission) VALUES(x,pg_current_xact_id());
   END IF;
   INSERT INTO public.commander_home_seat_reservations(id,table_id,seat_number,user_id,member_id,guest_name,is_guest,
      claimed_by_user_id,status,seated_at,arrival_at)
     VALUES(x,dest,n,person.user_id,person.id,CASE WHEN guest THEN left(label,120) END,guest,
       actor,CASE WHEN t.status='running' THEN 'seated' ELSE 'reserved' END,CASE WHEN t.status='running' THEN now() END,now())
      RETURNING id INTO x;
   IF t.status='running' THEN
     INSERT INTO public.commander_home_seats(game_id,table_id,seat_number,user_id,player_name,status,seated_at,reservation_id)
       VALUES(eid,dest,n,person.user_id,left(label,120),'seated',now(),x);
   END IF;
   IF NOT guest THEN UPDATE public.hg_seat_queue SET state='claimed' WHERE id=q.id; END IF;
 ELSIF cmd IN ('accept_swap','decline_swap') THEN
   UPDATE public.hg_exchange z SET state=CASE WHEN cmd='accept_swap' THEN 'moving' ELSE 'closed' END
     FROM public.commander_home_seat_reservations src,public.commander_home_seat_reservations dst
    WHERE z.game_id=eid AND z.id=(p->>'swap')::uuid AND z.state='pending' AND z.created_at>now()-interval '10 minutes'
      AND src.id=z.initiator AND dst.id=z.recipient AND e.transfers AND
        (dst.user_id=actor OR (cmd='decline_swap' AND src.user_id=actor));
   IF NOT FOUND THEN RAISE EXCEPTION 'SWAP_CHANGED'; END IF;
 ELSE
   SELECT * INTO a FROM public.commander_home_seat_reservations s
     WHERE s.id=(p->>'reservation')::uuid AND s.seat_event_id=eid AND s.status IN ('reserved','seated')
       AND (s.user_id=actor OR (host AND cmd IN ('break','return','clear_relief'))) FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'RESERVATION_INACTIVE'; END IF;
   x:=a.id;
   INSERT INTO public.hg_ticket(reservation) VALUES(x) ON CONFLICT DO NOTHING;
   IF cmd='swap' THEN
     SELECT * INTO b FROM public.commander_home_seat_reservations
       WHERE seat_event_id=eid AND table_id=(p->>'table')::uuid AND seat_number=(p->>'seat')::integer
         AND user_id<>actor AND status='reserved' AND NOT is_guest FOR UPDATE;
     IF NOT FOUND OR NOT e.transfers OR e.rsvps_closed OR e.rsvp_closes_at<=now() OR a.status<>'reserved' OR a.is_guest OR
       EXISTS(SELECT 1 FROM public.hg_exchange WHERE game_id=eid AND
         ((initiator=x AND created_at>now()-interval '2 minutes') OR
           (state='pending' AND created_at>now()-interval '10 minutes' AND (initiator IN (x,b.id) OR recipient IN (x,b.id)))))
     THEN RAISE EXCEPTION 'SWAP_CHANGED'; END IF;
     INSERT INTO public.hg_exchange(game_id,initiator,recipient,old_table,new_table,old_seat,new_seat)
       VALUES(eid,x,b.id,a.table_id,b.table_id,a.seat_number,b.seat_number) RETURNING id INTO cmd_id;
     PERFORM smarter_private.hg_deliver_alert(e.group_id,eid,'reserved','direct','Seat Swap Request',
       'Review Your Swap Request On The Lineup.','swap:'||cmd_id,b.user_id,NULL,NULL,true,now()+interval '10 minutes');
   ELSIF cmd='eta' AND a.status='reserved' AND a.arrival_at IS NULL THEN
     mins:=(p->>'minutes')::int;
     IF mins NOT BETWEEN 0 AND 180 THEN RAISE EXCEPTION 'INVALID_WINDOW'; END IF;
     UPDATE public.hg_ticket SET eta=CASE WHEN mins IS NOT NULL THEN now()+make_interval(mins=>mins) END WHERE reservation=x;
   ELSIF cmd='access' THEN
     UPDATE public.hg_ticket SET access_request=(p->>'enabled')::boolean WHERE reservation=x;
   ELSIF cmd='confirm' THEN
     UPDATE public.hg_ticket SET confirmed=now() WHERE reservation=x AND confirmed IS NULL AND confirm_by>clock_timestamp();
     IF NOT FOUND THEN RAISE EXCEPTION 'CONFIRMATION_CLOSED'; END IF;
   ELSIF cmd IN ('break','return') AND a.status='seated' THEN
     UPDATE public.commander_home_seats SET status=CASE WHEN cmd='break' THEN 'away' ELSE 'seated' END,
       away_since=CASE WHEN cmd='break' THEN now() END
       WHERE reservation_id=x AND status=CASE WHEN cmd='break' THEN 'seated' ELSE 'away' END;
     IF NOT FOUND THEN RAISE EXCEPTION 'SEAT_CHANGED'; END IF;
     UPDATE public.hg_ticket SET away_since=CASE WHEN cmd='break' THEN now() END WHERE reservation=x;
   ELSIF cmd IN ('relief','clear_relief') AND a.status='seated' THEN
     UPDATE public.hg_ticket SET relief=CASE WHEN cmd='relief' THEN now() END WHERE reservation=x;
   ELSE RAISE EXCEPTION 'INVALID_ACTION'; END IF;
 END IF;
 PERFORM public.hg_refresh_offers(eid);
 PERFORM realtime.send('{}'::jsonb,'changed','hg-board-'||e.group_id::text,false);
 RETURN jsonb_build_object('ok',true,'changed',changed);
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_command(uuid,text,jsonb) FROM PUBLIC,anon,authenticated,service_role;

-- Backdoor RSVP submissions (including older clients) cannot exhaust the
-- capacity reserved for a draw or for host-approved offers.
CREATE FUNCTION smarter_private.hg_policy_reply() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
BEGIN
 IF NEW.response='yes' AND EXISTS(SELECT 1 FROM public.hg_game_seat_rules r WHERE r.game_id=NEW.game_id AND r.allocation<>'fifo')
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_rsvps v WHERE v.game_id=NEW.game_id AND v.user_id=NEW.user_id AND v.response='yes')
   AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=NEW.game_id AND q.user_id=NEW.user_id AND q.state='claiming')
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_games e JOIN public.commander_home_groups h ON h.id=e.group_id WHERE e.id=NEW.game_id
        AND auth.uid() IN (e.host_id,h.owner_id) AND NEW.user_id<>auth.uid())
 THEN NEW.response:='waitlist'; NEW.seat_number:=NULL; NEW.is_confirmed:=false; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION smarter_private.hg_policy_reply() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER trg_hg_policy_reply BEFORE INSERT OR UPDATE OF response ON public.commander_home_rsvps
 FOR EACH ROW EXECUTE FUNCTION smarter_private.hg_policy_reply();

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
      EXISTS(SELECT 1 FROM public.hg_ticket k JOIN public.commander_home_seat_reservations s ON s.id=k.reservation
       JOIN public.commander_home_rsvps v ON v.game_id=s.seat_event_id AND v.user_id=s.user_id
       WHERE s.seat_event_id=e.id AND s.status='reserved' AND s.arrival_at IS NULL AND s.late_until IS NULL
        AND v.checked_in_at IS NULL AND v.response='yes' AND k.confirm_by<=now() AND k.confirmed IS NULL)
      OR EXISTS(SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=e.id AND q.state='offered' AND q.offered_until<=now())
      OR (rules.arrival_minutes IS NOT NULL AND EXISTS(
        SELECT 1 FROM public.commander_home_seat_reservations s JOIN public.commander_home_rsvps v
         ON v.game_id=s.seat_event_id AND v.user_id=s.user_id AND v.response='yes' AND v.checked_in_at IS NULL
         WHERE s.seat_event_id=e.id AND s.status='reserved' AND NOT s.is_guest AND s.arrival_at IS NULL AND s.user_id IS NOT NULL
         AND greatest(s.late_until, greatest(s.claimed_at,(e.scheduled_date+e.start_time) AT TIME ZONE
            coalesce(nullif(e.timezone,''),
        (SELECT nullif(home.timezone,'') FROM public.commander_home_groups home WHERE home.id=e.group_id),
        'America/Chicago'))+make_interval(mins=>rules.arrival_minutes))<=now())))
   ORDER BY e.scheduled_date,e.id LIMIT 100 FOR UPDATE OF e SKIP LOCKED
 LOOP
   BEGIN
     UPDATE public.commander_home_rsvps v SET response='no',seat_number=NULL
       FROM public.commander_home_seat_reservations s JOIN public.hg_ticket k ON s.id=k.reservation
       WHERE v.game_id=eid AND s.seat_event_id=eid AND v.user_id=s.user_id AND v.response='yes' AND v.checked_in_at IS NULL
         AND s.status='reserved' AND s.arrival_at IS NULL AND s.late_until IS NULL AND k.confirm_by<=now() AND k.confirmed IS NULL;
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
 SELECT e.*,h.owner_id,h.is_active,coalesce(r.offer_minutes,10) mins,coalesce(r.paused,false) paused,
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
   SELECT x.id,x.user_id,p.preferred,CASE WHEN v.response='yes' THEN 0 ELSE 1+coalesce(v.bringing_guests,0) END needed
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
   ORDER BY (n=q.preferred) DESC NULLS LAST,t.table_number,n LIMIT 1;
   IF NOT FOUND THEN EXIT; END IF;
   UPDATE public.hg_seat_queue SET state='offered',offer_id=gen_random_uuid(),
     offered_until=least(now_at+make_interval(mins=>g.mins),g.rsvp_closes_at),
     table_id=slot.id,seat_number=slot.n WHERE id=q.id;
   room:=room-q.needed;
 END LOOP;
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

CREATE OR REPLACE FUNCTION smarter_private.hg_event_alert()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE game_ public.commander_home_games%ROWTYPE; e uuid; g uuid;
BEGIN
 IF TG_TABLE_NAME='commander_home_games' THEN
   e:=NEW.id; g:=NEW.group_id;
   IF OLD.status='draft' AND NEW.status IN ('scheduled','confirmed') THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'new','members','New Game Scheduled',
      'Open To RSVP Or Pick A Seat.','new:'||e,NULL,NULL,NEW.host_id);
   ELSIF NEW.status='in_progress' AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'started','attending','Game Started','Open The Lineup.','start:'||e);
   ELSIF NEW.status='completed' AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'ended','confirmed','Game Ended','Thanks For Playing.','end:'||e);
   ELSIF NEW.status IN ('scheduled','confirmed') AND
     (NEW.scheduled_date,NEW.start_time,NEW.timezone) IS DISTINCT FROM (OLD.scheduled_date,OLD.start_time,OLD.timezone)
   THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'changed','attending','Schedule Changed',
      'Check The Updated Date And Time Before You Travel.','change:'||gen_random_uuid());
   END IF;
   RETURN NEW;
 END IF;
 IF TG_TABLE_NAME='commander_home_seat_reservations' THEN e:=NEW.seat_event_id; ELSE e:=NEW.game_id; END IF;
 SELECT * INTO game_ FROM public.commander_home_games WHERE id=e AND status IN ('scheduled','confirmed','in_progress');
 IF NOT FOUND THEN RETURN NEW; END IF;
 g:=game_.group_id;
 IF TG_TABLE_NAME='commander_home_game_tables' THEN
   IF NEW.status='running' AND (TG_OP='INSERT' OR OLD.status<>'running') THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'started','attending','Game Started','Open The Lineup.','start:'||e);
   END IF;
   IF NEW.status IN ('open_for_rsvp','running') AND (TG_OP='INSERT' OR OLD.status NOT IN ('open_for_rsvp','running'))
      AND EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE game_id=e AND id<>NEW.id AND status IN ('open_for_rsvp','running')) THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'table','attending','Another Table Opened',
      'Check The Lineup For Seats.','table:'||NEW.id);
   END IF;
 ELSIF TG_TABLE_NAME='hg_seat_queue' THEN
    PERFORM smarter_private.hg_deliver_alert(g,e,'promoted','direct','A Seat Is Held For You',
      'Open The Lineup To Accept Your Waitlist Offer Before It Expires.','offer:'||NEW.offer_id,NEW.user_id,
      NULL,NULL,true,NEW.offered_until);
 ELSE
   IF NEW.status='reserved' AND NEW.user_id IS NOT NULL AND
     (TG_OP='INSERT' OR (OLD.status,OLD.seat_number,OLD.table_id) IS DISTINCT FROM (NEW.status,NEW.seat_number,NEW.table_id)) THEN
     PERFORM smarter_private.hg_deliver_alert(g,e,'reserved','direct','Seat Reserved',
       'Your Seat Is '||NEW.seat_number||'. Open The Lineup For Details.','reserved:'||gen_random_uuid(),NEW.user_id);
   ELSIF TG_OP='UPDATE' AND NEW.late_until IS NOT NULL AND OLD.late_until IS DISTINCT FROM NEW.late_until THEN
     PERFORM smarter_private.hg_deliver_alert(g,e,'late','direct','Player Running Late',
       'Check The Arrival Update For Seat '||NEW.seat_number||'.','late:'||gen_random_uuid(),game_.host_id);
   ELSIF TG_OP='UPDATE' AND OLD.status IN ('reserved','seated') AND NEW.status NOT IN ('reserved','seated')
    AND NOT EXISTS(SELECT 1 FROM public.hg_exchange WHERE game_id=e AND state='moving')
    AND NOT EXISTS(SELECT 1 FROM public.hg_seat_queue WHERE game_id=e AND state IN ('waiting','offered'))
    AND EXISTS(SELECT 1 FROM public.commander_home_game_tables t WHERE t.id=NEW.table_id AND t.status IN ('open_for_rsvp','running')
      AND (SELECT count(*) FROM public.commander_home_seat_reservations s
        WHERE s.table_id=t.id AND s.status IN ('reserved','seated'))=t.max_seats-1)
   THEN
     PERFORM smarter_private.hg_deliver_alert(g,e,'available','unseated','Seat Available',
       'A Numbered Seat Opened. Check Availability.','open:'||gen_random_uuid(),NULL,NULL,NEW.user_id);
   END IF;
 END IF;
 RETURN NEW;
END $function$;
DO $verify$
BEGIN
 IF has_function_privilege('anon','public.hg_board(uuid)','execute')
   OR has_function_privilege('authenticated','public.hg_due_offers()','execute')
   OR has_function_privilege('authenticated','smarter_private.hg_command(uuid,text,jsonb)','execute')
   OR has_table_privilege('authenticated','public.hg_ticket','select')
   OR NOT has_function_privilege('authenticated','public.hg_lineup_action(uuid,text,jsonb)','execute')
   OR position('smarter_private.hg_command' IN pg_get_functiondef('public.hg_lineup_action(uuid,text,jsonb)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Ticket scope mismatch'; END IF;
END $verify$;
COMMIT;
