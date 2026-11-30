-- ═══════════════════════════════════════════════════════════════════════
-- 20261130021325_pnm_series_borgata_december_location.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        1 (catalog data only; no schema change)
-- AUTHOR:      Claude (Poker Near Me audit, 2026-11-29 evening, Central)
-- AFFECTS:     public.poker_series row 1377 venue_name/city/state (fill only)
-- IRREVERSIBLE: no (rollback below)
--
-- WHY:
--   Every PokerAtlas-collected series now gets its room and "City, ST" from
--   its own page header when the collector reads it (#3432). 42 of the 43
--   upcoming ones were filled that way on 2026-11-29. The December Deep
--   Stack Series at Borgata was the one left: PokerAtlas has since taken its
--   schedule down, so the collector waits for it to be republished and
--   writes nothing, and the Series tab showed "Location TBD". Its page
--   header, read live on 2026-11-29, prints "Dec 7 - 12, 2026" over
--   "Borgata Hotel Casino & Spa" and "Atlantic City, NJ". Only empty fields
--   are filled; the collector's next read writes the same values.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
UPDATE public.poker_series
   SET venue_name = 'Borgata Hotel Casino & Spa', city = 'Atlantic City', state = 'NJ',
       updated_at = now()
 WHERE id = 1377 AND series_uid = 'pa_december-deep-stack-series-borgata-atlantic-city-2026'
   AND coalesce(venue_name, '') = '' AND coalesce(city, '') = '' AND coalesce(state, '') = '';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.poker_series WHERE id = 1377
                  AND venue_name = 'Borgata Hotel Casino & Spa'
                  AND city = 'Atlantic City' AND state = 'NJ') THEN
    RAISE EXCEPTION 'Borgata December Deep Stack location not filled';
  END IF;
END $$;
COMMIT;

-- ROLLBACK:
-- UPDATE public.poker_series SET venue_name = NULL, city = NULL, state = NULL WHERE id = 1377;
