-- ═══════════════════════════════════════════════════════════════════════
-- 20261129231312_pnm_series_december_january_windows.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        1 (catalog data only; no schema change)
-- AUTHOR:      Claude (Poker Near Me audit, 2026-11-29)
-- AFFECTS:     public.poker_series start_date/end_date for 6 rows
-- IRREVERSIBLE: no (rollback below)
--
-- WHY:
--   PokerAtlas prints no year on series event rows, and the series collector
--   stamped every row with one year. Six December-into-January series were
--   therefore stored as running January 1 to December 31 2026: their January
--   2027 events were dated January 2026. Fixing /api/poker/series so that
--   "upcoming" includes series already under way would have listed all six as
--   running all year. Each corrected window is its own events: first December
--   (or October) row to last January/February row, one year later (Kelowna Cup
--   also matches its PokerAtlas listing card, Oct 30 - Feb 26, 2027).
--   The collector fix in the same PR (series_event_date) re-dates the events
--   themselves on the next run and retires the wrong rows.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
UPDATE public.poker_series SET start_date = '2026-12-21', end_date = '2027-01-07' WHERE id = 1309 AND series_uid = 'pa_new-years-extravaganza-venetian-las-vegas-2017' AND start_date = '2026-01-01' AND end_date = '2026-12-31';
UPDATE public.poker_series SET start_date = '2026-10-30', end_date = '2027-02-26' WHERE id = 1330 AND series_uid = 'pa_kelowna-cup-chances-casino-kelowna-2026' AND start_date = '2026-01-08' AND end_date = '2026-12-18';
UPDATE public.poker_series SET start_date = '2026-12-26', end_date = '2027-01-10' WHERE id = 1387 AND series_uid = 'pa_2026-tch-houston-trailblazer-season-iii-texas-card-house-houston-2026' AND start_date = '2026-01-01' AND end_date = '2026-12-31';
UPDATE public.poker_series SET start_date = '2026-12-26', end_date = '2027-01-11' WHERE id = 1388 AND series_uid = 'pa_the-gardens-winter-series-the-gardens-hawaiian-gardens-2026' AND start_date = '2026-01-01' AND end_date = '2026-12-31';
UPDATE public.poker_series SET start_date = '2026-12-30', end_date = '2027-01-03' WHERE id = 1390 AND series_uid = 'pa_2026-rpt-casino-state-championship-spirit-lake-casino-st-michael-2026' AND start_date = '2026-01-01' AND end_date = '2026-12-31';
UPDATE public.poker_series SET start_date = '2026-12-31', end_date = '2027-01-03' WHERE id = 1391 AND series_uid = 'pa_2027-new-years-silverado-casino-deadwood-2026' AND start_date = '2026-01-02' AND end_date = '2026-12-31';
DO $$
DECLARE fixed int;
BEGIN
  SELECT count(*) INTO fixed FROM public.poker_series WHERE
       (id = 1309 AND start_date = '2026-12-21' AND end_date = '2027-01-07')
    OR (id = 1330 AND start_date = '2026-10-30' AND end_date = '2027-02-26')
    OR (id = 1387 AND start_date = '2026-12-26' AND end_date = '2027-01-10')
    OR (id = 1388 AND start_date = '2026-12-26' AND end_date = '2027-01-11')
    OR (id = 1390 AND start_date = '2026-12-30' AND end_date = '2027-01-03')
    OR (id = 1391 AND start_date = '2026-12-31' AND end_date = '2027-01-03');
  IF fixed <> 6 THEN
    RAISE EXCEPTION 'series date repair incomplete: % of 6 rows corrected', fixed;
  END IF;
END $$;
COMMIT;

-- ROLLBACK:
-- UPDATE public.poker_series SET start_date = '2026-01-01', end_date = '2026-12-31' WHERE id IN (1309, 1387, 1388, 1390);
-- UPDATE public.poker_series SET start_date = '2026-01-08', end_date = '2026-12-18' WHERE id = 1330;
-- UPDATE public.poker_series SET start_date = '2026-01-02', end_date = '2026-12-31' WHERE id = 1391;
