-- ============================================================================
-- trivia_health_sees_supply_and_repeats
--
-- WHAT: trivia_question_health_v1 measures what can actually fail now.
--   1. Thin profiles are judged per difficulty, not only in total. solo.icm
--      needs 4 easy, 10 medium and 6 hard questions per game; the pool held 3
--      easy, 3 medium and 450 hard, enough for ZERO games at the intended mix,
--      while the total-only check reported about 22 games.
--   2. TriviaRosterRepeatRateHigh fired only above 20% repeats. Since the
--      2026-11-29 owner direction a repeat inside the exposure window must
--      never happen, so ANY repeated item (selection tier 2) is now a critical
--      alarm, across solo, PvP, Daily and the Nightly plan.
--   3. TriviaReviewQueueStalled fired only when no review at all happened for
--      48 hours; one review reset it while the queue grew to 3,225. New alarm
--      TriviaReviewQueueBacklog fires above 300 waiting questions.
--   4. New runway alarms, because a shared roster can now run out:
--      TriviaNightlyRunwayLow (fewer than 14 nights of questions no player has
--      seen inside the window, per difficulty) and TriviaDailyRunwayLow (fewer
--      than 30 days for the Daily roster).
--   5. empty_profile_categories is reported (gto_scenarios is listed by 10
--      profiles and has no servable question); it is a metric, not an alarm.
--
-- HOW: exact text replacements on the live definition (md5 pinned, each
--   replacement must match exactly once).
-- PROOF: applied first inside a transaction ending ROLLBACK against production.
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

DO $migrate$
DECLARE v_def text;
BEGIN
    IF md5(pg_get_functiondef('public.trivia_question_health_v1(boolean)'::regprocedure)) <> '3a32627f6cdb62018e34a65ecc2d9abe' THEN
        RAISE EXCEPTION 'trivia_question_health_v1 changed since this migration was written';
    END IF;
    v_def := pg_get_functiondef('public.trivia_question_health_v1(boolean)'::regprocedure);

    v_def := pg_temp.replace_once(v_def, '    v_run uuid;
BEGIN', '    v_run uuid;
    v_global_seen jsonb; v_nightly_runway integer; v_daily_runway integer; v_empty_cats jsonb;
BEGIN', 'declarations');

    -- 1. Per-difficulty thin-profile check (and the pool read keeps difficulty).
    v_def := pg_temp.replace_once(v_def,
$o$    WITH pool AS MATERIALIZED (SELECT e.category, e.modes, e.min_timer_seconds FROM public.trivia_eligible_question_pool_v1 e)
    SELECT (SELECT count(*) FROM pool),
           (SELECT coalesce(jsonb_object_agg(p.profile_id, e.n), '{}'::jsonb) FROM public.trivia_roster_profiles p
              CROSS JOIN LATERAL (SELECT count(*) n FROM pool x
                                   WHERE p.mode = ANY (x.modes) AND x.category = ANY (p.categories)
                                     AND (p.per_question_seconds IS NULL OR x.min_timer_seconds <= p.per_question_seconds)) e
             WHERE p.mode NOT IN ('pvp','tournaments') AND e.n < p.question_count * 30),$o$,
$n$    WITH pool AS MATERIALIZED (SELECT e.question_id, e.category, e.difficulty, e.modes, e.min_timer_seconds
                                 FROM public.trivia_eligible_question_pool_v1 e)
    SELECT (SELECT count(*) FROM pool),
           -- A profile is thin when its total supply, or the supply of ANY difficulty its mix
           -- asks for, covers fewer than 30 rosters.
           (SELECT coalesce(jsonb_object_agg(p.profile_id, e.supply), '{}'::jsonb) FROM public.trivia_roster_profiles p
              CROSS JOIN LATERAL (
                  SELECT jsonb_build_object('total', count(*),
                             'easy', count(*) FILTER (WHERE x.difficulty = 'easy'),
                             'medium', count(*) FILTER (WHERE x.difficulty = 'medium'),
                             'hard', count(*) FILTER (WHERE x.difficulty = 'hard')) AS supply,
                         count(*) < p.question_count * 30
                         OR count(*) FILTER (WHERE x.difficulty = 'easy')
                              < ceil(p.question_count * coalesce((p.difficulty_mix ->> 'easy')::numeric, 0)) * 30
                         OR count(*) FILTER (WHERE x.difficulty = 'medium')
                              < ceil(p.question_count * coalesce((p.difficulty_mix ->> 'medium')::numeric, 0)) * 30
                         OR count(*) FILTER (WHERE x.difficulty = 'hard')
                              < ceil(p.question_count * coalesce((p.difficulty_mix ->> 'hard')::numeric, 0)) * 30 AS thin
                    FROM pool x
                   WHERE p.mode = ANY (x.modes) AND x.category = ANY (p.categories)
                     AND (p.per_question_seconds IS NULL OR x.min_timer_seconds <= p.per_question_seconds)) e
             WHERE p.mode NOT IN ('pvp','tournaments') AND e.thin),$n$, 'thin profiles');

    -- 2. Any repeat is a violation, in every roster scope.
    v_def := pg_temp.replace_once(v_def,
        $o$     WHERE s.scope_kind IN ('solo_session','pvp_match') AND s.created_at > v_now - interval '7 days';$o$,
        $n$     WHERE s.scope_kind IN ('solo_session','pvp_match','daily','tournament_plan') AND s.created_at > v_now - interval '7 days';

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
     WHERE NOT EXISTS (SELECT 1 FROM public.trivia_eligible_question_pool_v1 e WHERE e.category = u.cat);$n$, 'repeat scope');

    v_def := pg_temp.replace_once(v_def,
        $o$        'invalid_question_voids_24h', v_voids, 'revision_integrity_mismatches', v_integrity);$o$,
        $n$        'invalid_question_voids_24h', v_voids, 'revision_integrity_mismatches', v_integrity,
        'repeated_items_7d', v_tier2, 'nightly_runway_nights', v_nightly_runway, 'daily_runway_days', v_daily_runway,
        'empty_profile_categories', v_empty_cats);$n$, 'metrics');

    v_def := pg_temp.replace_once(v_def,
        $o$    IF v_items >= 20 AND v_tier2::numeric / v_items > 0.2 THEN
        c := c || jsonb_build_array(jsonb_build_object('alertname', 'TriviaRosterRepeatRateHigh', 'severity', 'warning',
            'summary', format('%s%% of roster items in 7 days repeated a player''s recent question', round(100.0 * v_tier2 / v_items))));
    END IF;$o$,
        $n$    -- Owner direction 2026-11-29: a question never repeats for a player inside the window.
    IF v_tier2 > 0 THEN
        c := c || jsonb_build_array(jsonb_build_object('alertname', 'TriviaRosterRepeatRateHigh', 'severity', 'critical',
            'summary', format('%s roster items in 7 days repeated a question a player saw inside the window', v_tier2)));
    END IF;
    IF v_queue > 300 THEN
        c := c || jsonb_build_array(jsonb_build_object('alertname', 'TriviaReviewQueueBacklog', 'severity', 'warning',
            'summary', format('%s questions are waiting for review (limit 300)', v_queue)));
    END IF;
    IF coalesce(v_nightly_runway, 0) < 14 THEN
        c := c || jsonb_build_array(jsonb_build_object('alertname', 'TriviaNightlyRunwayLow', 'severity', 'warning',
            'summary', format('fresh questions cover %s Nightly events (minimum 14)', coalesce(v_nightly_runway, 0))));
    END IF;
    IF coalesce(v_daily_runway, 0) < 30 THEN
        c := c || jsonb_build_array(jsonb_build_object('alertname', 'TriviaDailyRunwayLow', 'severity', 'warning',
            'summary', format('fresh questions cover %s Daily rosters (minimum 30)', coalesce(v_daily_runway, 0))));
    END IF;$n$, 'alarms');

    EXECUTE v_def;
END
$migrate$;

DO $postflight$
DECLARE v_h jsonb;
BEGIN
    v_h := public.trivia_question_health_v1(false);
    IF (v_h ->> 'success')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'health check fails: %', v_h; END IF;
    IF NOT (v_h -> 'metrics' ? 'nightly_runway_nights') OR NOT (v_h -> 'metrics' ? 'daily_runway_days')
       OR NOT (v_h -> 'metrics' ? 'repeated_items_7d') THEN
        RAISE EXCEPTION 'health metrics missing the new measures: %', v_h -> 'metrics';
    END IF;
    -- solo.icm cannot meet its mix today, so the per-difficulty check must name it.
    IF NOT (v_h -> 'metrics' -> 'thin_profiles' ? 'solo.icm/roster@1') THEN
        RAISE EXCEPTION 'per-difficulty thin check does not see solo.icm: %', v_h -> 'metrics' -> 'thin_profiles';
    END IF;
END
$postflight$;

COMMIT;
