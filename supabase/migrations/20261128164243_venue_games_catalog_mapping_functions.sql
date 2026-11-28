-- ═══════════════════════════════════════════════════════════════════════
-- 20261128164243_venue_games_catalog_mapping_functions.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (r3-data); installed by the r5 coordinator
-- AFFECTS:     functions fn_pokeratlas_catalog_game_family(text),
--              fn_pokeratlas_catalog_games(text)
-- IRREVERSIBLE: no (rollback at the bottom)
--
-- INSTALLED:   2026-11-28 16:42:43 UTC as 20261128164243; originally written as
--              supabase/migrations/20261128050500_venue_games_from_pokeratlas_catalog.sql (branch wip/claude/r3-data),
--              part 1 of 3 (mapping functions).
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
--   * fn_pokeratlas_catalog_game_family maps one PokerAtlas catalog game
--     name ("2/5 Pot Limit Omaha Hi") to the directory vocabulary already
--     in games_offered (NLH, PLO, Limit HE, Limit Omaha, Big O, 7-Stud,
--     Mixed). Anything else (Short Deck, Pineapple, Badugi, Draw, ...)
--     maps to NULL and is left out, never guessed.
--   * fn_pokeratlas_catalog_games(slug) returns the ordered, de-duplicated
--     families of the room's saved catalog rows.
--   * The original file's 30-case mapping assertion is not part of the
--     installed text; it lives in
--     __tests__/venue-directory-data-root-postgres.test.mjs and runs against
--     this file's functions on a scratch PostgreSQL cluster. The backfill
--     part (20261128164501) re-asserts four of the cases in production.
--
-- Everything below the closing banner, up to the ROLLBACK banner, is the
-- exact installed text from supabase_migrations.schema_migrations.statements.
-- ═══════════════════════════════════════════════════════════════════════
CREATE OR REPLACE FUNCTION public.fn_pokeratlas_catalog_game_family(p_game_name text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public, extensions AS $$
DECLARE
  g text := lower(trim(regexp_replace(coalesce(p_game_name, ''), '^[0-9$/,. kK-]+\s*', '')));
  g_no_split text;
BEGIN
  IF g = '' THEN RETURN NULL; END IF;
  g_no_split := replace(replace(replace(g, '8/b', ''), 'hi/lo', ''), 'hi-lo', '');
  IF g ~ 'mix' OR g ~ 'dealer' OR g_no_split ~ '/' THEN RETURN 'Mixed'; END IF;
  IF g ~ '(short deck|pineapple|chinese|badugi|draw|2-7|a-5|mexican)' THEN RETURN NULL; END IF;
  IF g ~ 'big o' THEN RETURN 'Big O'; END IF;
  IF g ~ '(stud|razz)' THEN RETURN '7-Stud'; END IF;
  IF g ~ '(hold''?em|holdem|nlhe|\mnlh\M)' THEN
    IF g ~ '(no limit|\mnlhe?\M)' THEN RETURN 'NLH'; END IF;
    IF g ~ 'pot limit' THEN RETURN NULL; END IF;
    IF g ~ 'limit' THEN RETURN 'Limit HE'; END IF;
    RETURN NULL;
  END IF;
  IF g ~ '(omaha|\mplo\M)' THEN
    IF g ~ '(pot limit|\mplo\M)' THEN RETURN 'PLO'; END IF;
    IF g ~ 'no limit' THEN RETURN NULL; END IF;
    IF g ~ 'limit' THEN RETURN 'Limit Omaha'; END IF;
    RETURN NULL;
  END IF;
  RETURN NULL;
END;
$$;
COMMENT ON FUNCTION public.fn_pokeratlas_catalog_game_family(text) IS
  'Maps one PokerAtlas catalog game name to the poker_venues.games_offered vocabulary (NLH, PLO, Limit HE, Limit Omaha, Big O, 7-Stud, Mixed); NULL for anything else. 20261128050500.';

CREATE OR REPLACE FUNCTION public.fn_pokeratlas_catalog_games(p_bravo_slug text)
RETURNS text[] LANGUAGE sql STABLE SET search_path = public, extensions AS $$
  SELECT coalesce(array_agg(f ORDER BY array_position(
           ARRAY['NLH','PLO','Limit HE','Limit Omaha','Big O','7-Stud','Mixed'], f)), ARRAY[]::text[])
    FROM (SELECT DISTINCT public.fn_pokeratlas_catalog_game_family(t.game_name) AS f
            FROM public.venue_live_tables t
           WHERE t.bravo_slug = p_bravo_slug AND t.source = 'pokeratlas' AND t.observation_kind = 'catalog') fam
   WHERE f IS NOT NULL;
$$;
COMMENT ON FUNCTION public.fn_pokeratlas_catalog_games(text) IS
  'Ordered games_offered families of one room''s saved PokerAtlas catalog (venue_live_tables, observation_kind=catalog). 20261128050500.';

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK (from the original 20261128050500; paste into a new _revert_
-- migration). Revert in reverse order: backfill, trigger, functions.
-- ═══════════════════════════════════════════════════════════════════════
-- BEGIN;
-- DROP FUNCTION IF EXISTS public.fn_pokeratlas_catalog_games(text);
-- DROP FUNCTION IF EXISTS public.fn_pokeratlas_catalog_game_family(text);
-- COMMIT;
