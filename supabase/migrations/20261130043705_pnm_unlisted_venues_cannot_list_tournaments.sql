-- ═══════════════════════════════════════════════════════════════════════
-- pnm_unlisted_venues_cannot_list_tournaments
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2 (two triggers and their functions on catalog tables)
-- AUTHOR:      Claude (Poker Near Me audit, 2026-11-29 evening, Central)
-- AFFECTS:     public.venue_daily_tournaments, public.poker_venues
-- IRREVERSIBLE: no (see the undo note at the end)
--
-- WHY:
--   Roundtree Poker Room (1973) was retired at 22:05:22 UTC on 2026-11-29.
--   The tournament collector had loaded its venue list hours earlier, read
--   Roundtree's page 31 seconds after the retirement and wrote 11 live
--   rows. Nothing below the collector knew the venue was gone, so the
--   rows were served nationally by the daily-tournaments API, the events
--   calendar and the newsletter. A venue can be retired by a migration,
--   an admin action or a duplicate merge at any moment, while any of four
--   writers holds an old venue list; checking in each writer and each
--   reader is the patch that already failed. The rule belongs where every
--   writer meets: the table.
--
-- HOW:
--   1. BEFORE INSERT OR UPDATE on venue_daily_tournaments: a row may only
--      be active while its venue is listed (active, not suppressed, not
--      merged into another venue). Otherwise it is written inactive. The
--      write still succeeds, so no collector run fails because of it.
--   2. AFTER UPDATE on poker_venues: when a venue stops being listed, its
--      active rows are retired in the same transaction. Re-listing does
--      not resurrect them; the next collector read writes current rows.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

CREATE OR REPLACE FUNCTION public.pnm_vdt_requires_listed_venue()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  listed boolean;
BEGIN
  IF NEW.is_active IS NOT TRUE THEN
    RETURN NEW;
  END IF;
  SELECT v.is_active IS TRUE
         AND coalesce(v.is_suppressed, false) = false
         AND v.canonical_venue_id IS NULL
    INTO listed
    FROM public.poker_venues v
   WHERE v.id = NEW.venue_id;
  IF listed IS NOT TRUE THEN
    NEW.is_active := false;
  END IF;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.pnm_vdt_requires_listed_venue() IS
  'A tournament row can only be active while its venue is listed (active, not suppressed, not merged). See migration pnm_unlisted_venues_cannot_list_tournaments.';

CREATE TRIGGER trg_pnm_vdt_requires_listed_venue
  BEFORE INSERT OR UPDATE OF is_active, venue_id ON public.venue_daily_tournaments
  FOR EACH ROW EXECUTE FUNCTION public.pnm_vdt_requires_listed_venue();

CREATE OR REPLACE FUNCTION public.pnm_venue_unlisting_retires_tournaments()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF (NEW.is_active IS TRUE AND coalesce(NEW.is_suppressed, false) = false AND NEW.canonical_venue_id IS NULL) THEN
    RETURN NEW;
  END IF;
  UPDATE public.venue_daily_tournaments
     SET is_active = false
   WHERE venue_id = NEW.id AND is_active;
  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.pnm_venue_unlisting_retires_tournaments() IS
  'When a venue stops being listed, its active tournament rows are retired. See migration pnm_unlisted_venues_cannot_list_tournaments.';

CREATE TRIGGER trg_pnm_venue_unlisting_retires_tournaments
  AFTER UPDATE OF is_active, is_suppressed, canonical_venue_id ON public.poker_venues
  FOR EACH ROW
  WHEN (OLD.is_active IS DISTINCT FROM NEW.is_active
        OR OLD.is_suppressed IS DISTINCT FROM NEW.is_suppressed
        OR OLD.canonical_venue_id IS DISTINCT FROM NEW.canonical_venue_id)
  EXECUTE FUNCTION public.pnm_venue_unlisting_retires_tournaments();

-- Prove both directions inside this transaction, then undo the probes.
DO $$
DECLARE probe_venue int; probe_row uuid; still_active boolean; live_on_unlisted int;
BEGIN
  SELECT count(*) INTO live_on_unlisted
    FROM public.venue_daily_tournaments t JOIN public.poker_venues v ON v.id = t.venue_id
   WHERE t.is_active AND NOT (v.is_active IS TRUE AND coalesce(v.is_suppressed, false) = false AND v.canonical_venue_id IS NULL);
  IF live_on_unlisted <> 0 THEN
    RAISE EXCEPTION '% live rows already sit on unlisted venues', live_on_unlisted;
  END IF;

  -- A retired venue (Roundtree) cannot receive an active row.
  SELECT id INTO probe_row FROM public.venue_daily_tournaments WHERE venue_id = 1973 ORDER BY last_scraped DESC NULLS LAST LIMIT 1;
  IF probe_row IS NOT NULL THEN
    UPDATE public.venue_daily_tournaments SET is_active = true WHERE id = probe_row;
    SELECT is_active INTO still_active FROM public.venue_daily_tournaments WHERE id = probe_row;
    IF still_active THEN RAISE EXCEPTION 'retired venue accepted an active row'; END IF;
  END IF;

  -- Unlisting a venue retires its rows. Probed in a subtransaction that is
  -- always undone, so no listed venue is touched.
  SELECT venue_id INTO probe_venue FROM public.venue_daily_tournaments WHERE is_active
   GROUP BY venue_id ORDER BY count(*) DESC LIMIT 1;
  BEGIN
    UPDATE public.poker_venues SET is_suppressed = true WHERE id = probe_venue;
    SELECT count(*) INTO live_on_unlisted FROM public.venue_daily_tournaments WHERE venue_id = probe_venue AND is_active;
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'probe:' || live_on_unlisted;
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'probe:0' THEN RAISE EXCEPTION 'unlisting left rows live (%)', SQLERRM; END IF;
  END;
END $$;

COMMIT;

-- UNDO: remove triggers trg_pnm_vdt_requires_listed_venue and
-- trg_pnm_venue_unlisting_retires_tournaments, then their two functions.
