-- ═══════════════════════════════════════════════════════════════════════
-- 20261128170400_pokeratlas_slug_fix_5_slugs_and_games.sql
-- ═══════════════════════════════════════════════════════════════════════
-- Part of the PokerAtlas slug fix in six parts (20261128170000 .. 170500).
-- The full WHY, the rule, the 110-row classification and the lists are in
-- the header of 20261128170000_pokeratlas_slug_fix_1_staging.sql.
-- THIS PART: runs the pre-flight again, sets the 88 slugs with provenance, fills empty games_offered from the catalog (the 2 corrected rows 3348 and 3433, plus any of 20261128080000's six still empty), and asserts the result: 88 rows on their own page slug, exactly 22 listed rows still different.
-- DDL: no
-- ORDER: after 20261128170300; refuses to run out of order or twice.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  v_n integer;
BEGIN
  IF to_regclass('public.venue_slug_fix_20261128') IS NULL OR to_regclass('public.venue_slug_fix_stub_20261128') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: install 20261128170000 first';
  END IF;
  IF (SELECT count(*) FROM public.venue_slug_fix_20261128) <> 88 OR (SELECT count(*) FROM public.venue_slug_fix_stub_20261128) <> 6 THEN
    RAISE EXCEPTION 'pre-flight failed: staging is not complete (88 corrections, 6 stubs); install 20261128170100 and 20261128170200 first';
  END IF;

  IF (SELECT count(*) FROM public.venue_duplicate_retirement_log WHERE reason LIKE '%20261128170300%') <> 6
     OR (SELECT count(*) FROM public.poker_venues
          WHERE id IN (SELECT stub_id FROM public.venue_slug_fix_stub_20261128) AND canonical_venue_id IS NOT NULL) <> 6 THEN
    RAISE EXCEPTION 'pre-flight failed: install 20261128170300 first';
  END IF;
  IF EXISTS (SELECT 1 FROM public.venue_directory_enrichment_log WHERE reason LIKE '%20261128170400%') THEN
    RAISE EXCEPTION 'pre-flight failed: 20261128170400 already ran';
  END IF;

  PERFORM 1 FROM public.poker_venues
   WHERE id IN (SELECT venue_id FROM public.venue_slug_fix_20261128)
      OR id IN (SELECT stub_id FROM public.venue_slug_fix_stub_20261128)
      OR id IN (3352, 3383, 3397, 3398, 3402, 3413)
   ORDER BY id
     FOR UPDATE;

  SELECT count(*) INTO v_n
    FROM public.poker_venues v
   WHERE coalesce(v.is_active, true) AND NOT coalesce(v.is_suppressed, false)
     AND v.canonical_venue_id IS NULL
     AND public.pnm_pokeratlas_room_slug(v.pokeratlas_url) IS NOT NULL
     AND lower(btrim(v.pokeratlas_slug)) IS DISTINCT FROM public.pnm_pokeratlas_room_slug(v.pokeratlas_url);
  IF v_n <> 110 THEN
    RAISE EXCEPTION 'pre-flight failed: expected 110 listed rows with a slug that is not their own page''s, found %; re-probe', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_20261128 f
    JOIN public.poker_venues v ON v.id = f.venue_id
   WHERE v.name = f.room_name
     AND v.pokeratlas_slug IS NOT DISTINCT FROM f.old_slug
     AND public.pnm_pokeratlas_room_slug(v.pokeratlas_url) = f.new_slug
     AND v.canonical_venue_id IS NULL
     AND coalesce(v.is_active, true) AND NOT coalesce(v.is_suppressed, false);
  IF v_n <> 88 THEN
    RAISE EXCEPTION 'pre-flight failed: expected 88 listed rows as probed, found %', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_20261128 f
   WHERE f.catalog_name IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.venue_live_tables t
                  WHERE t.bravo_slug = 'pa-' || f.new_slug AND t.source = 'pokeratlas'
                    AND t.observation_kind = 'catalog' AND t.venue_name = f.catalog_name);
  IF v_n <> 84 THEN
    RAISE EXCEPTION 'pre-flight failed: expected the probed catalog name under 84 new slugs, found %', v_n;
  END IF;
  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_20261128 f
   WHERE EXISTS (SELECT 1 FROM public.venue_live_tables t
                  WHERE t.bravo_slug = 'pa-' || f.new_slug AND t.source = 'pokeratlas'
                    AND t.observation_kind = 'catalog' AND t.venue_name IS DISTINCT FROM f.catalog_name);
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'pre-flight failed: % new slugs now have a catalog under another name; re-probe', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_20261128 f
   WHERE f.old_slug IS NOT NULL
     AND EXISTS (SELECT 1 FROM public.venue_live_tables t WHERE t.bravo_slug = 'pa-' || f.old_slug);
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'pre-flight failed: % current slugs now have saved PokerAtlas data; re-probe', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.poker_venues v
    JOIN public.venue_slug_fix_20261128 f ON lower(btrim(v.pokeratlas_slug)) = f.new_slug
   WHERE v.canonical_venue_id IS NULL AND v.id <> f.venue_id;
  IF v_n <> 0 THEN
    RAISE EXCEPTION 'pre-flight failed: % other unretired rows hold a new slug', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_20261128 f
    JOIN public.poker_venues v ON v.id = f.venue_id
   WHERE coalesce(cardinality(v.games_offered), 0) = 0
     AND cardinality(public.fn_pokeratlas_catalog_games('pa-' || f.new_slug)) > 0;
  IF v_n <> 2 THEN
    RAISE EXCEPTION 'pre-flight failed: expected 2 corrected rows with empty games and a catalog (3348, 3433), found %', v_n;
  END IF;
END $$;

DO $$
DECLARE
  v_n integer;
BEGIN
  INSERT INTO public.venue_directory_enrichment_log
    (venue_id, actor_id, reason, source_url, confidence, before_record, after_record)
  SELECT f.venue_id, NULL,
         left('pokeratlas_slug corrected to the slug of the room''s own PokerAtlas page (its pokeratlas_url), which PokerAtlas names "'
           || coalesce(f.catalog_name, f.slug_map_name) || '". Migration 20261128170400.', 500),
         'https://www.pokeratlas.com/poker-room/' || f.new_slug,
         CASE WHEN f.catalog_name IS NULL THEN 0.9 ELSE 1 END,
         jsonb_build_object('pokeratlas_slug', f.old_slug),
         jsonb_build_object('pokeratlas_slug', f.new_slug,
                            'source', CASE WHEN f.catalog_name IS NULL THEN 'url+slug_map' ELSE 'url+catalog' END)
    FROM public.venue_slug_fix_20261128 f;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 88 THEN
    RAISE EXCEPTION 'slug provenance wrote % rows, expected 88', v_n;
  END IF;

  UPDATE public.poker_venues v
     SET pokeratlas_slug = f.new_slug
    FROM public.venue_slug_fix_20261128 f
   WHERE v.id = f.venue_id AND v.pokeratlas_slug IS NOT DISTINCT FROM f.old_slug;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 88 THEN
    RAISE EXCEPTION 'corrected % slugs, expected 88', v_n;
  END IF;

  CREATE TEMP TABLE _pa_slug_games ON COMMIT DROP AS
  SELECT v.id, v.pokeratlas_slug, v.games_offered AS before_games,
         public.fn_pokeratlas_catalog_games('pa-' || v.pokeratlas_slug) AS games
    FROM public.poker_venues v
   WHERE (v.id IN (SELECT venue_id FROM public.venue_slug_fix_20261128) OR v.id IN (3352, 3383, 3397, 3398, 3402, 3413))
     AND coalesce(cardinality(v.games_offered), 0) = 0;
  DELETE FROM _pa_slug_games WHERE cardinality(games) = 0;
  IF (SELECT count(*) FROM _pa_slug_games WHERE id IN (SELECT venue_id FROM public.venue_slug_fix_20261128)) <> 2 THEN
    RAISE EXCEPTION 'games fill did not find exactly the 2 corrected rows (3348, 3433)';
  END IF;

  UPDATE public.poker_venues v
     SET games_offered = g.games
    FROM _pa_slug_games g
   WHERE v.id = g.id AND coalesce(cardinality(v.games_offered), 0) = 0;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> (SELECT count(*) FROM _pa_slug_games) THEN
    RAISE EXCEPTION 'games fill updated % rows, not the % found', v_n, (SELECT count(*) FROM _pa_slug_games);
  END IF;

  INSERT INTO public.venue_directory_enrichment_log
    (venue_id, actor_id, reason, source_url, confidence, before_record, after_record)
  SELECT g.id, NULL,
         'games_offered backfilled from the room''s saved PokerAtlas game catalog (venue_live_tables, observation_kind=catalog) after its slug was corrected, migration 20261128170400',
         'https://www.pokeratlas.com/poker-room/' || g.pokeratlas_slug, 0.9,
         jsonb_build_object('games_offered', g.before_games),
         jsonb_build_object('games_offered', g.games, 'source', 'pokeratlas_catalog')
    FROM _pa_slug_games g;
END $$;

DO $$
DECLARE
  v_n integer;
  v_games integer;
BEGIN
  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_20261128 f JOIN public.poker_venues v ON v.id = f.venue_id
   WHERE v.pokeratlas_slug = f.new_slug
     AND public.pnm_pokeratlas_room_slug(v.pokeratlas_url) = v.pokeratlas_slug
     AND v.canonical_venue_id IS NULL
     AND coalesce(v.is_active, true) AND NOT coalesce(v.is_suppressed, false);
  IF v_n <> 88 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % of 88 listed rows carry their own page slug', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.poker_venues v
   WHERE coalesce(v.is_active, true) AND NOT coalesce(v.is_suppressed, false)
     AND v.canonical_venue_id IS NULL
     AND public.pnm_pokeratlas_room_slug(v.pokeratlas_url) IS NOT NULL
     AND lower(btrim(v.pokeratlas_slug)) IS DISTINCT FROM public.pnm_pokeratlas_room_slug(v.pokeratlas_url);
  IF v_n <> 22 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % listed rows still differ from their own page, expected 22', v_n;
  END IF;

  SELECT count(*) INTO v_n
    FROM public.poker_venues v JOIN public.venue_slug_fix_20261128 f ON lower(btrim(v.pokeratlas_slug)) = f.new_slug
   WHERE v.canonical_venue_id IS NULL;
  IF v_n <> 88 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % unretired holders of the 88 new slugs, expected 88', v_n;
  END IF;

  IF EXISTS (SELECT 1 FROM public.poker_venues v
              WHERE (v.id IN (SELECT venue_id FROM public.venue_slug_fix_20261128) OR v.id IN (3352, 3383, 3397, 3398, 3402, 3413))
                AND coalesce(cardinality(v.games_offered), 0) = 0
                AND cardinality(public.fn_pokeratlas_catalog_games('pa-' || v.pokeratlas_slug)) > 0) THEN
    RAISE EXCEPTION 'post-apply assertion failed: a corrected row is still empty although its catalog can fill it';
  END IF;
  IF EXISTS (SELECT 1 FROM _pa_slug_games g JOIN public.poker_venues v ON v.id = g.id
              WHERE v.games_offered IS DISTINCT FROM g.games) THEN
    RAISE EXCEPTION 'post-apply assertion failed: games readback differs from the catalog mapping';
  END IF;

  SELECT count(*) INTO v_games FROM _pa_slug_games;
  SELECT count(*) INTO v_n FROM public.venue_directory_enrichment_log WHERE reason LIKE '%20261128170400%';
  IF v_n <> 88 + v_games THEN
    RAISE EXCEPTION 'post-apply assertion failed: % enrichment log rows, expected % (88 + % games)', v_n, 88 + v_games, v_games;
  END IF;
END $$;

COMMIT;

-- ROLLBACK (paste into a new _revert_ migration, then 20261128170300's):
-- UPDATE public.poker_venues v SET games_offered = NULL
--   FROM public.venue_directory_enrichment_log l
--  WHERE l.venue_id = v.id AND l.reason LIKE 'games_offered backfilled%20261128170400%'
--    AND v.games_offered = ARRAY(SELECT jsonb_array_elements_text(l.after_record->'games_offered'));
-- UPDATE public.poker_venues v SET pokeratlas_slug = l.before_record->>'pokeratlas_slug'
--   FROM public.venue_directory_enrichment_log l
--  WHERE l.venue_id = v.id AND l.reason LIKE 'pokeratlas_slug corrected%20261128170400%'
--    AND v.pokeratlas_slug = l.after_record->>'pokeratlas_slug';
-- The log rows are audit history; keep them.
