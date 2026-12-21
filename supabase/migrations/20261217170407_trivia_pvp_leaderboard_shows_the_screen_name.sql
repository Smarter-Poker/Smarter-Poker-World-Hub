-- ═══════════════════════════════════════════════════════════════════════
-- 20261217170407_trivia_pvp_leaderboard_shows_the_screen_name.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        2
-- AUTHOR:      Claude (Trivia PvP lane), owner-approved 2026-12-17 09:59 CT
-- AFFECTS:     trivia_pvp_ratings_leaderboard_v1
-- IRREVERSIBLE: no
--
-- WHY:
--   A player's screen name must be the same everywhere. Match, results,
--   history and rivalries name a player by display name first, then handle
--   (20261216235200). The PvP Elo leaderboard put the handle first, so the
--   horse a player had just faced as "Tundra Abernathy" ranked on the board as
--   "tundraabernathy". The API's sanitizeDisplayName already prefers the
--   display name but only ever received the handle from this function.
--
-- HOW:
--   Same function, display name first, handle second, 'Player' last.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp_ratings_leaderboard_v1(boolean, integer, integer, uuid)'::regprocedure)) IS DISTINCT FROM '965e5076ba05893e71c6e151497a4a17' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_ratings_leaderboard_v1 definition changed since this migration was written';
    END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.trivia_pvp_ratings_leaderboard_v1(p_include_horses boolean DEFAULT true, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_viewer_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions', 'pg_temp'
AS $function$
DECLARE
    v_limit integer := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
    v_offset integer := GREATEST(COALESCE(p_offset, 0), 0);
    v_result jsonb;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;

    WITH eligible AS (
        SELECT
            r.user_id,
            COALESCE(NULLIF(btrim(p.display_name), ''), NULLIF(btrim(p.username), ''), 'Player') AS display_name,
            p.avatar_url,
            COALESCE(p.is_horse, false) AS is_horse,
            COALESCE(r.elo, 1200)::integer AS elo,
            COALESCE(r.peak_elo, r.elo, 1200)::integer AS peak_elo,
            COALESCE(r.games_played, 0)::integer AS games_played,
            COALESCE(r.wins, 0)::integer AS wins,
            COALESCE(r.losses, 0)::integer AS losses,
            COALESCE(r.ties, 0)::integer AS ties,
            COALESCE(r.tier, 'bronze') AS tier,
            r.updated_at
        FROM public.trivia_pvp_ratings r
        JOIN public.profiles p ON p.id = r.user_id
        WHERE COALESCE(r.games_played, 0) > 0
          AND (p_include_horses IS TRUE OR COALESCE(p.is_horse, false) = false)
          AND COALESCE(lower(p.status), 'active') NOT IN ('deleted', 'banned', 'suspended', 'disabled')
    ),
    ranked AS (
        SELECT
            RANK() OVER (ORDER BY e.elo DESC, e.wins DESC, e.games_played DESC)::integer AS rank,
            ROW_NUMBER() OVER (ORDER BY e.elo DESC, e.wins DESC, e.games_played DESC, e.user_id ASC)::integer AS row_num,
            COUNT(*) OVER ()::integer AS total_rated,
            e.*
        FROM eligible e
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
        'totalRated', COALESCE((SELECT MAX(total_rated) FROM ranked), 0),
        'entries', COALESCE(
            (SELECT jsonb_agg(
                jsonb_build_object(
                    'rank', pg.rank,
                    'userId', pg.user_id,
                    'username', pg.display_name,
                    'avatarUrl', pg.avatar_url,
                    'elo', pg.elo,
                    'peakElo', pg.peak_elo,
                    'gamesPlayed', pg.games_played,
                    'wins', pg.wins,
                    'losses', pg.losses,
                    'ties', pg.ties,
                    'tier', pg.tier,
                    'isViewer', (p_viewer_id IS NOT NULL AND pg.user_id = p_viewer_id)
                ) ORDER BY pg.row_num ASC
            ) FROM paged pg),
            '[]'::jsonb
        ),
        'viewer', (
            SELECT jsonb_build_object(
                'rank', vr.rank,
                'totalRated', vr.total_rated,
                'elo', vr.elo,
                'peakElo', vr.peak_elo,
                'gamesPlayed', vr.games_played,
                'wins', vr.wins,
                'losses', vr.losses,
                'ties', vr.ties,
                'tier', vr.tier,
                'unrated', false
            )
            FROM viewer_row vr
        )
    )
    INTO v_result;

    RETURN v_result;
END;
$function$;

DO $post$
BEGIN
    IF (SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp_ratings_leaderboard_v1')
       !~ 'COALESCE\(NULLIF\(btrim\(p\.display_name\), ''''\), NULLIF\(btrim\(p\.username\)' THEN
        RAISE EXCEPTION 'post-check failed: leaderboard does not lead with the screen name';
    END IF;
END
$post$;

COMMIT;
