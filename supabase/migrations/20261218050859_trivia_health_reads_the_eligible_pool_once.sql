-- ============================================================================
-- 20261218050859_trivia_health_reads_the_eligible_pool_once.sql
-- Reserved against origin/main and every remote branch (scripts/new-migration.mjs).
--
-- ALERT: TriviaQuestionHealthCheckFailed, operational_alert_events rows 455959,
--   456085 and 458175 (and 283167 on 2026-10-27): "Trivia question health check
--   did not finish: canceling statement due to statement timeout".
--
-- ROOT CAUSE (measured on production 2026-12-18 05:10Z, pg_stat_statements):
--   trivia_question_health_v1 ran 108 times at mean 6,186 ms, max 7,842 ms,
--   against the 8 s statement_timeout of the service_role that
--   pages/api/cron/trivia-pool-guard.js calls it as. Any slower run is
--   cancelled and raises the alert. The time is dominated by reading the
--   eligible-pool view (public.trivia_eligible_question_pool_v1, 11,814 rows,
--   about 270 ms per read) over and over:
--     - once in the pool pass the function already materializes;
--     - twice more through trivia_tournament_capacity_v1(256) and (512)
--       (838 ms and 641 ms), although a 512 bracket reads the same profile and
--       the same pool as 256 and differs only in its round count;
--     - six times in the Nightly and Daily runway subqueries (one correlated
--       count per difficulty for each roster);
--     - once more for empty_profile_categories (293 ms).
--   20261130041232 (trivia_health_sees_supply_and_repeats) added the runway
--   and empty-category reads outside the one-pass pool statement; that is
--   where the run crossed from about 3.5 s to about 6.2 s.
--
-- FIX (exact text replacements on the md5-pinned live definition, each must
--   match exactly once; the metrics and alarms are unchanged):
--   1. tournament_512 is derived from tournament_256 (same profile, same pool,
--      rounds 9 instead of 8). If the 256 answer is not a success the real
--      function is still called, so an error answer is reported as before.
--   2. The 60-day seen set is computed before the pool pass, and the Nightly
--      runway, Daily runway and empty-category reads move INTO the one pool
--      statement, reading the materialized pool instead of the view.
--   The view is now read twice per run (the pool pass and the 256 capacity),
--   down from eleven.
--
-- PROOF: the postflight below compares every metric of the new function with
--   the values the previous definition returned inside the same transaction
--   and refuses to commit if any differs, and refuses if one run takes 5 s or
--   more (3 s of headroom under the 8 s service_role timeout).
-- No hot table is locked; no player, wallet or ledger row is touched.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '120s';

CREATE OR REPLACE FUNCTION pg_temp.replace_once(p_def text, p_old text, p_new text, p_label text)
RETURNS text LANGUAGE plpgsql AS $f$
DECLARE v_n integer;
BEGIN
    v_n := (length(p_def) - length(replace(p_def, p_old, ''))) / greatest(length(p_old), 1);
    IF v_n <> 1 THEN
        RAISE EXCEPTION '% expected exactly one match, found %', p_label, v_n;
    END IF;
    RETURN replace(p_def, p_old, p_new);
END $f$;

-- The metrics of the definition being replaced, taken in this transaction so the
-- postflight compares like with like (volatile timestamps are compared separately).
CREATE TEMP TABLE trivia_health_before ON COMMIT DROP AS
SELECT public.trivia_question_health_v1(false) AS h;

DO $migrate$
DECLARE v_def text;
BEGIN
    IF md5(pg_get_functiondef('public.trivia_question_health_v1(boolean)'::regprocedure)) <> 'd3636318728c94b69279f779a2164f49' THEN
        RAISE EXCEPTION 'trivia_question_health_v1 changed since this migration was written';
    END IF;
    v_def := pg_get_functiondef('public.trivia_question_health_v1(boolean)'::regprocedure);

    -- 1. tournament_512 from tournament_256; the seen set before the pool pass.
    v_def := pg_temp.replace_once(v_def,
$o$    v_cap512 := public.trivia_tournament_capacity_v1(512);
$o$,
$n$    -- A 512 bracket reads the same profile and the same pool as 256; only the round
    -- count differs (9 instead of 8), so it is derived instead of read again.
    v_cap512 := CASE WHEN (v_cap256 ->> 'success')::boolean IS TRUE
        THEN v_cap256 || jsonb_build_object('bracket_size', 512, 'rounds', 9,
                 'required', 9 * (v_cap256 ->> 'questions_per_round')::integer,
                 'supports', (v_cap256 ->> 'eligible_available')::integer
                             >= 9 * (v_cap256 ->> 'questions_per_round')::integer)
        ELSE public.trivia_tournament_capacity_v1(512) END;
    -- Runway of shared rosters: questions NO player has seen inside the window and that no
    -- Daily roster has reserved, per difficulty, against each roster's nightly/daily demand.
    -- The seen set is taken first so the runway reads the one materialized pool below.
    SELECT coalesce(jsonb_object_agg(z.canon::text, true), '{}'::jsonb) INTO v_global_seen
      FROM (SELECT DISTINCT c.canonical_question_id AS canon
              FROM public.trivia_user_question_history h
              JOIN public.trivia_question_curation c ON c.question_id = h.question_id
             WHERE h.seen_at > v_now - interval '60 days'
            UNION
            SELECT DISTINCT i.canonical_question_id
              FROM public.trivia_roster_snapshot_items i
              JOIN public.trivia_roster_snapshots rs ON rs.id = i.snapshot_id
             WHERE rs.scope_kind = 'daily' AND rs.created_at > v_now - interval '60 days') z;
$n$, 'cap512 and seen set');

    -- 2. The runway and empty-category reads join the one pool pass.
    v_def := pg_temp.replace_once(v_def,
$o$           (SELECT jsonb_object_agg(z.mode, z.n) FROM (SELECT u.mode, count(*) n FROM pool p, unnest(p.modes) u(mode) GROUP BY 1) z)
      INTO v_pool, v_thin, v_by_mode;
$o$,
$n$           (SELECT jsonb_object_agg(z.mode, z.n) FROM (SELECT u.mode, count(*) n FROM pool p, unnest(p.modes) u(mode) GROUP BY 1) z),
           (SELECT min(floor(n / greatest(need, 1)))::integer
              FROM (SELECT d.difficulty,
                           (SELECT count(*) FROM pool e
                             WHERE 'tournaments' = ANY (e.modes) AND e.difficulty = d.difficulty
                               AND e.category = ANY (p.categories)
                               AND (p.per_question_seconds IS NULL OR e.min_timer_seconds <= p.per_question_seconds)
                               AND NOT (v_global_seen ? e.question_id::text)) AS n,
                           ceil(80 * (p.difficulty_mix ->> d.difficulty)::numeric) AS need
                      FROM public.trivia_roster_profiles p
                     CROSS JOIN (VALUES ('easy'), ('medium'), ('hard')) d(difficulty)
                     WHERE p.profile_id = 'tournament.nightly/roster@1'
                       AND coalesce((p.difficulty_mix ->> d.difficulty)::numeric, 0) > 0) z),
           (SELECT min(floor(n / greatest(need, 1)))::integer
              FROM (SELECT d.difficulty,
                           (SELECT count(*) FROM pool e
                             WHERE 'daily' = ANY (e.modes) AND e.difficulty = d.difficulty
                               AND e.category = ANY (p.categories)
                               AND NOT (v_global_seen ? e.question_id::text)) AS n,
                           ceil(p.question_count * (p.difficulty_mix ->> d.difficulty)::numeric) AS need
                      FROM public.trivia_roster_profiles p
                     CROSS JOIN (VALUES ('easy'), ('medium'), ('hard')) d(difficulty)
                     WHERE p.profile_id = 'solo.daily/roster@1'
                       AND coalesce((p.difficulty_mix ->> d.difficulty)::numeric, 0) > 0) z),
           (SELECT coalesce(jsonb_agg(DISTINCT u.cat ORDER BY u.cat), '[]'::jsonb)
              FROM public.trivia_roster_profiles p, unnest(p.categories) u(cat)
             WHERE NOT EXISTS (SELECT 1 FROM pool e WHERE e.category = u.cat))
      INTO v_pool, v_thin, v_by_mode, v_nightly_runway, v_daily_runway, v_empty_cats;
$n$, 'pool pass');

    -- 3. The old seen set, runway and empty-category statements go.
    v_def := pg_temp.replace_once(v_def,
$o$
    -- Runway of shared rosters: questions NO player has seen inside the window and that no
    -- Daily roster has reserved, per difficulty, against each roster's nightly/daily demand.
    SELECT coalesce(jsonb_object_agg(z.canon::text, true), '{}'::jsonb) INTO v_global_seen
      FROM (SELECT DISTINCT c.canonical_question_id AS canon
              FROM public.trivia_user_question_history h
              JOIN public.trivia_question_curation c ON c.question_id = h.question_id
             WHERE h.seen_at > v_now - interval '60 days'
            UNION
            SELECT DISTINCT i.canonical_question_id
              FROM public.trivia_roster_snapshot_items i
              JOIN public.trivia_roster_snapshots rs ON rs.id = i.snapshot_id
             WHERE rs.scope_kind = 'daily' AND rs.created_at > v_now - interval '60 days') z;
    SELECT min(floor(n / greatest(need, 1)))::integer INTO v_nightly_runway
      FROM (SELECT d.difficulty,
                   (SELECT count(*) FROM public.trivia_eligible_question_pool_v1 e
                     WHERE 'tournaments' = ANY (e.modes) AND e.difficulty = d.difficulty
                       AND e.category = ANY (p.categories)
                       AND (p.per_question_seconds IS NULL OR e.min_timer_seconds <= p.per_question_seconds)
                       AND NOT (v_global_seen ? e.question_id::text)) AS n,
                   ceil(80 * (p.difficulty_mix ->> d.difficulty)::numeric) AS need
              FROM public.trivia_roster_profiles p
             CROSS JOIN (VALUES ('easy'), ('medium'), ('hard')) d(difficulty)
             WHERE p.profile_id = 'tournament.nightly/roster@1'
               AND coalesce((p.difficulty_mix ->> d.difficulty)::numeric, 0) > 0) z;
    SELECT min(floor(n / greatest(need, 1)))::integer INTO v_daily_runway
      FROM (SELECT d.difficulty,
                   (SELECT count(*) FROM public.trivia_eligible_question_pool_v1 e
                     WHERE 'daily' = ANY (e.modes) AND e.difficulty = d.difficulty
                       AND e.category = ANY (p.categories)
                       AND NOT (v_global_seen ? e.question_id::text)) AS n,
                   ceil(p.question_count * (p.difficulty_mix ->> d.difficulty)::numeric) AS need
              FROM public.trivia_roster_profiles p
             CROSS JOIN (VALUES ('easy'), ('medium'), ('hard')) d(difficulty)
             WHERE p.profile_id = 'solo.daily/roster@1'
               AND coalesce((p.difficulty_mix ->> d.difficulty)::numeric, 0) > 0) z;
    SELECT coalesce(jsonb_agg(DISTINCT u.cat ORDER BY u.cat), '[]'::jsonb) INTO v_empty_cats
      FROM public.trivia_roster_profiles p, unnest(p.categories) u(cat)
     WHERE NOT EXISTS (SELECT 1 FROM public.trivia_eligible_question_pool_v1 e WHERE e.category = u.cat);
$o$,
$n$
$n$, 'old runway statements');

    -- The view is read by the pool pass only (the 256 capacity reads it inside its own function).
    IF (length(v_def) - length(replace(v_def, 'trivia_eligible_question_pool_v1', '')))
         / length('trivia_eligible_question_pool_v1') <> 1 THEN
        RAISE EXCEPTION 'trivia_question_health_v1 still reads the eligible pool view more than once';
    END IF;

    EXECUTE v_def;
END
$migrate$;

DO $postflight$
DECLARE v_before jsonb; v_after jsonb; v_t0 timestamptz; v_ms numeric; k text;
BEGIN
    SELECT h INTO v_before FROM trivia_health_before;
    v_t0 := clock_timestamp();
    v_after := public.trivia_question_health_v1(false);
    v_ms := extract(epoch FROM clock_timestamp() - v_t0) * 1000;
    IF (v_after ->> 'success')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'health check fails: %', v_after; END IF;
    -- Every metric this file recomputes is unchanged (the derived 512 capacity included).
    -- Session, report and roster counts are not compared: they read live rows that can
    -- move between the two calls, and this file does not change how they are read.
    FOR k IN SELECT unnest(ARRAY['eligible_pool', 'pool_by_mode', 'thin_profiles', 'tournament_256',
                                 'tournament_512', 'nightly_runway_nights', 'daily_runway_days',
                                 'empty_profile_categories']) LOOP
        IF (v_before -> 'metrics' -> k) IS DISTINCT FROM (v_after -> 'metrics' -> k) THEN
            RAISE EXCEPTION 'metric % changed: before %, after %', k, v_before -> 'metrics' -> k, v_after -> 'metrics' -> k;
        END IF;
    END LOOP;
    IF (v_after -> 'metrics' -> 'tournament_512') IS DISTINCT FROM public.trivia_tournament_capacity_v1(512) THEN
        RAISE EXCEPTION 'derived tournament_512 differs from trivia_tournament_capacity_v1(512)';
    END IF;
    IF v_ms >= 5000 THEN
        RAISE EXCEPTION 'trivia_question_health_v1 still takes % ms (budget 5000 ms under the 8 s service_role timeout)', round(v_ms);
    END IF;
END
$postflight$;

COMMIT;
