-- 20261203070312_trivia_second_daily_slot_index.sql
-- Reserved by scripts/new-migration.mjs against this tree, origin/main and every remote branch.
-- Supersedes the uninstalled handoff file 20261203042350 (branch
-- handoff/laneC-second-daily-index-swap), which dropped the old index before
-- building the new one.
-- TIER: 3 (schedule engine)   IRREVERSIBLE: no
--
-- The second daily Trivia start (1:00 PM America/Chicago, switch
-- public.trivia_event_flags 'second_daily_start', installed OFF by
-- 20261203041039) needs two public instances on one local date. The installed
-- unique index allows one per (zone, date), so with the switch on the 13:00
-- insert meets it, ON CONFLICT DO NOTHING, and nothing is created.
--
-- This widens the key to one public instance per (zone, date, start time).
-- Order: the new index is built FIRST, then the old one dropped, inside one
-- transaction, so there is no instant without a uniqueness guarantee. Every
-- existing public row is 20:00, so the new key accepts exactly the rows the
-- old one did, and the 20:00 nightly can still never be duplicated (the
-- schedule_key unique index also holds one row per 'nightly:<zone>:<date>').
--
-- DDL: install only outside 23:45-04:15 America/Chicago and outside :50-:03 UTC.

BEGIN;

DO $pre$
BEGIN
    IF EXISTS (SELECT 1 FROM public.trivia_tournaments
                WHERE schedule_kind = 'public_nightly'
                GROUP BY schedule_timezone, scheduled_local_date, scheduled_local_time
               HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'pre-flight failed: two public instances already share a slot';
    END IF;
    IF to_regclass('public.trivia_tournaments_v2_public_nightly_date_uidx') IS NULL THEN
        RAISE EXCEPTION 'pre-flight failed: the per-date index is not where this migration expects it';
    END IF;
END;
$pre$;

CREATE UNIQUE INDEX trivia_tournaments_v2_public_nightly_slot_uidx
    ON public.trivia_tournaments (schedule_timezone, scheduled_local_date, scheduled_local_time)
 WHERE schedule_kind = 'public_nightly';

DROP INDEX public.trivia_tournaments_v2_public_nightly_date_uidx;

DO $assert$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_indexes
                    WHERE schemaname = 'public' AND indexname = 'trivia_tournaments_v2_public_nightly_slot_uidx'
                      AND indexdef LIKE 'CREATE UNIQUE INDEX%'
                      AND indexdef LIKE '%(schedule_timezone, scheduled_local_date, scheduled_local_time)%'
                      AND indexdef LIKE '%public_nightly%') THEN
        RAISE EXCEPTION 'post-apply assertion failed: the per-slot unique index is missing';
    END IF;
    IF to_regclass('public.trivia_tournaments_v2_public_nightly_date_uidx') IS NOT NULL THEN
        RAISE EXCEPTION 'post-apply assertion failed: the per-date index is still present';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_indexes
                    WHERE schemaname = 'public' AND indexname = 'trivia_tournaments_v2_schedule_key_uidx') THEN
        RAISE EXCEPTION 'post-apply assertion failed: the schedule_key unique index is missing';
    END IF;
END;
$assert$;

COMMIT;

-- The switch stays OFF. Turning it on is a separate owner decision:
--   SELECT public.trivia_event_flag_set('second_daily_start', true, '<reason>');
--
-- ROLLBACK (only while no 13:00 instance exists):
--   BEGIN;
--   CREATE UNIQUE INDEX trivia_tournaments_v2_public_nightly_date_uidx
--     ON public.trivia_tournaments (schedule_timezone, scheduled_local_date)
--    WHERE schedule_kind = 'public_nightly';
--   DROP INDEX public.trivia_tournaments_v2_public_nightly_slot_uidx;
--   COMMIT;
