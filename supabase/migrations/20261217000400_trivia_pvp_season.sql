-- Tier 2. Viewer-only competition dashboard. Derived from settled matches.
-- No standings writes, prize issuance, queue changes or settlement changes.
-- Rollback: remove the API consumer before dropping public.trivia_pvp_season_v1(uuid).
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE FUNCTION public.trivia_pvp_season_v1(p_user_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path = ''
AS $body$
DECLARE
    today_ct date := (statement_timestamp() AT TIME ZONE 'America/Chicago')::date;
    month_ct date := date_trunc('month', today_ct::timestamp)::date;
    week_ct date := date_trunc('week', today_ct::timestamp)::date;
    payload jsonb;
BEGIN
    IF auth.role() IS DISTINCT FROM 'service_role' OR p_user_id IS NULL THEN
        RAISE EXCEPTION 'service role and viewer required' USING ERRCODE='42501';
    END IF;
    WITH results AS MATERIALIZED (
        SELECT m.id, m.completed_at, (m.completed_at AT TIME ZONE 'America/Chicago')::date AS day,
               seat.player, seat.rival, seat.score, seat.against,
               CASE WHEN d.decision_kind = 'tie' THEN 1 WHEN d.winner_id = seat.player THEN 3 ELSE 0 END AS points
        FROM public.trivia_pvp_matches m
        JOIN public.trivia_pvp_settlement_decisions d ON d.match_id=m.id
        CROSS JOIN LATERAL (VALUES
            (m.player1_id,m.player2_id,d.player1_score,d.player2_score),
            (m.player2_id,m.player1_id,d.player2_score,d.player1_score)
        ) seat(player,rival,score,against)
        WHERE m.engine_version='pvp-v2' AND m.status IN ('complete','completed')
          AND m.completed_at IS NOT NULL AND d.decision_kind IN ('win','tie')
          AND (m.completed_at >= ((month_ct - interval '1 month') AT TIME ZONE 'America/Chicago')
               OR p_user_id IN (m.player1_id,m.player2_id))
    ), windows(period,first_day,end_day) AS (
        VALUES ('week',week_ct,week_ct+7),('previousWeek',week_ct-7,week_ct),
               ('month',month_ct,(month_ct+interval '1 month')::date),
               ('previousMonth',(month_ct-interval '1 month')::date,month_ct)
    ), totals AS (
        SELECT w.period,r.player, count(*) AS played,sum(points) AS pts,
               count(*) FILTER (WHERE points=3) AS wins, sum(score) AS correct,
               sum(points) FILTER (WHERE day < end_day-3) AS qualifying,
               count(*) FILTER (WHERE day < end_day-3) AS starts,
               sum(points) FILTER (WHERE day >= end_day-3) AS finals
          FROM results r JOIN windows w ON r.day>=w.first_day AND r.day<w.end_day
         GROUP BY w.period,r.player
    ), ranks AS (
        SELECT t.*,row_number() OVER (PARTITION BY period ORDER BY pts DESC,wins DESC,correct DESC,player) AS slot,
               rank() OVER (PARTITION BY period ORDER BY pts DESC,wins DESC,correct DESC) AS place,
               row_number() OVER (PARTITION BY period ORDER BY qualifying DESC NULLS LAST,starts DESC,player) AS seed
          FROM totals t
    ), boards AS (
        SELECT w.period,jsonb_build_object('start',w.first_day,'end',w.end_day,
            'players',count(r.player),
            'leaders',coalesce(jsonb_agg(jsonb_build_object('name',coalesce(nullif(trim(p.display_name),''),nullif(trim(p.username),'')),
                'rank',r.place,'points',r.pts,'wins',r.wins,'games',r.played,'me',r.player=p_user_id)
                ORDER BY r.slot) FILTER (WHERE r.slot<=5 AND coalesce(nullif(trim(p.display_name),''),nullif(trim(p.username),'')) IS NOT NULL),'[]'::jsonb),
            'rank',max(r.place) FILTER (WHERE r.player=p_user_id),
            'points',coalesce(max(r.pts) FILTER (WHERE r.player=p_user_id),0),
            'qualified',coalesce(bool_or(r.player=p_user_id AND r.starts>0 AND r.seed<=8),false),
            'finals',coalesce(jsonb_agg(jsonb_build_object('name',coalesce(nullif(trim(p.display_name),''),nullif(trim(p.username),'')),
                'points',coalesce(r.finals,0),'me',r.player=p_user_id)
                ORDER BY coalesce(r.finals,0) DESC,r.seed,r.player) FILTER (WHERE r.starts>0 AND r.seed<=8 AND coalesce(nullif(trim(p.display_name),''),nullif(trim(p.username),'')) IS NOT NULL),'[]'::jsonb)
        ) AS board
        FROM windows w LEFT JOIN ranks r USING(period) LEFT JOIN public.profiles p ON p.id=r.player AND (r.slot<=5 OR r.seed<=8)
        GROUP BY w.period,w.first_day,w.end_day
    ), mine AS (
        SELECT *,row_number() OVER (ORDER BY completed_at DESC,id DESC) AS seq,
               count(*) FILTER (WHERE points<>3) OVER (ORDER BY completed_at DESC,id DESC) AS run
          FROM results WHERE player=p_user_id
    ), mastery AS (
        SELECT q.category,count(*) AS attempts,count(*) FILTER (WHERE a.is_correct) AS correct
        FROM mine m JOIN public.trivia_pvp_session_links l ON l.match_id=m.id AND l.user_id=p_user_id
        JOIN public.trivia_session_answers a ON a.session_id=l.session_id
        JOIN public.trivia_question_revisions q ON q.id=a.revision_id
        WHERE m.seq<=20 AND a.outcome IS NOT NULL AND a.server_voided_at IS NULL
        GROUP BY q.category HAVING count(*)>=2
    ), peers AS (
        SELECT r.player,avg(r.score) AS score
        FROM results r JOIN public.trivia_pvp_ratings pr ON pr.user_id=r.player
        JOIN public.trivia_pvp_ratings me ON me.user_id=p_user_id
        WHERE r.player<>p_user_id AND r.day>=month_ct AND abs(pr.elo-me.elo)<=100
        GROUP BY r.player
    )
    SELECT jsonb_build_object('today',today_ct,'finalsStart',(month_ct+interval '1 month')::date-3,
        'boards',(SELECT jsonb_object_agg(period,board) FROM boards),
        'career',jsonb_build_object('games',count(*),'best',max(score),
            'todayGames',count(*) FILTER (WHERE day=today_ct),
            'todayBest',max(score) FILTER (WHERE day=today_ct),
            'todayWins',count(*) FILTER (WHERE day=today_ct AND points=3),
            'streak',count(*) FILTER (WHERE run=0),
            'bestStreak',coalesce((SELECT max(n) FROM (SELECT count(*) n FROM mine WHERE points=3 GROUP BY run) t),0),
            'rivalWins',coalesce((SELECT max(n) FROM (SELECT count(*) n FROM mine WHERE points=3 GROUP BY rival) t),0),
            'monthAverage',round(avg(score) FILTER (WHERE day>=month_ct),1),
            'lastFive',round(avg(score) FILTER (WHERE seq<=5),1),
            'priorFive',round(avg(score) FILTER (WHERE seq BETWEEN 6 AND 10),1)),
        'peers',(SELECT CASE WHEN count(*)>=5 THEN round(avg(score),1) END FROM peers),
        'mastery',coalesce((SELECT jsonb_agg(to_jsonb(k) ORDER BY k.attempts DESC,k.category) FROM mastery k),'[]'::jsonb)
    ) INTO payload FROM mine;
    RETURN payload;
END;
$body$;
REVOKE ALL ON FUNCTION public.trivia_pvp_season_v1(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trivia_pvp_season_v1(uuid) TO service_role;
DO $check$
BEGIN
    IF has_function_privilege('anon','public.trivia_pvp_season_v1(uuid)','EXECUTE')
        OR has_function_privilege('authenticated','public.trivia_pvp_season_v1(uuid)','EXECUTE')
        OR NOT has_function_privilege('service_role','public.trivia_pvp_season_v1(uuid)','EXECUTE') THEN
        RAISE EXCEPTION 'PvP season viewer grants invalid';
    END IF;
END $check$;
COMMIT;
