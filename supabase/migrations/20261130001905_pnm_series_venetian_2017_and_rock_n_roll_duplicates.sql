-- ═══════════════════════════════════════════════════════════════════════
-- 20261130001905_pnm_series_venetian_2017_and_rock_n_roll_duplicates.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        1 (catalog data only; no schema change)
-- AUTHOR:      Claude (Poker Near Me audit, 2026-11-29 evening, Central)
-- AFFECTS:     public.poker_series rows 1309, 1021, 1349;
--              public.poker_events rows of series 1309 (36)
-- IRREVERSIBLE: no (rollback below)
--
-- WHY:
--   The Series tab listed two Venetian "New Year's Extravaganza" series and
--   two "2026 Rock 'n' Roll Poker Open" series.
--
--   1309 (pokeratlas.com/poker-tournament-series/new-years-extravaganza-
--   venetian-las-vegas-2017) is the 2017-18 edition. Read live on 2026-11-29:
--   its description says "December 21, 2017 - January 7, 2018" and the page
--   lists no events. Its 36 stored events are that edition's schedule
--   (Dec 21 - Jan 7). Migration 20261129231312 moved it to 2026-12-21 -
--   2027-01-07 by reading those events as this winter's, which made a
--   nine-year-old schedule show as upcoming beside the real one. The real
--   2026-27 schedule is 1385 (new-years-extravaganza-2027-venetian-las-
--   vegas-2026, header "Dec 24 - Jan 10, 2027", 49 events). 1309 is
--   suppressed and its events marked stale; the window is left as is because
--   a suppressed row is not served.
--
--   1021 is a hand-researched row for the Rock 'n' Roll Poker Open with no
--   events. 1349 is the same series collected from PokerAtlas (Seminole Hard
--   Rock Hollywood, Nov 17 - Dec 2, 106 servable events). 1021's tour tag
--   (SHRPO) moves to 1349 so the series stays grouped under its tour, and
--   1021 is suppressed. 1003 (the MSPT Main Event stop inside the series) is
--   a tour listing and stays.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
UPDATE public.poker_events SET data_quality = 'stale'
 WHERE series_uid = 'pa_new-years-extravaganza-venetian-las-vegas-2017'
   AND data_quality IN ('scraped_verified', 'scraped_inferred', 'manual_research');
UPDATE public.poker_series SET is_suppressed = true, updated_at = now()
 WHERE id = 1309 AND series_uid = 'pa_new-years-extravaganza-venetian-las-vegas-2017'
   AND coalesce(is_suppressed, false) = false;
UPDATE public.poker_series SET tour = 'SHRPO', tour_code = 'SHRPO', updated_at = now()
 WHERE id = 1349 AND series_uid = 'pa_2026-rock-n-roll-poker-open-hard-rock-hollywood-ft-lauderdale-2026'
   AND tour IS NULL AND tour_code IS NULL;
UPDATE public.poker_series SET is_suppressed = true, updated_at = now()
 WHERE id = 1021 AND series_uid IS NULL AND coalesce(events_count, 0) = 0
   AND coalesce(is_suppressed, false) = false;
DO $$
DECLARE live_events int; ok int;
BEGIN
  SELECT count(*) INTO live_events FROM public.poker_events
   WHERE series_uid = 'pa_new-years-extravaganza-venetian-las-vegas-2017'
     AND data_quality IN ('scraped_verified', 'scraped_inferred', 'manual_research');
  SELECT (SELECT count(*) FROM public.poker_series WHERE id = 1309 AND is_suppressed)::int
       + (SELECT count(*) FROM public.poker_series WHERE id = 1021 AND is_suppressed)::int
       + (SELECT count(*) FROM public.poker_series WHERE id = 1349 AND tour_code = 'SHRPO'
            AND coalesce(is_suppressed, false) = false)::int
       + (SELECT count(*) FROM public.poker_series WHERE id = 1385
            AND coalesce(is_suppressed, false) = false)::int
    INTO ok;
  IF live_events <> 0 OR ok <> 4 THEN
    RAISE EXCEPTION 'series duplicate repair incomplete: % servable 1309 events, % of 4 row conditions', live_events, ok;
  END IF;
END $$;
COMMIT;

-- ROLLBACK:
-- UPDATE public.poker_series SET is_suppressed = false WHERE id IN (1309, 1021);
-- UPDATE public.poker_series SET tour = NULL, tour_code = NULL WHERE id = 1349;
-- UPDATE public.poker_events SET data_quality = 'scraped_inferred'
--  WHERE series_uid = 'pa_new-years-extravaganza-venetian-las-vegas-2017' AND data_quality = 'stale';
--  (all 36 were scraped_inferred before this migration)
