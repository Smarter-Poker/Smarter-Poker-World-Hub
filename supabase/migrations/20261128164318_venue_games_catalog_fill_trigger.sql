-- ═══════════════════════════════════════════════════════════════════════
-- 20261128164318_venue_games_catalog_fill_trigger.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (r3-data); installed by the r5 coordinator
-- AFFECTS:     function fn_venue_games_from_pokeratlas_catalog();
--              trigger trg_venue_games_from_pokeratlas_catalog on
--              venue_live_tables
-- IRREVERSIBLE: no (rollback at the bottom)
--
-- INSTALLED:   2026-11-28 16:43:18 UTC as 20261128164318; originally written as
--              supabase/migrations/20261128050500_venue_games_from_pokeratlas_catalog.sql (branch wip/claude/r3-data),
--              part 2 of 3 (fill trigger).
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
--   * A statement-level AFTER INSERT trigger on venue_live_tables fills
--     games_offered ONLY where it is NULL or empty, ONLY for the rooms in
--     the inserted batch, and logs every fill to
--     venue_directory_enrichment_log with the PokerAtlas page as the
--     source. It never overwrites an existing list, never writes
--     last_verified_at (a catalog read is not a verification), and a
--     failure inside it is reported as a WARNING so it can never refuse
--     the collector's catalog write.
--
-- Everything below the closing banner, up to the ROLLBACK banner, is the
-- exact installed text from supabase_migrations.schema_migrations.statements.
-- ═══════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.fn_venue_games_from_pokeratlas_catalog()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
BEGIN
  BEGIN
    WITH slugs AS (
      SELECT DISTINCT n.bravo_slug FROM new_rows n
       WHERE n.source = 'pokeratlas' AND n.observation_kind = 'catalog' AND n.bravo_slug LIKE 'pa-%'
    ),
    targets AS (
      SELECT v.id, v.pokeratlas_slug, v.games_offered AS before_games,
             public.fn_pokeratlas_catalog_games(s.bravo_slug) AS games
        FROM slugs s JOIN public.poker_venues v ON 'pa-' || v.pokeratlas_slug = s.bravo_slug
       WHERE coalesce(cardinality(v.games_offered), 0) = 0
    ),
    filled AS (
      UPDATE public.poker_venues v SET games_offered = t.games
        FROM targets t
       WHERE v.id = t.id AND cardinality(t.games) > 0 AND coalesce(cardinality(v.games_offered), 0) = 0
      RETURNING v.id, t.pokeratlas_slug, t.before_games, t.games
    )
    INSERT INTO public.venue_directory_enrichment_log
      (venue_id, actor_id, reason, source_url, confidence, before_record, after_record)
    SELECT f.id, NULL,
           'games_offered filled from the room''s saved PokerAtlas game catalog (venue_live_tables, observation_kind=catalog)',
           'https://www.pokeratlas.com/poker-room/' || f.pokeratlas_slug, 0.9,
           jsonb_build_object('games_offered', f.before_games),
           jsonb_build_object('games_offered', f.games, 'source', 'pokeratlas_catalog')
      FROM filled f;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'venue games enrichment from PokerAtlas catalog skipped: % (%)', SQLERRM, SQLSTATE;
  END;
  RETURN NULL;
END;
$$;
COMMENT ON FUNCTION public.fn_venue_games_from_pokeratlas_catalog() IS
  'Statement trigger on venue_live_tables: fills EMPTY poker_venues.games_offered from the room''s PokerAtlas catalog and logs provenance. Never overwrites, never sets last_verified_at. 20261128050500.';
REVOKE ALL ON FUNCTION public.fn_venue_games_from_pokeratlas_catalog() FROM PUBLIC;
DROP TRIGGER IF EXISTS trg_venue_games_from_pokeratlas_catalog ON public.venue_live_tables;
CREATE TRIGGER trg_venue_games_from_pokeratlas_catalog
  AFTER INSERT ON public.venue_live_tables
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION public.fn_venue_games_from_pokeratlas_catalog();

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (from the original 20261128050500; paste into a new _revert_
-- migration). Revert in reverse order: backfill, trigger, functions.
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- DROP TRIGGER IF EXISTS trg_venue_games_from_pokeratlas_catalog ON public.venue_live_tables;
-- DROP FUNCTION IF EXISTS public.fn_venue_games_from_pokeratlas_catalog();
-- COMMIT;
