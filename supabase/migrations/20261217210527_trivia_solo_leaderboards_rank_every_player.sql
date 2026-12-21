-- ═══════════════════════════════════════════════════════════════════════
-- 20261217210527_trivia_solo_leaderboards_rank_every_player.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (Trivia PvP lane), owner authority 2026-12-17 14:51 CT
-- AFFECTS:     trivia_daily_leaderboard_v1, trivia_mode_leaderboard_v1
-- IRREVERSIBLE: no (re-create from 20261212163455_trivia_wave_j_rpc_hardening_and_leaderboards.sql)
--
-- WHY:
--   CLAUDE.md 10.5: a horse is never silently filtered out of a report or a
--   leaderboard. Both solo boards dropped every horse, so a horse that plays the
--   Daily or any solo mode could never be ranked, and finisher totals and
--   percentiles left it out. Both also put the account handle ahead of the screen
--   name, so "KingFish" ranked as "kingfish" (ledger row 174 fixed this on the
--   PvP board only).
--
-- HOW:
--   Same functions with the horse filter removed and the screen name first.
--   Deleted, banned, suspended and disabled accounts stay off the boards.
--   Installed 2026-12-17 as an in-place edit of the live bodies that asserted
--   md5(pg_get_functiondef()) of both results equals the bodies below.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_daily_leaderboard_v1(date, integer, integer, uuid)'::regprocedure)) IS DISTINCT FROM 'ea96148d53cdc46f367700fab2247a5b' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_daily_leaderboard_v1 definition changed since this migration was written';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_mode_leaderboard_v1(text, text, date, integer, integer, uuid)'::regprocedure)) IS DISTINCT FROM '0312837666c4027da2492c8bfc57b8bb' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_mode_leaderboard_v1 definition changed since this migration was written';
    END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.trivia_daily_leaderboard_v1(
    p_play_date date,
    p_limit integer DEFAULT 50,
    p_offset integer DEFAULT 0,
    p_viewer_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
    v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
    v_result jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    WITH best_per_user AS (
        SELECT DISTINCT ON (s.user_id)
            s.user_id,
            COALESCE(NULLIF(btrim(p.display_name), ''), NULLIF(btrim(p.username), ''), NULLIF(btrim(s.username), ''), 'Player') AS display_name,
            p.avatar_url,
            COALESCE(s.score, 0)::integer AS score,
            COALESCE(s.correct_count, 0)::integer AS correct_count,
            COALESCE(s.total_questions, 10)::integer AS total_questions,
            COALESCE(s.time_spent, 0)::integer AS time_spent,
            COALESCE(s.diamonds_earned, 0)::integer AS diamonds_earned,
            s.created_at
        FROM public.trivia_scores s
        JOIN public.profiles p ON p.id = s.user_id
        WHERE s.mode = 'daily'
          AND s.play_date = p_play_date
          AND s.server_verified = true
          AND COALESCE(lower(p.status), 'active') NOT IN ('deleted', 'banned', 'suspended', 'disabled')
        ORDER BY
            s.user_id,
            COALESCE(s.score, 0) DESC,
            COALESCE(s.correct_count, 0) DESC,
            COALESCE(s.time_spent, 999999) ASC,
            s.created_at ASC
    ),
    ranked AS (
        SELECT
            RANK() OVER (
                ORDER BY
                    b.score DESC,
                    b.correct_count DESC,
                    CASE WHEN b.time_spent > 0 THEN b.time_spent ELSE 999999 END ASC
            )::integer AS rank,
            ROW_NUMBER() OVER (
                ORDER BY
                    b.score DESC,
                    b.correct_count DESC,
                    CASE WHEN b.time_spent > 0 THEN b.time_spent ELSE 999999 END ASC,
                    b.created_at ASC,
                    b.user_id ASC
            )::integer AS row_num,
            COUNT(*) OVER ()::integer AS total_finishers,
            b.*
        FROM best_per_user b
    ),
    paged AS (
        SELECT *
        FROM ranked
        ORDER BY row_num ASC
        LIMIT v_limit OFFSET v_offset
    ),
    viewer_row AS (
        SELECT *
        FROM ranked
        WHERE p_viewer_id IS NOT NULL AND user_id = p_viewer_id
        LIMIT 1
    )
    SELECT jsonb_build_object(
        'playDate', p_play_date,
        'totalFinishers', COALESCE((SELECT MAX(total_finishers) FROM ranked), 0),
        'entries', COALESCE(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'rank', pg.rank,
                    'userId', pg.user_id,
                    'username', pg.display_name,
                    'avatarUrl', pg.avatar_url,
                    'score', pg.score,
                    'correctCount', pg.correct_count,
                    'totalQuestions', pg.total_questions,
                    'timeSpent', pg.time_spent,
                    'diamondsEarned', pg.diamonds_earned,
                    'isViewer', (p_viewer_id IS NOT NULL AND pg.user_id = p_viewer_id)
                ) ORDER BY pg.row_num ASC
            ) FROM paged pg),
            '[]'::jsonb
        ),
        'viewer', (
            SELECT jsonb_build_object(
                'rank', vr.rank,
                'totalFinishers', vr.total_finishers,
                'score', vr.score,
                'correctCount', vr.correct_count,
                'totalQuestions', vr.total_questions,
                'timeSpent', vr.time_spent,
                'percentile', CASE
                    WHEN vr.total_finishers <= 1 THEN 100
                    ELSE LEAST(99, GREATEST(1, ROUND(((vr.total_finishers - vr.rank)::numeric / vr.total_finishers::numeric) * 100.0)::integer))
                END,
                'topPercent', CASE
                    WHEN vr.total_finishers <= 1 THEN 1
                    ELSE LEAST(100, GREATEST(1, CEIL((vr.rank::numeric / vr.total_finishers::numeric) * 100.0)::integer))
                END
            )
            FROM viewer_row vr
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.trivia_mode_leaderboard_v1(
    p_mode text DEFAULT 'all',
    p_period text DEFAULT 'all',
    p_play_date date DEFAULT NULL,
    p_limit integer DEFAULT 50,
    p_offset integer DEFAULT 0,
    p_viewer_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, extensions, pg_temp
AS $$
DECLARE
    v_mode text := lower(btrim(COALESCE(p_mode, 'all')));
    v_period text := lower(btrim(COALESCE(p_period, 'all')));
    v_today date := COALESCE(p_play_date, (NOW() AT TIME ZONE 'America/Chicago')::date);
    v_start_date date := NULL;
    v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
    v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
    v_result jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    IF v_period = 'today' THEN
        v_start_date := v_today;
    ELSIF v_period = 'week' THEN
        v_start_date := v_today - 6;
    ELSIF v_period = 'month' THEN
        v_start_date := v_today - 29;
    END IF;

    WITH filtered AS (
        SELECT
            s.user_id,
            s.username AS score_username,
            COALESCE(s.score, 0)::integer AS score,
            COALESCE(s.correct_count, 0)::integer AS correct_count,
            COALESCE(s.total_questions, 10)::integer AS total_questions,
            COALESCE(s.time_spent, 0)::integer AS time_spent,
            COALESCE(s.diamonds_earned, 0)::integer AS diamonds_earned,
            s.mode,
            s.play_date,
            s.created_at
        FROM public.trivia_scores s
        JOIN public.profiles p ON p.id = s.user_id
        WHERE s.server_verified = true
          AND COALESCE(lower(p.status), 'active') NOT IN ('deleted', 'banned', 'suspended', 'disabled')
          AND (v_mode = 'all' OR s.mode = v_mode)
          AND (
              v_start_date IS NULL
              OR COALESCE(s.play_date, (s.created_at AT TIME ZONE 'America/Chicago')::date) >= v_start_date
          )
    ),
    aggregated AS (
        SELECT
            f.user_id,
            COALESCE(NULLIF(btrim(p.display_name), ''), NULLIF(btrim(p.username), ''), MAX(NULLIF(btrim(f.score_username), '')), 'Player') AS display_name,
            p.avatar_url,
            SUM(f.score)::bigint AS total_score,
            MAX(f.score)::integer AS best_score,
            SUM(f.correct_count)::integer AS total_correct,
            SUM(f.total_questions)::integer AS total_questions,
            COUNT(*)::integer AS games_played,
            SUM(f.diamonds_earned)::integer AS total_diamonds,
            MIN(CASE WHEN f.time_spent > 0 THEN f.time_spent ELSE NULL END)::integer AS best_time_spent,
            MAX(f.created_at) AS last_played_at
        FROM filtered f
        JOIN public.profiles p ON p.id = f.user_id
        GROUP BY f.user_id, p.username, p.display_name, p.avatar_url
    ),
    ranked AS (
        SELECT
            RANK() OVER (
                ORDER BY
                    CASE WHEN v_mode = 'all' THEN a.total_score ELSE a.best_score::bigint END DESC,
                    a.total_correct DESC,
                    COALESCE(a.best_time_spent, 999999) ASC
            )::integer AS rank,
            ROW_NUMBER() OVER (
                ORDER BY
                    CASE WHEN v_mode = 'all' THEN a.total_score ELSE a.best_score::bigint END DESC,
                    a.total_correct DESC,
                    COALESCE(a.best_time_spent, 999999) ASC,
                    a.last_played_at ASC,
                    a.user_id ASC
            )::integer AS row_num,
            COUNT(*) OVER ()::integer AS total_players,
            a.*
        FROM aggregated a
    ),
    paged AS (
        SELECT *
        FROM ranked
        ORDER BY row_num ASC
        LIMIT v_limit OFFSET v_offset
    ),
    viewer_row AS (
        SELECT *
        FROM ranked
        WHERE p_viewer_id IS NOT NULL AND user_id = p_viewer_id
        LIMIT 1
    )
    SELECT jsonb_build_object(
        'mode', v_mode,
        'period', v_period,
        'totalPlayers', COALESCE((SELECT MAX(total_players) FROM ranked), 0),
        'entries', COALESCE(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'rank', pg.rank,
                    'userId', pg.user_id,
                    'username', pg.display_name,
                    'avatarUrl', pg.avatar_url,
                    'score', CASE WHEN v_mode = 'all' THEN pg.total_score ELSE pg.best_score::bigint END,
                    'totalScore', pg.total_score,
                    'bestScore', pg.best_score,
                    'correctCount', pg.total_correct,
                    'totalQuestions', pg.total_questions,
                    'accuracy', CASE WHEN pg.total_questions > 0 THEN ROUND((pg.total_correct::numeric / pg.total_questions::numeric) * 100.0)::integer ELSE 0 END,
                    'gamesPlayed', pg.games_played,
                    'diamondsEarned', pg.total_diamonds,
                    'timeSpent', COALESCE(pg.best_time_spent, 0),
                    'isViewer', (p_viewer_id IS NOT NULL AND pg.user_id = p_viewer_id)
                ) ORDER BY pg.row_num ASC
            ) FROM paged pg),
            '[]'::jsonb
        ),
        'viewer', (
            SELECT jsonb_build_object(
                'rank', vr.rank,
                'totalPlayers', vr.total_players,
                'score', CASE WHEN v_mode = 'all' THEN vr.total_score ELSE vr.best_score::bigint END,
                'totalScore', vr.total_score,
                'bestScore', vr.best_score,
                'correctCount', vr.total_correct,
                'gamesPlayed', vr.games_played
            )
            FROM viewer_row vr
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$$;

DO $post$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_proc WHERE oid IN (
                   'public.trivia_daily_leaderboard_v1(date,integer,integer,uuid)'::regprocedure,
                   'public.trivia_mode_leaderboard_v1(text,text,date,integer,integer,uuid)'::regprocedure)
                 AND (prosrc ~ 'is_horse'
                      OR prosrc !~ 'COALESCE\(NULLIF\(btrim\(p\.display_name\), ''''\), NULLIF\(btrim\(p\.username\)')) THEN
        RAISE EXCEPTION 'post-check failed: a solo board still filters horses or leads with the handle';
    END IF;
END
$post$;

COMMIT;
