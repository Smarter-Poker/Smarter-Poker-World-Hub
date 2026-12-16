-- TIER 2. Open a first table atomically when a single-table cash event is published.
-- Hosts choose the split for larger lineups. Do not assign tournament seating here.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE FUNCTION public.hg_first_cash_table() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  IF NEW.status IN ('scheduled','confirmed') AND NEW.format='cash' AND NEW.max_players BETWEEN 2 AND 10
     AND NOT EXISTS(SELECT 1 FROM public.commander_home_game_tables WHERE game_id=NEW.id) THEN
    INSERT INTO public.commander_home_game_tables
      (game_id,table_number,game_type,stakes,format,max_seats,status,is_default,created_by,buyin_min,buyin_max)
    VALUES (NEW.id,1,coalesce(nullif(left(NEW.game_type,50),''),'NLH'),left(NEW.stakes,100),
      'cash',NEW.max_players,'open_for_rsvp',true,NEW.host_id,NEW.buyin_min,NEW.buyin_max);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.hg_first_cash_table() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER hg_open_first_cash_table AFTER INSERT OR UPDATE OF status ON public.commander_home_games
FOR EACH ROW EXECUTE FUNCTION public.hg_first_cash_table();
DO $verify$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid='public.commander_home_games'::regclass
    AND tgname='hg_open_first_cash_table' AND tgenabled='O') THEN RAISE EXCEPTION 'Missing cash table trigger'; END IF;
END $verify$;
COMMIT;
