-- ═══════════════════════════════════════════════════════════════════════
-- 20261128170500_pokeratlas_slug_fix_6_drop_staging.sql
-- ═══════════════════════════════════════════════════════════════════════
-- Part of the PokerAtlas slug fix in six parts (20261128170000 .. 170500).
-- The full WHY, the rule, the 110-row classification and the lists are in
-- the header of 20261128170000_pokeratlas_slug_fix_1_staging.sql.
-- THIS PART: asserts the fix is done (6 stubs retired by 170300, 88 slugs set by 170400 and still in place), then drops the two staging relations.
-- DDL: yes. Run outside :50-:03 UTC.
-- ORDER: after 20261128170400; refuses to run out of order or twice.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;
SET LOCAL lock_timeout = '10s';
SET LOCAL statement_timeout = '60s';

DO $$
DECLARE
  v_n integer;
BEGIN
  IF to_regclass('public.venue_slug_fix_20261128') IS NULL OR to_regclass('public.venue_slug_fix_stub_20261128') IS NULL THEN
    RAISE EXCEPTION 'pre-flight failed: the staging relations are gone; 20261128170500 already ran or 20261128170000 never did';
  END IF;
  IF (SELECT count(*) FROM public.venue_directory_enrichment_log
       WHERE reason LIKE 'pokeratlas_slug corrected%20261128170400%') <> 88 THEN
    RAISE EXCEPTION 'pre-flight failed: install 20261128170400 first';
  END IF;
  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_20261128 f JOIN public.poker_venues v ON v.id = f.venue_id
   WHERE v.pokeratlas_slug = f.new_slug;
  IF v_n <> 88 THEN
    RAISE EXCEPTION 'pre-flight failed: % of 88 rows carry their corrected slug', v_n;
  END IF;
  SELECT count(*) INTO v_n
    FROM public.venue_slug_fix_stub_20261128 s JOIN public.poker_venues v ON v.id = s.stub_id
   WHERE v.canonical_venue_id = s.canonical_id;
  IF v_n <> 6 THEN
    RAISE EXCEPTION 'pre-flight failed: % of 6 stubs retired', v_n;
  END IF;
END $$;

DROP TABLE public.venue_slug_fix_20261128;
DROP TABLE public.venue_slug_fix_stub_20261128;

DO $$
BEGIN
  IF to_regclass('public.venue_slug_fix_20261128') IS NOT NULL OR to_regclass('public.venue_slug_fix_stub_20261128') IS NOT NULL THEN
    RAISE EXCEPTION 'post-apply assertion failed: a staging table still exists';
  END IF;
END $$;

COMMIT;

-- ROLLBACK: none needed; the lists are in 20261128170100/170200 and in venue_directory_enrichment_log.
