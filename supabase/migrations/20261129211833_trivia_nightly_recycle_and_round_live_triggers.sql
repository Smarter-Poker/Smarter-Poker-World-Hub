-- trivia_nightly_recycle_and_round_live_triggers
-- TIER: 2. AUTHOR: Claude (owner direction 2026-11-29, Dan).
-- Attaches the two trigger functions installed by trivia_nightly_100_entry_mint_and_3_minute_push:
--   recycle horse rake + Mint top-up after a nightly instance settles, and
--   one push per human seat when a nightly round opens.
-- Kept in its own file so the statements below share a query with nothing else.
-- CREATE OR REPLACE TRIGGER keeps it re-runnable without a destructive statement.
-- To undo: a new migration removes trg_trivia_tournament_round_live_push and
-- trg_trivia_tournament_recycle_horse_rake; the trigger functions stay.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $pre$
BEGIN
    IF to_regprocedure('public.trivia_tournament_recycle_horse_rake_v1()') IS NULL
       OR to_regprocedure('public.trivia_tournament_round_live_push_v1()') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: install trivia_nightly_100_entry_mint_and_3_minute_push first';
    END IF;
END
$pre$;

CREATE OR REPLACE TRIGGER trg_trivia_tournament_recycle_horse_rake
    AFTER UPDATE OF lifecycle_state ON public.trivia_tournaments
    FOR EACH ROW
    WHEN (NEW.lifecycle_state = 'settled' AND OLD.lifecycle_state IS DISTINCT FROM 'settled'
          AND NEW.engine_version IS NOT NULL)
    EXECUTE FUNCTION public.trivia_tournament_recycle_horse_rake_v1();

CREATE OR REPLACE TRIGGER trg_trivia_tournament_round_live_push
    AFTER INSERT ON public.trivia_tournament_events
    FOR EACH ROW
    WHEN (NEW.event_type = 'round_opened')
    EXECUTE FUNCTION public.trivia_tournament_round_live_push_v1();

DO $post$
BEGIN
    IF (SELECT count(*) FROM pg_catalog.pg_trigger
         WHERE NOT tgisinternal
           AND tgname IN ('trg_trivia_tournament_recycle_horse_rake', 'trg_trivia_tournament_round_live_push')) <> 2 THEN
        RAISE EXCEPTION 'post-flight failed: triggers missing';
    END IF;
END
$post$;

COMMIT;
