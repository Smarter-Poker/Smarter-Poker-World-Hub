-- 20261203041039_trivia_second_daily_start_flagged.sql
-- Reserved against origin/main and every remote branch.
-- TIER: 3 (schedule engine)   IRREVERSIBLE: no (rollback section at the end)
--
-- Second daily Trivia start for other time zones (owner direction, 2026-12-02),
-- shipped OFF.
--
-- A second public event at 13:00 America/Chicago (19:00 London): its own
-- bracket, its own prize pool, the same rules version and format, one instant
-- for every time zone. It is a `public_nightly` instance in a second slot, so
-- every public gate, entry rule, release certificate, push and championship
-- rule that already governs the 20:00 event governs it unchanged.
--
-- What does NOT change: the 20:00 America/Chicago event. With the flag off (the
-- installed state) no 13:00 row can be inserted and none is created, and every
-- statement below then behaves exactly as before for 20:00 rows.
--
--   Flag:    public.trivia_event_flags, key 'second_daily_start', default false.
--   Turn on: install the index-swap migration (see section 2), then
--            SELECT public.trivia_event_flag_set('second_daily_start', true, '<reason>');
--   Turn off stops new 13:00 instances. Instances already created stay scheduled
--   (instance schedules are immutable); cancel one with
--   public.trivia_tournament_operator_cancel if it must not run.

BEGIN;

-- 1. Event flags: default OFF, service-side only -------------------------------
CREATE TABLE IF NOT EXISTS public.trivia_event_flags (
    key text PRIMARY KEY CHECK (key IN ('second_daily_start', 'second_chance')),
    enabled boolean NOT NULL DEFAULT false,
    reason text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.trivia_event_flags ENABLE ROW LEVEL SECURITY;
-- No role reads or writes this table directly: both functions below are
-- SECURITY DEFINER. (The service_role revoke was installed as the follow-up
-- history entry trivia_event_flags_service_role_revoke.)
REVOKE ALL ON TABLE public.trivia_event_flags FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO public.trivia_event_flags (key, enabled, reason)
VALUES ('second_daily_start', false, 'installed off; the owner decides enabling')
ON CONFLICT (key) DO NOTHING;

CREATE OR REPLACE FUNCTION public.trivia_event_flag_enabled(p_key text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
    SELECT COALESCE((SELECT f.enabled FROM public.trivia_event_flags f WHERE f.key = p_key), false)
$function$;

CREATE OR REPLACE FUNCTION public.trivia_event_flag_set(p_key text, p_enabled boolean, p_reason text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' AND session_user <> 'postgres' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_enabled IS NULL OR length(btrim(COALESCE(p_reason, ''))) = 0 THEN
        RETURN jsonb_build_object('success', false, 'error', 'reason_required');
    END IF;
    UPDATE public.trivia_event_flags
       SET enabled = p_enabled, reason = btrim(p_reason), updated_at = pg_catalog.now()
     WHERE key = p_key;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'unknown_flag');
    END IF;
    RETURN jsonb_build_object('success', true, 'key', p_key, 'enabled', p_enabled);
END;
$function$;

REVOKE ALL ON FUNCTION public.trivia_event_flag_enabled(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.trivia_event_flag_set(text, boolean, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_event_flag_enabled(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.trivia_event_flag_set(text, boolean, text) TO service_role;

-- 2. NOT IN THIS FILE: the per-slot unique index. The installed index
--    trivia_tournaments_v2_public_nightly_date_uidx allows one public instance
--    per (zone, date). A 13:00 event on a date that already has its 20:00 event
--    needs it rebuilt on (zone, date, start time). That is a DROP INDEX, which
--    the installing tool only runs with the owner's confirmation, so it lives
--    in its own migration (handoff branch handoff/laneC-second-daily-index-swap).
--    Until it is installed, turning the flag on creates nothing: the reconciler's
--    insert meets the old index, ON CONFLICT DO NOTHING, and returns no row.

-- 3. Exact-once text patches of installed functions. Each one refuses to run
--    unless the text it replaces is present exactly once, so a function another
--    change has reshaped fails the migration instead of being half-edited.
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

-- 3a. Row contract: 20:00 with a nightly key (unchanged), or 13:00 with a
--     matinee key and only while the flag is on.
SELECT pg_temp.trivia_patch_fn(
    'public.trivia_tournament_v2_row_contract()'::regprocedure,
    $$OR NEW.scheduled_local_time <> time '20:00'$$,
    $$OR NOT (NEW.scheduled_local_time = time '20:00'
                     OR (NEW.scheduled_local_time = time '13:00'
                         AND public.trivia_event_flag_enabled('second_daily_start')))$$);
SELECT pg_temp.trivia_patch_fn(
    'public.trivia_tournament_v2_row_contract()'::regprocedure,
    $$OR NEW.schedule_key <> 'nightly:' || NEW.schedule_timezone || ':' || NEW.scheduled_local_date::text) THEN$$,
    $$OR NEW.schedule_key <> (CASE WHEN NEW.scheduled_local_time = time '13:00' THEN 'matinee:' ELSE 'nightly:' END)
                                   || NEW.schedule_timezone || ':' || NEW.scheduled_local_date::text) THEN$$);

-- 3b. Health: coverage and the missed-instance alarm keep watching the 20:00
--     event only, so a 13:00 row can never mask a missing nightly.
SELECT pg_temp.trivia_patch_fn(
    'public.trivia_tournament_health_v1()'::regprocedure,
    $$WHERE schedule_kind = 'public_nightly' AND start_time > v_now AND lifecycle_state <> 'cancelled';$$,
    $$WHERE schedule_kind = 'public_nightly' AND scheduled_local_time = time '20:00'
       AND start_time > v_now AND lifecycle_state <> 'cancelled';$$);
SELECT pg_temp.trivia_patch_fn(
    'public.trivia_tournament_health_v1()'::regprocedure,
    $$WHERE schedule_kind = 'public_nightly' AND scheduled_local_date = v_today) THEN$$,
    $$WHERE schedule_kind = 'public_nightly' AND scheduled_local_date = v_today
                          AND scheduled_local_time = time '20:00') THEN$$);

-- 3c. The noon and 7:30 PM invites are about the 20:00 event.
SELECT pg_temp.trivia_patch_fn(
    'public.trivia_dispatch_nightly_invites_v1(timestamp with time zone)'::regprocedure,
    $$AND scheduled_local_date = v_local::date$$,
    $$AND scheduled_local_date = v_local::date
       AND scheduled_local_time = time '20:00'$$);

-- 3d. The three-minute reminder names the event's own start time. For a 20:00
--     event the text is the same as before ("8:00 PM CT").
SELECT pg_temp.trivia_patch_fn(
    'public.trivia_dispatch_nightly_reminders_v1(uuid, integer)'::regprocedure,
    $$'%s starts at 8:00 PM CT. Open it now and your Round 1 questions load automatically.',$$,
    $$'%s starts at ' || pg_catalog.to_char(v_tournament.scheduled_local_time, 'FMHH12:MI AM')
            || ' CT. Open it now and your Round 1 questions load automatically.',$$);

-- 4. Schedule reconciler: the 20:00 branch is the installed one with the slot
--    named explicitly; the 13:00 branch runs only while the flag is on.
CREATE OR REPLACE FUNCTION public.trivia_tournament_reconcile_schedule(p_fencing_token bigint, p_run_id uuid DEFAULT NULL::uuid, p_days integer DEFAULT 8)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    c_tz constant text := 'America/Chicago';
    c_time constant time := time '20:00';
    c_second_time constant time := time '13:00';
    v_now timestamptz;
    v_today date;
    v_date date;
    v_start timestamptz;
    v_format jsonb;
    v_rules jsonb;
    v_created integer := 0;
    v_existing integer := 0;
    v_missed integer := 0;
    v_upcoming integer;
    v_id uuid;
    v_second boolean;
    v_second_created integer := 0;
BEGIN
    PERFORM public.trivia_tournament_assert_fence(p_fencing_token);
    IF p_days IS NULL OR p_days NOT BETWEEN 8 AND 31 THEN
        RAISE EXCEPTION 'reconcile horizon must be 8..31 days' USING ERRCODE = '22023';
    END IF;
    v_now := public.trivia_tournament_clock();
    v_today := (v_now AT TIME ZONE c_tz)::date;
    v_rules := public.trivia_tournament_rules_load();
    v_format := public.trivia_tournament_engine_format() || (v_rules->'format');
    v_second := public.trivia_event_flag_enabled('second_daily_start');

    FOR v_date IN
        SELECT d::date FROM generate_series(v_today::timestamp, (v_today + (p_days - 1))::timestamp, interval '1 day') AS g(d)
    LOOP
        v_start := public.trivia_tournament_local_start_utc(v_date, c_tz, c_time);
        IF EXISTS (SELECT 1 FROM public.trivia_tournaments t
                    WHERE t.schedule_kind = 'public_nightly'
                      AND t.schedule_timezone = c_tz
                      AND t.scheduled_local_date = v_date
                      AND t.scheduled_local_time = c_time) THEN
            v_existing := v_existing + 1;
        ELSIF v_start <= v_now + make_interval(secs => (v_format->>'min_create_lead_seconds')::integer) THEN
            v_missed := v_missed + 1;
        ELSE
            v_id := public.trivia_tournament_create_instance(
                'public_nightly', 'nightly:' || c_tz || ':' || v_date::text, v_date, c_tz, c_time,
                v_start, NULL, v_format, v_rules->>'rules_version_id', p_run_id, p_fencing_token);
            IF v_id IS NULL THEN
                v_existing := v_existing + 1;
            ELSE
                v_created := v_created + 1;
            END IF;
        END IF;

        -- Second daily start (13:00 America/Chicago), only while its flag is on.
        IF v_second THEN
            v_start := public.trivia_tournament_local_start_utc(v_date, c_tz, c_second_time);
            IF v_start > v_now + make_interval(secs => (v_format->>'min_create_lead_seconds')::integer)
               AND NOT EXISTS (SELECT 1 FROM public.trivia_tournaments t
                                WHERE t.schedule_kind = 'public_nightly'
                                  AND t.schedule_timezone = c_tz
                                  AND t.scheduled_local_date = v_date
                                  AND t.scheduled_local_time = c_second_time) THEN
                v_id := public.trivia_tournament_create_instance(
                    'public_nightly', 'matinee:' || c_tz || ':' || v_date::text, v_date, c_tz, c_second_time,
                    v_start, NULL, v_format, v_rules->>'rules_version_id', p_run_id, p_fencing_token);
                IF v_id IS NOT NULL THEN
                    PERFORM public.trivia_tournament_engine_begin();
                    UPDATE public.trivia_tournaments
                       SET name = 'Trivia Matinee 1 PM CT - ' || pg_catalog.to_char(v_date, 'Mon FMDD, YYYY')
                     WHERE id = v_id;
                    v_second_created := v_second_created + 1;
                END IF;
            END IF;
        END IF;
    END LOOP;

    SELECT count(*) INTO v_upcoming
      FROM public.trivia_tournaments t
     WHERE t.schedule_kind = 'public_nightly'
       AND t.scheduled_local_time = c_time
       AND t.start_time > v_now
       AND t.lifecycle_state <> 'cancelled';

    RETURN jsonb_build_object(
        'local_today', v_today,
        'created', v_created,
        'existing', v_existing,
        'missed_imminent', v_missed,
        'upcoming', v_upcoming,
        'coverage_ok', v_upcoming >= 7,
        'second_daily_enabled', v_second,
        'second_daily_created', v_second_created);
END;
$function$;

-- 5. Post-apply assertions: installed OFF, and nothing about the 20:00 event moved.
DO $assert$
DECLARE
    v_contract text := pg_catalog.pg_get_functiondef('public.trivia_tournament_v2_row_contract()'::regprocedure);
BEGIN
    IF public.trivia_event_flag_enabled('second_daily_start') THEN
        RAISE EXCEPTION 'post-apply assertion failed: the second daily start must install OFF';
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_tournaments
                WHERE schedule_kind = 'public_nightly' AND scheduled_local_time <> time '20:00') THEN
        RAISE EXCEPTION 'post-apply assertion failed: a public instance exists outside 20:00';
    END IF;
    IF position($$NEW.scheduled_local_time = time '20:00'$$ IN v_contract) = 0
       OR position($$public.trivia_event_flag_enabled('second_daily_start')$$ IN v_contract) = 0
       OR position('public nightly instance must start at 20:00 America/Chicago on its local date' IN v_contract) = 0 THEN
        RAISE EXCEPTION 'post-apply assertion failed: the row contract does not hold both slots';
    END IF;
    IF pg_catalog.to_char(time '20:00', 'FMHH12:MI AM') <> '8:00 PM' THEN
        RAISE EXCEPTION 'post-apply assertion failed: the 20:00 reminder text would change';
    END IF;
END;
$assert$;

COMMIT;

-- ROLLBACK (run as a new migration, only while no 13:00 instance exists):
--   1. SELECT public.trivia_event_flag_set('second_daily_start', false, 'rollback');
--   2. Reverse each trivia_patch_fn call above (swap its old and new text).
--   3. Reinstall public.trivia_tournament_reconcile_schedule from
--      20261001200000_trivia_p6_nightly_tournament_engine.sql.
--   The flags table and its two functions may stay; they do nothing while off.
