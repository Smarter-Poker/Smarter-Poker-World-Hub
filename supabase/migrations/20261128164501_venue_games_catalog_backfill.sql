-- ═══════════════════════════════════════════════════════════════════════
-- 20261128164501_venue_games_catalog_backfill.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (r3-data); installed by the r5 coordinator
-- AFFECTS:     poker_venues.games_offered (58 rows filled);
--              venue_directory_enrichment_log (+58 rows)
-- IRREVERSIBLE: no (rollback at the bottom)
--
-- INSTALLED:   2026-11-28 16:45:01 UTC as 20261128164501; originally written as
--              supabase/migrations/20261128050500_venue_games_from_pokeratlas_catalog.sql (branch wip/claude/r3-data),
--              part 3 of 3 (backfill).
-- SPLIT: the original single file was installed as three migrations,
--   20261128164243 (mapping functions), 20261128164318 (fill trigger) and
--   20261128164501 (backfill), because the database client cancelled the
--   confirmation prompt for the large single file automatically before it
--   ran. The installed text has its comments stripped and no explicit
--   BEGIN/COMMIT (each apply_migration call is one transaction). The three
--   parts were installed in this order, so the trigger existed before the
--   backfill read the board.
--
-- WHY:
--   poker_venues.games_offered was only ever written by one-off seed and
--   expansion scripts. pokeratlas-live-daemon.py, the collector that
--   actually reads each room's PokerAtlas page, saves the room's game list
--   to venue_live_tables (observation_kind = 'catalog', source =
--   'pokeratlas', bravo_slug = 'pa-' || pokeratlas_slug) and never touches
--   poker_venues. So every room added after the seed era (ids 3348+) was
--   listed with an empty games_offered even when its own PokerAtlas game
--   list was sitting in venue_live_tables: on 2026-11-28 162 listed rows
--   had no games, and 42 of the 72 that are rooms (not tour/series rows)
--   had a matching catalog.
--
-- HOW (high level):
--   * One-time backfill: every row whose games_offered is empty and whose
--     PokerAtlas catalog maps to at least one game is filled by the same
--     rule as the trigger, with the same provenance row.
--   * Proved in a rolled-back transaction on 2026-11-28 04:3x UTC: 58 rows
--     in all, 43 of them listed (is_active AND NOT is_suppressed). By the
--     install the board had moved by one listed row: the first attempt with
--     58/43 aborted on its own pre-check and applied nothing, the counts
--     were re-read with SELECTs (58 rows, 44 listed) and the installed text
--     asserts 58/44. The block aborts if the board moves again.
--   * Ends with a short mapping and trigger assertion (four of the original
--     thirty cases); the full set is in the test.
--
-- Everything below the closing banner, up to the ROLLBACK banner, is the
-- exact installed text from supabase_migrations.schema_migrations.statements.
-- ═══════════════════════════════════════════════════════════════════════
DO $$
DECLARE
  v_expected_all constant integer := 58;
  v_expected_listed constant integer := 44;
  v_all integer; v_listed integer; v_logged integer;
BEGIN
  CREATE TEMP TABLE _games_backfill ON COMMIT DROP AS
  SELECT v.id, v.pokeratlas_slug, v.games_offered AS before_games,
         coalesce(v.is_active, false) AND NOT coalesce(v.is_suppressed, false) AS listed,
         public.fn_pokeratlas_catalog_games('pa-' || v.pokeratlas_slug) AS games
    FROM public.poker_venues v
   WHERE v.pokeratlas_slug IS NOT NULL AND coalesce(cardinality(v.games_offered), 0) = 0;
  DELETE FROM _games_backfill WHERE cardinality(games) = 0;
  SELECT count(*), count(*) FILTER (WHERE listed) INTO v_all, v_listed FROM _games_backfill;
  IF v_all <> v_expected_all OR v_listed <> v_expected_listed THEN
    RAISE EXCEPTION 'backfill pre-check failed: % rows (% listed), probe proved % (% listed)', v_all, v_listed, v_expected_all, v_expected_listed;
  END IF;
  UPDATE public.poker_venues v SET games_offered = b.games FROM _games_backfill b
   WHERE v.id = b.id AND coalesce(cardinality(v.games_offered), 0) = 0;
  GET DIAGNOSTICS v_all = ROW_COUNT;
  IF v_all <> v_expected_all THEN RAISE EXCEPTION 'backfill updated % rows, expected %', v_all, v_expected_all; END IF;
  INSERT INTO public.venue_directory_enrichment_log
    (venue_id, actor_id, reason, source_url, confidence, before_record, after_record)
  SELECT b.id, NULL,
         'games_offered backfilled from the room''s saved PokerAtlas game catalog (venue_live_tables, observation_kind=catalog), migration 20261128050500',
         'https://www.pokeratlas.com/poker-room/' || b.pokeratlas_slug, 0.9,
         jsonb_build_object('games_offered', b.before_games),
         jsonb_build_object('games_offered', b.games, 'source', 'pokeratlas_catalog')
    FROM _games_backfill b;
  GET DIAGNOSTICS v_logged = ROW_COUNT;
  IF v_logged <> v_expected_all THEN RAISE EXCEPTION 'backfill logged % provenance rows, expected %', v_logged, v_expected_all; END IF;
  IF EXISTS (SELECT 1 FROM public.poker_venues v WHERE v.pokeratlas_slug IS NOT NULL
               AND coalesce(cardinality(v.games_offered), 0) = 0
               AND cardinality(public.fn_pokeratlas_catalog_games('pa-' || v.pokeratlas_slug)) > 0) THEN
    RAISE EXCEPTION 'backfill left a row empty that its catalog could fill';
  END IF;
  IF EXISTS (SELECT 1 FROM _games_backfill b JOIN public.poker_venues v ON v.id = b.id WHERE v.games_offered IS DISTINCT FROM b.games) THEN
    RAISE EXCEPTION 'backfill readback differs from the catalog mapping';
  END IF;
  IF public.fn_pokeratlas_catalog_game_family('1/2 No Limit Holdem') IS DISTINCT FROM 'NLH'
     OR public.fn_pokeratlas_catalog_game_family('5/5 Pot Limit Omaha Hi') IS DISTINCT FROM 'PLO'
     OR public.fn_pokeratlas_catalog_game_family('4/8 Omaha8/Stud8') IS DISTINCT FROM 'Mixed'
     OR public.fn_pokeratlas_catalog_game_family('1/2 No Limit Short Deck (6+)') IS NOT NULL
     OR NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname = 'trg_venue_games_from_pokeratlas_catalog') THEN
    RAISE EXCEPTION 'post-apply assertion failed: mapping or trigger';
  END IF;
END $$;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (from the original 20261128050500; paste into a new _revert_
-- migration). Revert in reverse order: backfill, trigger, functions.
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- -- Filled rows are recorded in venue_directory_enrichment_log
-- -- (reason LIKE 'games_offered % PokerAtlas game catalog%'); restore with
-- UPDATE poker_venues v SET games_offered = NULL FROM venue_directory_enrichment_log l
--  WHERE l.venue_id = v.id AND l.reason LIKE 'games_offered % PokerAtlas game catalog%'
--    AND v.games_offered = ARRAY(SELECT jsonb_array_elements_text(l.after_record->'games_offered'));
-- COMMIT;
