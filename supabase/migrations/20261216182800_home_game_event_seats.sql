-- TIER 2. Home Game event seat integrity and opt-in social lineup.
-- Existing table-scoped locks do not prevent seats on two different tables.
-- Never implicitly disclose a member's name to social followers.
BEGIN;
SET LOCAL lock_timeout = '3s';
ALTER TABLE public.commander_home_seat_reservations
  ADD COLUMN seat_event_id uuid,
  ADD COLUMN show_to_followers boolean NOT NULL DEFAULT false;
UPDATE public.commander_home_seat_reservations r SET seat_event_id=t.game_id
FROM public.commander_home_game_tables t WHERE t.id=r.table_id;
ALTER TABLE public.commander_home_seat_reservations ALTER COLUMN seat_event_id SET NOT NULL;
CREATE UNIQUE INDEX home_seat_one_person_per_event ON public.commander_home_seat_reservations(seat_event_id,user_id)
  WHERE status IN ('reserved','seated') AND NOT is_guest AND user_id IS NOT NULL;

CREATE FUNCTION public.hg_link_event() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE t record;
BEGIN
  SELECT tab.game_id, tab.status, tab.max_seats, g.status game_status, g.allow_guests, g.guest_limit
  INTO STRICT t FROM public.commander_home_game_tables tab
  JOIN public.commander_home_games g ON g.id=tab.game_id
  WHERE tab.id=NEW.table_id FOR SHARE OF tab,g;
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
REVOKE ALL ON FUNCTION public.hg_link_event() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER hg_event_seat BEFORE INSERT OR UPDATE ON public.commander_home_seat_reservations
FOR EACH ROW EXECUTE FUNCTION public.hg_link_event();

-- Only an invalidation signal travels over realtime. Every subsequent read rechecks access.
CREATE FUNCTION public.hg_seats_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE gid uuid; eid uuid;
BEGIN
  IF TG_TABLE_NAME='commander_home_games' THEN
    gid:=coalesce(NEW.group_id,OLD.group_id);
  ELSIF TG_TABLE_NAME='commander_home_seat_reservations' THEN
    eid:=coalesce(NEW.seat_event_id,OLD.seat_event_id);
  ELSE eid:=coalesce(NEW.game_id,OLD.game_id); END IF;
  IF gid IS NULL THEN SELECT group_id INTO gid FROM public.commander_home_games WHERE id=eid; END IF;
  IF gid IS NOT NULL THEN
    PERFORM realtime.send('{}'::jsonb,'changed','hg-board-'||gid::text,false);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.hg_seats_changed() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER hg_board_events AFTER UPDATE OF status, scheduled_date, start_time, title OR DELETE ON public.commander_home_games
FOR EACH ROW EXECUTE FUNCTION public.hg_seats_changed();
CREATE TRIGGER hg_board_reservations AFTER INSERT OR UPDATE OR DELETE ON public.commander_home_seat_reservations
FOR EACH ROW EXECUTE FUNCTION public.hg_seats_changed();
CREATE TRIGGER hg_board_tables AFTER INSERT OR UPDATE OR DELETE ON public.commander_home_game_tables
FOR EACH ROW EXECUTE FUNCTION public.hg_seats_changed();
DO $verify$
BEGIN
  IF to_regclass('public.home_seat_one_person_per_event') IS NULL OR NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgrelid='public.commander_home_seat_reservations'::regclass
    AND tgname='hg_event_seat' AND tgenabled='O') THEN RAISE EXCEPTION 'Seat lock missing'; END IF;
END $verify$;
COMMIT;
