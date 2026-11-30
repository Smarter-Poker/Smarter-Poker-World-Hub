-- ============================================================================
-- trivia_daily_no_repeat_and_horse_parity
--
-- WHAT:
--   1. Daily obeys the 60-day no-repeat rule.
--      - trivia_start_solo_session_v3: the shared Daily roster is drawn only from
--        questions no player has seen inside the exposure window (it used to pass
--        an empty player list, so Daily could hand a player a question they had
--        seen days earlier in another mode).
--      - trivia_p3_candidates_v1: a question on any Daily roster inside the window
--        is never offered to another mode, so playing a solo mode first cannot
--        spoil that day's Daily.
--   2. Horses are players (CLAUDE.md 10.5).
--      - trivia_p3_finalize_session and trivia_p3_finalize_session_v4 wrote
--        question history, category mastery, daily plays, question statistics
--        and achievement events only when actor_type = 'human'. 2,216 horse
--        sessions in 30 days earned none of them. They now run for every player.
--        Recording horse question history also makes horses obey the same
--        60-day no-repeat rule as everyone else.
--      - trivia_monthly_championship_standings_v1 defaulted p_include_horses to
--        false, and trivia_championship_finalize_month_v1 and
--        trivia_championship_event_status_v1 passed false explicitly, so horses
--        could never place, qualify or receive a championship badge. The default
--        is now true and both callers include horses. No month has been
--        finalized yet (trivia_championship_awards is empty), so nothing awarded
--        is rewritten.
--
-- HOW: every function is rewritten from its live definition with exact text
--   replacements; the preflight pins each definition's md5 and every
--   replacement must match exactly once, so a drifted function aborts the
--   migration instead of being half-edited.
--
-- PROOF: applied first inside a transaction ending ROLLBACK against production;
--   the post-flight assertions below are the same checks.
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
DECLARE
    v_def text;
    v_sig text;
BEGIN
    -- Preflight: every function is exactly the version this migration was written against.
    IF md5(pg_get_functiondef('public.trivia_p3_finalize_session(uuid,text,uuid)'::regprocedure)) <> 'dea33dc77d21ec33c2da152b439c6ea2'
       OR md5(pg_get_functiondef('public.trivia_p3_finalize_session_v4(uuid,text,uuid)'::regprocedure)) <> '81dd615edc684b2e5660e29f81bdfc07'
       OR md5(pg_get_functiondef('public.trivia_start_solo_session_v3(uuid,uuid,text,uuid,text)'::regprocedure)) <> '7ef863a61a9acf372410b27cb38a1dc4'
       OR md5(pg_get_functiondef('public.trivia_p3_candidates_v1(text,uuid[],uuid[],timestamp with time zone)'::regprocedure)) <> 'bc03aee3cf2c568f97746fa05d7d864a'
       OR md5(pg_get_functiondef('public.trivia_monthly_championship_standings_v1(text,boolean,integer)'::regprocedure)) <> 'fd8c71ca0bed22ef7380bd8add3b2cc4'
       OR md5(pg_get_functiondef('public.trivia_championship_finalize_month_v1(text)'::regprocedure)) <> '54252ed99cdcede6fc33c7f7ed95a12a'
       OR md5(pg_get_functiondef('public.trivia_championship_event_status_v1(text,uuid)'::regprocedure)) <> '04dbb193c2acfab4251a4069e350adbb' THEN
        RAISE EXCEPTION 'a trivia function changed since this migration was written';
    END IF;

    -- 2a. Finalization: horses earn history, mastery, daily plays, statistics and achievements.
    FOREACH v_sig IN ARRAY ARRAY['public.trivia_p3_finalize_session(uuid,text,uuid)',
                                 'public.trivia_p3_finalize_session_v4(uuid,text,uuid)'] LOOP
        v_def := pg_get_functiondef(v_sig::regprocedure);
        v_def := pg_temp.replace_once(v_def, 'v_human boolean;', 'v_player boolean;', v_sig || ' declaration');
        v_def := pg_temp.replace_once(v_def, $o$v_human := s.actor_type = 'human';$o$,
            $n$-- Horses are players (CLAUDE.md 10.5): every player's session records the same
    -- history, mastery, daily play, question statistics and achievement event.
    v_player := s.user_id IS NOT NULL;$n$, v_sig || ' actor test');
        v_def := pg_temp.replace_once(v_def, 'IF v_human THEN', 'IF v_player THEN', v_sig || ' branch');
        EXECUTE v_def;
    END LOOP;

    -- 1a. Daily roster: only questions no player has seen inside the exposure window.
    v_def := pg_get_functiondef('public.trivia_start_solo_session_v3(uuid,uuid,text,uuid,text)'::regprocedure);
    v_def := pg_temp.replace_once(v_def, $o$v_players := '{}'::uuid[];$o$,
        $n$-- Owner direction 2026-11-29: a question never repeats for a player within the
        -- exposure window, and Daily's roster is shared, so it draws only from questions
        -- NO player has seen inside the window.
        v_players := ARRAY(SELECT DISTINCT h.user_id FROM public.trivia_user_question_history h
                            WHERE h.seen_at > now() - make_interval(days => coalesce(
                                (SELECT rp.exposure_window_days FROM public.trivia_roster_profiles rp
                                  WHERE rp.profile_id = v_profile), 60)));$n$, 'start_solo_session_v3 daily players');
    EXECUTE v_def;

    -- 1b. Candidates: a question on a Daily roster inside the window is reserved for Daily.
    v_def := pg_get_functiondef('public.trivia_p3_candidates_v1(text,uuid[],uuid[],timestamp with time zone)'::regprocedure);
    v_def := pg_temp.replace_once(v_def, '    v_excl jsonb;', '    v_excl jsonb;
    v_daily jsonb;', 'candidates declaration');
    v_def := pg_temp.replace_once(v_def, $o$    SELECT coalesce(jsonb_object_agg(z.id::text, true), '{}'::jsonb) INTO v_excl$o$,
        $n$    -- Owner direction 2026-11-29: questions on a Daily roster inside the exposure window
    -- are reserved for Daily, so no player meets one of them twice inside the window.
    SELECT coalesce(jsonb_object_agg(z.canon::text, true), '{}'::jsonb) INTO v_daily
      FROM (SELECT DISTINCT i.canonical_question_id AS canon
              FROM public.trivia_roster_snapshot_items i
              JOIN public.trivia_roster_snapshots rs ON rs.id = i.snapshot_id
             WHERE rs.scope_kind = 'daily'
               AND rs.created_at <= p_as_of
               AND rs.created_at > p_as_of - make_interval(days => v_p.exposure_window_days)) z;
    SELECT coalesce(jsonb_object_agg(z.id::text, true), '{}'::jsonb) INTO v_excl$n$, 'candidates daily set');
    v_def := replace(v_def, $o$                   AND NOT (v_seen ? p.question_id::text)) z;$o$,
        $n$                   AND NOT (v_seen ? p.question_id::text)
                   AND NOT (v_daily ? p.question_id::text)) z;$n$);
    v_def := replace(v_def, $o$               AND NOT (v_seen ? p.question_id::text)) z;$o$,
        $n$               AND NOT (v_seen ? p.question_id::text)
               AND NOT (v_daily ? p.question_id::text)) z;$n$);
    IF (length(v_def) - length(replace(v_def, 'AND NOT (v_daily ? p.question_id::text)', ''))) / length('AND NOT (v_daily ? p.question_id::text)') <> 2 THEN
        RAISE EXCEPTION 'candidates: expected the daily reservation in both candidate queries';
    END IF;
    EXECUTE v_def;

    -- 2b. Championship: horses are in the standings by default and in the awards.
    v_def := pg_get_functiondef('public.trivia_monthly_championship_standings_v1(text,boolean,integer)'::regprocedure);
    v_def := pg_temp.replace_once(v_def, 'p_include_horses boolean DEFAULT false', 'p_include_horses boolean DEFAULT true', 'standings default');
    v_def := pg_temp.replace_once(v_def, 'COALESCE(p_include_horses, false)', 'COALESCE(p_include_horses, true)', 'standings coalesce');
    EXECUTE v_def;
    FOREACH v_sig IN ARRAY ARRAY['public.trivia_championship_finalize_month_v1(text)',
                                 'public.trivia_championship_event_status_v1(text,uuid)'] LOOP
        v_def := pg_get_functiondef(v_sig::regprocedure);
        v_def := pg_temp.replace_once(v_def, 'trivia_monthly_championship_standings_v1(v_month, false, 20)',
            'trivia_monthly_championship_standings_v1(v_month, true, 20)', v_sig || ' standings call');
        EXECUTE v_def;
    END LOOP;
END
$migrate$;

DO $postflight$
DECLARE v_txt text; v_r jsonb;
BEGIN
    FOREACH v_txt IN ARRAY ARRAY['public.trivia_p3_finalize_session(uuid,text,uuid)',
                                 'public.trivia_p3_finalize_session_v4(uuid,text,uuid)'] LOOP
        IF pg_get_functiondef(v_txt::regprocedure) ~ 'v_human' OR pg_get_functiondef(v_txt::regprocedure) ~ $r$actor_type = 'human'$r$ THEN
            RAISE EXCEPTION '% still gates on human actors', v_txt;
        END IF;
    END LOOP;
    IF pg_get_functiondef('public.trivia_start_solo_session_v3(uuid,uuid,text,uuid,text)'::regprocedure) ~ $r$v_players := '\{\}'::uuid\[\]$r$ THEN
        RAISE EXCEPTION 'daily still passes an empty player list';
    END IF;
    IF pg_get_function_arguments('public.trivia_monthly_championship_standings_v1(text,boolean,integer)'::regprocedure) !~ 'p_include_horses boolean DEFAULT true' THEN
        RAISE EXCEPTION 'championship standings still exclude horses by default';
    END IF;
    -- The candidate function still builds the Nightly plan and a Daily roster. The probes
    -- run in a sub-transaction that is always rolled back, so they leave no snapshot.
    BEGIN
        v_r := public.trivia_preflight_tournament_v1(gen_random_uuid(), 256, 'tournament.nightly/roster@1', '{}'::uuid[]);
        IF (v_r ->> 'success')::boolean IS NOT TRUE THEN
            RAISE EXCEPTION 'probe_failed: nightly plan no longer builds: %', v_r;
        END IF;
        v_r := public.trivia_build_roster_v1('daily', 'migration-probe-' || gen_random_uuid()::text, 'solo.daily/roster@1',
            ARRAY(SELECT DISTINCT h.user_id FROM public.trivia_user_question_history h WHERE h.seen_at > now() - interval '60 days'));
        IF (v_r ->> 'success')::boolean IS NOT TRUE THEN
            RAISE EXCEPTION 'probe_failed: daily roster no longer builds: %', v_r;
        END IF;
        RAISE EXCEPTION 'probe_rollback';
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'probe_rollback' THEN RAISE; END IF;
    END;
END
$postflight$;

COMMIT;
