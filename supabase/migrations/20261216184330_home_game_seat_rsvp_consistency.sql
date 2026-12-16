-- Tier 2. A numbered seat and its affirmative RSVP commit together.
-- A withdrawal releases only that player's event reservation and dependent guest.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_link_event()'::regprocedure))
   IS DISTINCT FROM 'a913d7edaee6dda37abca52dacad08ab' THEN RAISE EXCEPTION 'hg_link_event drift'; END IF;
END $pre$;
-- The RSVP capacity trigger takes FOR UPDATE. Acquire the same lock up front
-- so two different seat claims cannot deadlock upgrading a shared event lock.
CREATE OR REPLACE FUNCTION public.hg_link_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE t record;
BEGIN
  SELECT tab.game_id, tab.status, tab.max_seats, g.status game_status, g.allow_guests, g.guest_limit
  INTO STRICT t FROM public.commander_home_game_tables tab
  JOIN public.commander_home_games g ON g.id=tab.game_id
  WHERE tab.id=NEW.table_id FOR SHARE OF tab FOR UPDATE OF g;
  NEW.seat_event_id:=t.game_id;
  IF NEW.status='reserved' AND (TG_OP='INSERT' OR NEW.seat_number IS DISTINCT FROM OLD.seat_number OR NEW.status IS DISTINCT FROM OLD.status) THEN
    IF t.status<>'open_for_rsvp' OR t.game_status NOT IN ('scheduled','confirmed','in_progress') THEN
      RAISE EXCEPTION 'TABLE_NOT_OPEN';
    END IF;
    IF NEW.seat_number NOT BETWEEN 1 AND t.max_seats THEN RAISE EXCEPTION 'SEAT_OUT_OF_BOUNDS'; END IF;
    IF NEW.is_guest AND (t.allow_guests IS NOT TRUE OR t.guest_limit=0) THEN RAISE EXCEPTION 'GUESTS_DISABLED'; END IF;
  END IF;
  IF NEW.show_to_followers AND (TG_OP='INSERT' OR NEW.user_id IS DISTINCT FROM OLD.user_id
     OR (OLD.show_to_followers IS NOT TRUE AND (NEW.is_guest OR auth.uid() IS NULL OR NEW.user_id IS DISTINCT FROM auth.uid()))) THEN
    RAISE EXCEPTION 'NOT_YOUR_RESERVATION';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.hg_verify_numbered_rsvp() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
 IF EXISTS (
   SELECT 1 FROM public.commander_home_seat_reservations r
   WHERE r.id=NEW.id AND r.user_id IS NOT NULL AND NOT r.is_guest AND r.status IN ('reserved','seated')
   AND NOT EXISTS(SELECT 1 FROM public.commander_home_rsvps v WHERE v.game_id=r.seat_event_id
       AND v.user_id=r.user_id AND v.response='yes' AND v.seat_number=r.seat_number)
 ) THEN RAISE EXCEPTION 'WAITLISTED_CANNOT_SELF_SEAT'; END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.hg_verify_numbered_rsvp() FROM PUBLIC,anon,authenticated;
CREATE CONSTRAINT TRIGGER hg_numbered_rsvp AFTER INSERT OR UPDATE OF seat_number ON public.commander_home_seat_reservations
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.hg_verify_numbered_rsvp();

CREATE FUNCTION public.hg_withdraw_numbered_seats() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
 IF OLD.response='yes' AND (TG_OP='DELETE' OR NEW.response IS DISTINCT FROM 'yes') AND EXISTS(
   SELECT 1 FROM public.commander_home_games g WHERE g.id=OLD.game_id AND g.status NOT IN ('cancelled','completed')
 ) THEN
   WITH released AS (
     UPDATE public.commander_home_seat_reservations SET status='released',released_at=now()
     WHERE seat_event_id=OLD.game_id AND status IN ('reserved','seated')
       AND (user_id=OLD.user_id OR (is_guest AND claimed_by_user_id=OLD.user_id))
     RETURNING id
   )
   DELETE FROM public.commander_home_seats s USING released WHERE s.reservation_id=released.id;
   IF TG_OP='UPDATE' THEN NEW.seat_number:=NULL; END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.hg_withdraw_numbered_seats() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER trg_hg_withdraw_numbered_seats BEFORE UPDATE OF response OR DELETE ON public.commander_home_rsvps
FOR EACH ROW EXECUTE FUNCTION public.hg_withdraw_numbered_seats();
DO $verify$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.commander_home_rsvps'::regclass
    AND tgname='trg_hg_withdraw_numbered_seats' AND tgenabled='O') THEN RAISE EXCEPTION 'missing withdraw trigger'; END IF;
END $verify$;
COMMIT;
