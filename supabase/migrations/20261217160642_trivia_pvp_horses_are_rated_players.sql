-- ═══════════════════════════════════════════════════════════════════════
-- 20261217160642_trivia_pvp_horses_are_rated_players.sql
-- ═══════════════════════════════════════════════════════════════════════
-- TIER:        3
-- AUTHOR:      Claude (Trivia PvP lane)
-- AFFECTS:     trivia_pvp_update_rating_v1, trivia_pvp_ratings_leaderboard_v1,
--              trivia_pvp_ratings (horse rows seeded)
-- IRREVERSIBLE: no (forward rollback below)
--
-- WHY:
--   CLAUDE.md 10.5: horses earn leaderboard position and are subject to every
--   rule a human is, identically. The PvP rating writer broke that three ways:
--   a horse's rating never moved and it never got a ratings row (so the PvP
--   Elo leaderboard listed 3 players while 10 horses had played 17 rated
--   games); a horse's strength was read from the 10/25/50/100 stake band
--   instead of its own record; and every game against a horse used K=16
--   instead of 32. The leaderboard's p_include_horses also defaulted to false,
--   which 10.5 forbids.
--
-- HOW:
--   1. Rating writer: both seats read their own rating (1200 when new), K=32
--      for every game, both seats get a delta and a ratings row. match_kind is
--      still recorded as data.
--   2. Leaderboard: p_include_horses defaults to true.
--   3. Seed the 10 horses by replaying their 17 recorded games in order at
--      K=32 against the human's rating before each game (elo_after - delta,
--      read from trivia_pvp_rating_events). No human rating and no recorded
--      event is rewritten: nothing is taken from or given to a player
--      retroactively, and the event log keeps what was applied at the time.
--   Asserted: 10 horse rows, 17 horse games, every horse game a horse win.
--   One October 8 match predates rating and was never rated for either seat;
--   it stays unrated for both, as it already is for the human.
--   PINS: installed with md5(prosrc) pins on each predecessor. The record also
--   carries the equivalent md5(pg_get_functiondef(...)) of the same bodies
--   (rebuilt from the identical header and source, formula checked against
--   live functions) so a replay proves the full definition, per
--   __tests__/a-replaced-function-pins-its-installed-body.law.test.mjs.
-- ═══════════════════════════════════════════════════════════════════════

BEGIN;

DO $pre$
BEGIN
    IF md5(pg_get_functiondef('public.trivia_pvp_update_rating_v1(uuid)'::regprocedure)) IS DISTINCT FROM 'a7e7718ee107e9ac55169572ed724305' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_update_rating_v1 definition changed since this migration was written';
    END IF;
    IF md5(pg_get_functiondef('public.trivia_pvp_ratings_leaderboard_v1(boolean, integer, integer, uuid)'::regprocedure)) IS DISTINCT FROM '93a5ac4d9f906a03e4e9f01313593856' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_ratings_leaderboard_v1 definition changed since this migration was written';
    END IF;
    IF md5((SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp_update_rating_v1')) IS DISTINCT FROM 'bf41a11d34f7e8dde5dd8e085d3e3b68' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_update_rating_v1 changed since this migration was written';
    END IF;
    IF md5((SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
             WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp_ratings_leaderboard_v1')) IS DISTINCT FROM '9da34ee7aa2522fd6b857512125f807a' THEN
        RAISE EXCEPTION 'pre-flight failed: trivia_pvp_ratings_leaderboard_v1 changed since this migration was written';
    END IF;
    IF EXISTS (SELECT 1 FROM public.trivia_pvp_ratings r JOIN public.profiles p ON p.id = r.user_id WHERE p.is_horse) THEN
        RAISE EXCEPTION 'pre-flight failed: horse rating rows already exist';
    END IF;
END
$pre$;

CREATE OR REPLACE FUNCTION public.trivia_pvp_update_rating_v1(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_existing public.trivia_pvp_rating_events%ROWTYPE;
    v_match public.trivia_pvp_matches%ROWTYPE;
    v_decision public.trivia_pvp_settlement_decisions%ROWTYPE;
    v_kind text;
    v_winner uuid;
    v_p1_horse boolean := false;
    v_p2_horse boolean := false;
    v_is_horse_match boolean := false;
    v_r1 integer := 1200;
    v_r2 integer := 1200;
    v_e1 double precision;
    v_e2 double precision;
    v_s1 double precision;
    v_s2 double precision;
    v_k integer;
    v_d1 integer := 0;
    v_d2 integer := 0;
    v_new_r1 integer;
    v_new_r2 integer;
    v_tier1 text;
    v_tier2 text;
    v_match_kind text;
BEGIN
    IF (SELECT auth.role()) IS DISTINCT FROM 'service_role' AND current_user <> 'postgres' THEN
        RAISE EXCEPTION 'service_role required' USING ERRCODE = '42501';
    END IF;
    IF p_match_id IS NULL THEN
        RETURN jsonb_build_object('success', false, 'error', 'invalid_match_id');
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('trivia_pvp_elo:' || p_match_id::text));

    SELECT * INTO v_existing
      FROM public.trivia_pvp_rating_events
     WHERE match_id = p_match_id;
    IF FOUND THEN
        RETURN jsonb_build_object(
            'success', true,
            'deduped', true,
            'match_id', p_match_id,
            'p1_delta', v_existing.p1_delta,
            'p2_delta', v_existing.p2_delta,
            'p1_elo_after', v_existing.p1_elo_after,
            'p2_elo_after', v_existing.p2_elo_after
        );
    END IF;

    SELECT * INTO v_match
      FROM public.trivia_pvp_matches
     WHERE id = p_match_id;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'match_not_found');
    END IF;
    IF v_match.status NOT IN ('complete', 'completed') THEN
        RETURN jsonb_build_object('success', false, 'skipped', true, 'reason', 'match_not_complete');
    END IF;

    SELECT * INTO v_decision
      FROM public.trivia_pvp_settlement_decisions
     WHERE match_id = p_match_id;
    IF FOUND THEN
        v_kind := v_decision.decision_kind;
        v_winner := v_decision.winner_id;
    ELSE
        v_kind := v_match.settlement_kind;
        v_winner := v_match.winner_id;
    END IF;

    IF v_kind NOT IN ('win', 'tie') THEN
        RETURN jsonb_build_object('success', false, 'skipped', true, 'reason', 'non_rated_outcome', 'kind', v_kind);
    END IF;

    SELECT COALESCE(p.is_horse, false) INTO v_p1_horse FROM public.profiles AS p WHERE p.id = v_match.player1_id;
    SELECT COALESCE(p.is_horse, false) INTO v_p2_horse FROM public.profiles AS p WHERE p.id = v_match.player2_id;
    v_p1_horse := COALESCE(v_p1_horse, false);
    v_p2_horse := COALESCE(v_p2_horse, false);
    v_is_horse_match := (v_p1_horse OR v_p2_horse OR COALESCE(v_match.match_kind, '') = 'human_horse');

    -- Every seat is rated from its own record, horse or human (CLAUDE.md 10.5).
    SELECT r.elo INTO v_r1 FROM public.trivia_pvp_ratings AS r WHERE r.user_id = v_match.player1_id;
    v_r1 := COALESCE(v_r1, 1200);
    SELECT r.elo INTO v_r2 FROM public.trivia_pvp_ratings AS r WHERE r.user_id = v_match.player2_id;
    v_r2 := COALESCE(v_r2, 1200);

    v_e1 := 1.0 / (1.0 + pg_catalog.power(10.0::double precision, (v_r2 - v_r1)::double precision / 400.0));
    v_e2 := 1.0 - v_e1;

    IF v_kind = 'tie' THEN
        v_s1 := 0.5;
        v_s2 := 0.5;
    ELSIF v_winner = v_match.player1_id THEN
        v_s1 := 1.0;
        v_s2 := 0.0;
    ELSIF v_winner = v_match.player2_id THEN
        v_s1 := 0.0;
        v_s2 := 1.0;
    ELSE
        RETURN jsonb_build_object('success', false, 'skipped', true, 'reason', 'winner_unidentified');
    END IF;

    v_k := 32;
    v_d1 := pg_catalog.round((v_k * (v_s1 - v_e1))::numeric)::integer;
    v_d2 := pg_catalog.round((v_k * (v_s2 - v_e2))::numeric)::integer;

    v_new_r1 := GREATEST(100, v_r1 + v_d1);
    v_new_r2 := GREATEST(100, v_r2 + v_d2);
    v_tier1 := public.trivia_pvp_elo_tier_v1(v_new_r1);
    v_tier2 := public.trivia_pvp_elo_tier_v1(v_new_r2);
    v_match_kind := CASE WHEN v_is_horse_match THEN 'human_horse' ELSE 'human_human' END;

    BEGIN
        INSERT INTO public.trivia_pvp_ratings (
            user_id, elo, peak_elo, games_played, wins, losses, ties, tier, updated_at
        ) VALUES (
            v_match.player1_id,
            v_new_r1,
            GREATEST(1200, v_new_r1),
            1,
            CASE WHEN v_s1 = 1.0 THEN 1 ELSE 0 END,
            CASE WHEN v_s1 = 0.0 THEN 1 ELSE 0 END,
            CASE WHEN v_s1 = 0.5 THEN 1 ELSE 0 END,
            v_tier1,
            now()
        )
        ON CONFLICT (user_id) DO UPDATE SET
            elo = v_new_r1,
            peak_elo = GREATEST(public.trivia_pvp_ratings.peak_elo, v_new_r1),
            games_played = public.trivia_pvp_ratings.games_played + 1,
            wins = public.trivia_pvp_ratings.wins + CASE WHEN v_s1 = 1.0 THEN 1 ELSE 0 END,
            losses = public.trivia_pvp_ratings.losses + CASE WHEN v_s1 = 0.0 THEN 1 ELSE 0 END,
            ties = public.trivia_pvp_ratings.ties + CASE WHEN v_s1 = 0.5 THEN 1 ELSE 0 END,
            tier = v_tier1,
            updated_at = now();
    END;

    BEGIN
        INSERT INTO public.trivia_pvp_ratings (
            user_id, elo, peak_elo, games_played, wins, losses, ties, tier, updated_at
        ) VALUES (
            v_match.player2_id,
            v_new_r2,
            GREATEST(1200, v_new_r2),
            1,
            CASE WHEN v_s2 = 1.0 THEN 1 ELSE 0 END,
            CASE WHEN v_s2 = 0.0 THEN 1 ELSE 0 END,
            CASE WHEN v_s2 = 0.5 THEN 1 ELSE 0 END,
            v_tier2,
            now()
        )
        ON CONFLICT (user_id) DO UPDATE SET
            elo = v_new_r2,
            peak_elo = GREATEST(public.trivia_pvp_ratings.peak_elo, v_new_r2),
            games_played = public.trivia_pvp_ratings.games_played + 1,
            wins = public.trivia_pvp_ratings.wins + CASE WHEN v_s2 = 1.0 THEN 1 ELSE 0 END,
            losses = public.trivia_pvp_ratings.losses + CASE WHEN v_s2 = 0.0 THEN 1 ELSE 0 END,
            ties = public.trivia_pvp_ratings.ties + CASE WHEN v_s2 = 0.5 THEN 1 ELSE 0 END,
            tier = v_tier2,
            updated_at = now();
    END;

    INSERT INTO public.trivia_pvp_rating_events (
        match_id, player_1_id, player_2_id, p1_delta, p2_delta,
        p1_elo_after, p2_elo_after, match_kind, created_at
    ) VALUES (
        p_match_id, v_match.player1_id, v_match.player2_id, v_d1, v_d2,
        v_new_r1, v_new_r2, v_match_kind, now()
    );

    RETURN jsonb_build_object(
        'success', true,
        'deduped', false,
        'match_id', p_match_id,
        'match_kind', v_match_kind,
        'k_factor', v_k,
        'p1_delta', v_d1,
        'p2_delta', v_d2,
        'p1_elo_after', v_new_r1,
        'p2_elo_after', v_new_r2,
        'p1_tier', v_tier1,
        'p2_tier', v_tier2
    );
END;
$function$;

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
            COALESCE(NULLIF(btrim(p.username), ''), NULLIF(btrim(p.display_name), ''), 'Player') AS display_name,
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

DO $seed$
DECLARE
    ev record;
    v_horse uuid;
    v_human_before integer;
    v_horse_before integer;
    v_score double precision;
    v_exp double precision;
    v_delta integer;
    v_after integer;
    v_games integer := 0;
    v_rows integer;
BEGIN
    CREATE TEMP TABLE horse_seed (user_id uuid PRIMARY KEY, elo integer NOT NULL, peak integer NOT NULL,
        games integer NOT NULL, wins integer NOT NULL, losses integer NOT NULL, ties integer NOT NULL) ON COMMIT DROP;

    FOR ev IN
        SELECT e.*, m.winner_id, COALESCE(d.decision_kind, m.settlement_kind) AS kind,
               COALESCE(p1.is_horse, false) AS h1, COALESCE(p2.is_horse, false) AS h2
          FROM public.trivia_pvp_rating_events e
          JOIN public.trivia_pvp_matches m ON m.id = e.match_id
          LEFT JOIN public.trivia_pvp_settlement_decisions d ON d.match_id = e.match_id
          JOIN public.profiles p1 ON p1.id = e.player_1_id
          JOIN public.profiles p2 ON p2.id = e.player_2_id
         WHERE COALESCE(p1.is_horse, false) <> COALESCE(p2.is_horse, false)
         ORDER BY e.created_at, e.match_id
    LOOP
        IF ev.h2 THEN
            v_horse := ev.player_2_id;
            v_human_before := ev.p1_elo_after - ev.p1_delta;
        ELSE
            v_horse := ev.player_1_id;
            v_human_before := ev.p2_elo_after - ev.p2_delta;
        END IF;
        SELECT s.elo INTO v_horse_before FROM horse_seed s WHERE s.user_id = v_horse;
        v_horse_before := COALESCE(v_horse_before, 1200);
        v_score := CASE WHEN ev.kind = 'tie' THEN 0.5 WHEN ev.winner_id = v_horse THEN 1.0 ELSE 0.0 END;
        v_exp := 1.0 / (1.0 + power(10.0::double precision, (v_human_before - v_horse_before)::double precision / 400.0));
        v_delta := round((32 * (v_score - v_exp))::numeric)::integer;
        v_after := GREATEST(100, v_horse_before + v_delta);
        INSERT INTO horse_seed AS s VALUES (v_horse, v_after, GREATEST(1200, v_after), 1,
                (v_score = 1.0)::int, (v_score = 0.0)::int, (v_score = 0.5)::int)
        ON CONFLICT (user_id) DO UPDATE SET elo = v_after, peak = GREATEST(s.peak, v_after), games = s.games + 1,
                wins = s.wins + (v_score = 1.0)::int, losses = s.losses + (v_score = 0.0)::int, ties = s.ties + (v_score = 0.5)::int;
        v_games := v_games + 1;
    END LOOP;

    INSERT INTO public.trivia_pvp_ratings (user_id, elo, peak_elo, games_played, wins, losses, ties, tier, updated_at)
    SELECT s.user_id, s.elo, s.peak, s.games, s.wins, s.losses, s.ties, public.trivia_pvp_elo_tier_v1(s.elo), now()
      FROM horse_seed s;
    GET DIAGNOSTICS v_rows = ROW_COUNT;

    IF v_rows <> 10 OR v_games <> 17 OR (SELECT sum(wins) FROM horse_seed) <> 17 THEN
        RAISE EXCEPTION 'seed assertion failed: % horses, % games, % horse wins (expected 10, 17, 17)',
            v_rows, v_games, (SELECT sum(wins) FROM horse_seed);
    END IF;
END
$seed$;

DO $post$
BEGIN
    IF (SELECT p.prosrc FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp_update_rating_v1') ~ '(THEN 16|v_horse_elo|IF NOT v_p[12]_horse)' THEN
        RAISE EXCEPTION 'post-check failed: rating writer still treats horses differently';
    END IF;
    IF (SELECT pg_get_function_arguments(p.oid) FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
         WHERE n.nspname = 'public' AND p.proname = 'trivia_pvp_ratings_leaderboard_v1') !~ 'p_include_horses boolean DEFAULT true' THEN
        RAISE EXCEPTION 'post-check failed: leaderboard still defaults to leaving horses out';
    END IF;
END
$post$;

COMMIT;

-- FORWARD ROLLBACK (copy-paste; restores the previous writer and default and
-- removes only the seeded horse rows, which no human row depends on):
--   Re-run the CREATE OR REPLACE bodies of trivia_pvp_update_rating_v1 and
--   trivia_pvp_ratings_leaderboard_v1 from
--   20261124142400_trivia_integrity_elo_horse_tiers.sql and
--   20261212163455_trivia_wave_j_rpc_hardening_and_leaderboards.sql, then:
--   DELETE FROM public.trivia_pvp_ratings r USING public.profiles p
--    WHERE p.id = r.user_id AND p.is_horse;
