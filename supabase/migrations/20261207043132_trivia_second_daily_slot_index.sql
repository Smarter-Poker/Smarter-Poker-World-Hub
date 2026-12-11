-- ============================================================================
-- trivia_second_daily_slot_index
-- ============================================================================
-- TIER: 3 (schedule engine)   IRREVERSIBLE: no
-- AUTHOR: Claude (owner direction 2026-12-06, Dan: "fully build ... all of
--         these" and "YOU OWN THIS CODE BASE AND ANY AND ALL DECISIONS") - the
--         second daily Trivia start, 1:00 PM America/Chicago
--
-- Completes the 2026-12-02 handoff (branch handoff/laneC-second-daily-index-
-- swap): the installed unique index allows one public instance per (zone,
-- date); a 13:00 event on a date that already has its 20:00 event needs one
-- per (zone, date, start time). Every existing public row is 20:00, so the
-- wider key accepts exactly the rows the old one did (asserted below). The
-- table is small; the rebuild holds its lock for milliseconds. Installed after
-- the 2026-12-06 Nightly settled, outside both DDL freeze windows.
--
-- Also: trivia_tournament_health_v1 now raises missed_matinee_instance when the
-- second_daily_start flag is on and today's 13:00 event is missing after its
-- start, once a 13:00 event has existed before (the per-event late, stuck and
-- settlement checks already cover it).
--
-- ROLLBACK (only while no 13:00 instance exists): rebuild the index on
--   (schedule_timezone, scheduled_local_date) WHERE schedule_kind = 'public_nightly'.
-- ============================================================================

DO $pre$
BEGIN
    IF EXISTS (SELECT 1 FROM public.trivia_tournaments
                WHERE schedule_kind = 'public_nightly'
                GROUP BY schedule_timezone, scheduled_local_date, scheduled_local_time
               HAVING count(*) > 1) THEN
        RAISE EXCEPTION 'pre-flight failed: two public instances already share a slot';
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_tournaments
                WHERE schedule_kind = 'public_nightly' AND scheduled_local_time <> time '20:00') THEN
        RAISE EXCEPTION 'pre-flight failed: a non-20:00 public instance already exists';
    END IF;
END;
$pre$;

DROP INDEX IF EXISTS public.trivia_tournaments_v2_public_nightly_date_uidx;
CREATE UNIQUE INDEX trivia_tournaments_v2_public_nightly_date_uidx
    ON public.trivia_tournaments (schedule_timezone, scheduled_local_date, scheduled_local_time)
 WHERE schedule_kind = 'public_nightly';

CREATE FUNCTION pg_temp.trivia_patch_fn(p_fn regprocedure, p_old text, p_new text)
 RETURNS void
 LANGUAGE plpgsql
AS $patch$
DECLARE
    v_def text := pg_catalog.pg_get_functiondef(p_fn);
    v_hits integer := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
BEGIN
    IF v_hits <> 1 THEN
        RAISE EXCEPTION 'patch of % expected its target once, found % time(s): %', p_fn, v_hits, left(p_old, 80);
    END IF;
    EXECUTE replace(v_def, p_old, p_new);
END;
$patch$;

SELECT pg_temp.trivia_patch_fn(
    'public.trivia_tournament_health_v1()'::regprocedure,
    $$        v_alerts := v_alerts || jsonb_build_object('code', 'missed_nightly_instance', 'local_date', v_today);
    END IF;
$$,
    $$        v_alerts := v_alerts || jsonb_build_object('code', 'missed_nightly_instance', 'local_date', v_today);
    END IF;

    -- Second daily start (13:00), only while its flag is on.
    IF public.trivia_event_flag_enabled('second_daily_start')
       AND v_now > public.trivia_tournament_local_start_utc(v_today, 'America/Chicago', time '13:00')
       AND (v_sched_enabled_at IS NULL
            OR v_sched_enabled_at <= public.trivia_tournament_local_start_utc(v_today, 'America/Chicago', time '13:00'))
       AND EXISTS (SELECT 1 FROM public.trivia_tournaments
                    WHERE schedule_kind = 'public_nightly' AND scheduled_local_time = time '13:00'
                      AND scheduled_local_date < v_today)
       AND NOT EXISTS (SELECT 1 FROM public.trivia_tournaments
                        WHERE schedule_kind = 'public_nightly' AND scheduled_local_date = v_today
                          AND scheduled_local_time = time '13:00') THEN
        v_alerts := v_alerts || jsonb_build_object('code', 'missed_matinee_instance', 'local_date', v_today);
    END IF;
$$);

DO $assert$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_indexes
                    WHERE schemaname = 'public' AND indexname = 'trivia_tournaments_v2_public_nightly_date_uidx'
                      AND indexdef LIKE '%(schedule_timezone, scheduled_local_date, scheduled_local_time)%') THEN
        RAISE EXCEPTION 'post-apply assertion failed: the per-slot unique index is missing';
    END IF;
    IF position('missed_matinee_instance' IN pg_get_functiondef('public.trivia_tournament_health_v1()'::regprocedure)) = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed: the matinee health check did not land';
    END IF;
END;
$assert$;
