-- 20261203042350_trivia_second_daily_slot_index.sql
-- Reserved against origin/main and every remote branch.
-- TIER: 3 (schedule engine)   IRREVERSIBLE: no
--
-- NOT INSTALLED. HANDOFF: this is the one step the second daily Trivia start
-- (1:00 PM America/Chicago) still needs before its flag can do anything.
--
-- The installed unique index allows one public instance per (zone, date). A
-- 13:00 event on a date that already has its 20:00 event needs one per
-- (zone, date, start time). Rebuilding it is a DROP INDEX, which the Supabase
-- install tool runs only with the owner's confirmation; the agent session that
-- built the feature could not give it.
--
-- Safe at any time outside the DDL freeze windows: every existing public row
-- is 20:00, so the wider key accepts exactly the rows the old one did. The
-- table is small; the rebuild holds its lock for milliseconds.
--
-- After installing:
--   SELECT public.trivia_event_flag_set('second_daily_start', true, '<reason>');
-- The next scheduler tick then creates the 13:00 events for the coming days.

BEGIN;

DO $pre$
BEGIN
    IF EXISTS (SELECT 1 FROM public.trivia_tournaments
                WHERE schedule_kind = 'public_nightly'
                GROUP BY schedule_timezone, scheduled_local_date, scheduled_local_time
               HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'pre-flight failed: two public instances already share a slot';
    END IF;
END;
$pre$;

DROP INDEX IF EXISTS public.trivia_tournaments_v2_public_nightly_date_uidx;
CREATE UNIQUE INDEX trivia_tournaments_v2_public_nightly_date_uidx
    ON public.trivia_tournaments (schedule_timezone, scheduled_local_date, scheduled_local_time)
 WHERE schedule_kind = 'public_nightly';

DO $assert$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_indexes
                    WHERE schemaname = 'public' AND indexname = 'trivia_tournaments_v2_public_nightly_date_uidx'
                      AND indexdef LIKE '%(schedule_timezone, scheduled_local_date, scheduled_local_time)%') THEN
        RAISE EXCEPTION 'post-apply assertion failed: the per-slot unique index is missing';
    END IF;
END;
$assert$;

COMMIT;

-- ROLLBACK (only while no 13:00 instance exists):
--   DROP INDEX public.trivia_tournaments_v2_public_nightly_date_uidx;
--   CREATE UNIQUE INDEX trivia_tournaments_v2_public_nightly_date_uidx
--     ON public.trivia_tournaments (schedule_timezone, scheduled_local_date)
--    WHERE schedule_kind = 'public_nightly';
