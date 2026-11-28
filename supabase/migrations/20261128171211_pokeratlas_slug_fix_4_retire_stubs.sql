-- ═══════════════════════════════════════════════════════════════════════
-- 20261128170300_pokeratlas_slug_fix_4_retire_stubs.sql
-- ═══════════════════════════════════════════════════════════════════════
-- Part of the PokerAtlas slug fix in six parts (20261128170000 .. 170500).
-- The full WHY, the rule, the 110-row classification and the lists are in
-- the header of 20261128170000_pokeratlas_slug_fix_1_staging.sql.
-- THIS PART: runs the full pre-flight against the staged lists, then retires the 6 hidden stubs (3375, 3399, 3438, 3406, 3439, 3377) into their listed rooms, logged in venue_duplicate_retirement_log and venue_directory_enrichment_log.
-- DDL: no
-- ORDER: after 20261128170200; refuses to run out of order or twice.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  v_n integer;
  v_hits bigint;
  r record;
BEGIN
  IF to_regclass('public.venue_slug_fix_20261128') IS NULL OR to_regclass('public.venue_slug_fix_stub_20261128') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: install 20261128170000 first';
  END IF;
  IF (SELECT count(*) FROM public.venue_slug_fix_20261128) <> 88 OR (SELECT count(*) FROM public.venue_slug_fix_stub_20261128) <> 6 THEN
    RAISE EXCEPTION 'pre-flight failed: staging is not complete (88 corrections, 6 stubs); install 20261128170100 and 20261128170200 first';
  END IF;

  IF to_regprocedure('public.fn_pokeratlas_catalog_games(text)') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: public.fn_pokeratlas_catalog_games(text) is missing; install 20261128050500 first';
  END IF;

  IF EXISTS (SELECT 1 FROM public.venue_directory_enrichment_log
              WHERE reason LIKE '%20261128170300%' OR reason LIKE '%20261128170400%') THEN
    RAISE EXCEPTION 'pre-flight failed: 20261128170300 already ran';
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
   WHERE v.canonical_venue_id IS NULL AND v.id <> f.venue_id AND v.id NOT IN (SELECT stub_id FROM public.venue_slug_fix_stub_20261128);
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

  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_stub_20261128 s
    JOIN public.poker_venues v ON v.id = s.stub_id
    JOIN public.poker_venues c ON c.id = s.canonical_id
    JOIN public.venue_slug_fix_20261128 f ON f.venue_id = s.canonical_id AND f.new_slug = s.slug
   WHERE v.name = s.stub_name AND v.city = s.city AND v.state = s.state
     AND c.city = s.city AND c.state = s.state
     AND lower(btrim(v.pokeratlas_slug)) = s.slug
     AND (v.pokeratlas_url IS NULL OR public.pnm_pokeratlas_room_slug(v.pokeratlas_url) = s.slug)
     AND v.address IS NULL AND v.latitude IS NULL AND v.longitude IS NULL
     AND v.is_suppressed IS TRUE AND v.canonical_venue_id IS NULL AND v.retired_at IS NULL;
  IF v_n <> 6 THEN
    RAISE EXCEPTION 'pre-flight failed: expected 6 hidden stubs as probed, found %', v_n;
  END IF;
  IF EXISTS (SELECT 1 FROM public.venue_duplicate_retirement_log l
               JOIN public.venue_slug_fix_stub_20261128 s ON l.retired_venue_id IN (s.stub_id, s.canonical_id) OR l.canonical_venue_id = s.stub_id)
     OR EXISTS (SELECT 1 FROM public.poker_venues WHERE canonical_venue_id IN (SELECT stub_id FROM public.venue_slug_fix_stub_20261128)) THEN
    RAISE EXCEPTION 'pre-flight failed: a stub or its room already has retirement history';
  END IF;

  FOR r IN
    SELECT c.table_name, c.column_name
      FROM information_schema.columns c
      JOIN information_schema.tables tb USING (table_schema, table_name)
     WHERE c.table_schema = 'public' AND tb.table_type = 'BASE TABLE'
       AND (c.column_name ~ '(^|_)venue_id$' OR c.column_name IN ('poker_venue_id', 'room_id'))
       AND c.data_type IN ('integer', 'bigint', 'text')
       AND c.table_name NOT IN ('venue_location_integrity_state', 'venue_location_integrity_log',
                                'venue_directory_enrichment_log', 'venue_duplicate_retirement_log',
                                'poker_venues', 'venue_slug_fix_20261128', 'venue_slug_fix_stub_20261128')
  LOOP
    EXECUTE format('SELECT count(*) FROM public.%I WHERE %I::text IN (SELECT stub_id::text FROM public.venue_slug_fix_stub_20261128)',
                   r.table_name, r.column_name) INTO v_hits;
    IF v_hits <> 0 THEN
      RAISE EXCEPTION 'pre-flight failed: %.% references a stub being retired (% rows); decide repointing first',
        r.table_name, r.column_name, v_hits;
    END IF;
  END LOOP;
END $$;

DO $$
DECLARE
  v_n integer;
BEGIN
  INSERT INTO public.venue_duplicate_retirement_log
    (retired_venue_id, canonical_venue_id, actor_id, reason, before_record)
  SELECT s.stub_id, s.canonical_id, NULL, s.reason, to_jsonb(v)
    FROM public.venue_slug_fix_stub_20261128 s JOIN public.poker_venues v ON v.id = s.stub_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 6 THEN
    RAISE EXCEPTION 'retirement log wrote % rows, expected 6', v_n;
  END IF;

  INSERT INTO public.venue_directory_enrichment_log
    (venue_id, actor_id, reason, source_url, confidence, before_record, after_record)
  SELECT s.stub_id, NULL, s.reason, 'https://www.pokeratlas.com/poker-room/' || s.slug, 1,
         jsonb_build_object('canonical_venue_id', v.canonical_venue_id, 'is_active', v.is_active,
                            'is_suppressed', v.is_suppressed),
         jsonb_build_object('canonical_venue_id', s.canonical_id, 'is_active', false, 'is_suppressed', true)
    FROM public.venue_slug_fix_stub_20261128 s JOIN public.poker_venues v ON v.id = s.stub_id;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 6 THEN
    RAISE EXCEPTION 'stub enrichment log wrote % rows, expected 6', v_n;
  END IF;

  UPDATE public.poker_venues v
     SET canonical_venue_id = s.canonical_id, is_active = false, is_suppressed = true,
         retired_at = now(), retired_by = NULL, retired_reason = s.reason,
         location_integrity_revision = clock_timestamp()
    FROM public.venue_slug_fix_stub_20261128 s
   WHERE v.id = s.stub_id AND v.canonical_venue_id IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  IF v_n <> 6 THEN
    RAISE EXCEPTION 'retired % stubs, expected 6', v_n;
  END IF;
END $$;

DO $$
DECLARE
  v_n integer;
BEGIN
  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_stub_20261128 s JOIN public.poker_venues v ON v.id = s.stub_id
   WHERE v.canonical_venue_id = s.canonical_id AND v.is_active IS FALSE AND v.is_suppressed IS TRUE
     AND v.retired_at IS NOT NULL AND v.retired_reason = s.reason;
  IF v_n <> 6 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % of 6 stubs retired into their room', v_n;
  END IF;
  SELECT count(*) INTO v_n
    FROM public.venue_duplicate_retirement_log l
    JOIN public.venue_slug_fix_stub_20261128 s ON s.stub_id = l.retired_venue_id AND s.canonical_id = l.canonical_venue_id;
  IF v_n <> 6 THEN
    RAISE EXCEPTION 'post-apply assertion failed: % retirement log rows, expected 6', v_n;
  END IF;
  IF (SELECT count(*) FROM public.venue_directory_enrichment_log WHERE reason LIKE '%20261128170300%') <> 6 THEN
    RAISE EXCEPTION 'post-apply assertion failed: expected 6 enrichment log rows from 20261128170300';
  END IF;
END $$;

COMMIT;

-- ROLLBACK (after 20261128170400's rollback; the rooms must give their slugs back first):
-- UPDATE public.poker_venues v
--    SET canonical_venue_id = NULL, is_active = true, is_suppressed = true,
--        retired_at = NULL, retired_by = NULL, retired_reason = NULL,
--        location_integrity_revision = clock_timestamp()
--   FROM public.venue_duplicate_retirement_log l
--  WHERE l.retired_venue_id = v.id AND l.reason LIKE '%20261128170300%'
--    AND v.canonical_venue_id = l.canonical_venue_id;
-- The log rows are audit history; keep them.
