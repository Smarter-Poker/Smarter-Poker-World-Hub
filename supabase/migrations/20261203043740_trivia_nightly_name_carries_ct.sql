-- ═══════════════════════════════════════════════════════════════════════
-- trivia_nightly_name_carries_ct.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (Lane B, owner direction 2026-12-02)
-- AFFECTS:     function public.trivia_tournament_create_instance
-- IRREVERSIBLE: no (rollback below)
--
-- WHY:
--   The nightly starts once for everyone at 8:00 PM America/Chicago, but new
--   instances are named "Tonight at 8 - Trivia Nightly <date>", which reads as
--   8 PM local time outside Central.
--
-- HOW:
--   New public nightly instances are named
--   "Tonight At 8 PM CT - Trivia Nightly <date>". Existing rows are not
--   touched (their names are shown with the zone by the API projection,
--   src/lib/trivia/nightlyDisplayName.mjs). The function is patched in place
--   from its installed definition with an anchor assertion, so it composes
--   with any other change to the same function.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $$
DECLARE
    v_def text := pg_get_functiondef((
        SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'trivia_tournament_create_instance'));
    c_old constant text := '''Tonight at 8 - Trivia Nightly ''';
    c_new constant text := '''Tonight At 8 PM CT - Trivia Nightly ''';
BEGIN
    IF v_def IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_tournament_create_instance not found (or overloaded)';
    END IF;
    IF (length(v_def) - length(replace(v_def, c_old, ''))) / length(c_old) <> 1 THEN
        RAISE EXCEPTION 'trivia_tournament_create_instance has moved: name anchor not found exactly once';
    END IF;
    EXECUTE replace(v_def, c_old, c_new);
END $$;

DO $$
DECLARE
    v_def text := pg_get_functiondef((
        SELECT p.oid FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'trivia_tournament_create_instance'));
BEGIN
    IF strpos(v_def, '''Tonight At 8 PM CT - Trivia Nightly ''') = 0
       OR strpos(v_def, '''Tonight at 8 - Trivia Nightly ''') > 0 THEN
        RAISE EXCEPTION 'post-apply failed: new nightly instances are not named with 8 PM CT';
    END IF;
END $$;

COMMIT;

-- ═══════════════════════════════════════════════════════════════════════
-- ROLLBACK
-- ═══════════════════════════════════════════════════════════════════════
-- Run the same patch with c_old and c_new swapped.
