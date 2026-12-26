-- hub_first_game_and_signup_scorecard
-- TIER: 1. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: three new read-only functions for the server. Nothing is written.
-- WHY (read from production, 2026-12-26): 42 of 171 verified players from the last two
--   weeks never played a hand, and 36 of them hold chips. With 25 chips almost every
--   cash game is out of reach (50 or more to sit down), and nothing said which are not.
-- HOW: hub_first_game names one game a player who has never played can afford right
--   now: a cash seat that is open, else the next tournament, else the waiting list.
--   signup_scorecard counts signed up, verified, first hand and came back, by day and
--   by where the player came from. quiet_features names a feature people used every
--   day that nobody has managed to use for two days.
-- ROLLBACK: DROP FUNCTION public.hub_first_game(uuid), public.signup_scorecard(integer), public.quiet_features();
-- @live-proof: SELECT to_regprocedure('public.hub_first_game(uuid)') IS NOT NULL AND to_regprocedure('public.signup_scorecard(integer)') IS NOT NULL AND to_regprocedure('public.quiet_features()') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';

CREATE FUNCTION public.hub_first_game(p_user_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = 'public', 'pg_temp' AS $fn$
  WITH mine AS MATERIALIZED (
    SELECT c.id, c.name, floor(m.chip_balance * 100) / 100 AS chips
      FROM public.club_members m JOIN public.clubs c ON c.id = m.club_id
     WHERE m.user_id = p_user_id AND m.membership_lifecycle_status = 'active'
       AND m.status IN ('active', 'approved') AND c.status = 'active'
       AND c.lifecycle_status = 'active' AND c.retired_at IS NULL
       AND m.chip_balance >= 1 AND NOT public.fn_sp_player_has_played(p_user_id)
     ORDER BY m.chip_balance DESC, c.id LIMIT 1
  ), unions AS MATERIALIZED (
    SELECT u.union_id FROM public.union_clubs u JOIN mine ON mine.id = u.club_id
  ), cash AS MATERIALIZED (
    SELECT t.id, g.name, t.min_buy_in, public.fn_cash_game_open_seats(t.id) AS seats, (g.variant = 'nlh') AS holdem
      FROM mine JOIN public.cash_games g ON g.club_id = mine.id OR g.union_id IN (SELECT union_id FROM unions)
      JOIN public.tables t ON t.cluster_id = g.id
     WHERE g.enabled AND g.state = 'live' AND t.cluster_id IS NOT NULL
       AND coalesce(t.is_deleted, false) = false AND coalesce(t.lifecycle, '') <> 'closed'
       AND coalesce(t.is_private, false) = false AND coalesce(t.is_vip_only, false) = false
       AND t.min_buy_in > 0 AND t.min_buy_in <= mine.chips
  ), event AS (
    SELECT t.id, t.name, t.start_time, coalesce(t.buy_in_amount, 0) + coalesce(t.buy_in_fee, 0) AS cost
      FROM mine JOIN public.tournaments t ON t.club_id = mine.id OR t.union_id IN (SELECT union_id FROM unions)
     WHERE t.status = 'REGISTERING' AND t.tournament_type = 'MTT'
       AND coalesce(t.is_private, false) = false AND coalesce(t.is_vip_only, false) = false
       AND t.start_time BETWEEN statement_timestamp() + interval '1 minute' AND statement_timestamp() + interval '2 hours'
       AND coalesce(t.buy_in_amount, 0) + coalesce(t.buy_in_fee, 0) <= mine.chips
     ORDER BY t.start_time, t.id LIMIT 1
  ), pick AS (
    SELECT * FROM (
      SELECT 1 AS place, 'table' AS kind, id, name, min_buy_in AS cost, NULL::timestamptz AS starts_at
        FROM (SELECT * FROM cash WHERE seats > 0 ORDER BY holdem DESC, min_buy_in, seats, id LIMIT 1) a
      UNION ALL SELECT 2, 'tournament', id, name, cost, start_time FROM event
      UNION ALL SELECT 3, 'waitlist', id, name, min_buy_in, NULL
        FROM (SELECT * FROM cash ORDER BY holdem DESC, min_buy_in, id LIMIT 1) b
    ) options ORDER BY place LIMIT 1
  )
  SELECT jsonb_build_object('kind', p.kind, 'id', p.id, 'name', p.name, 'cost', p.cost, 'startsAt', p.starts_at,
                            'chips', mine.chips, 'clubId', mine.id, 'club', mine.name)
    FROM mine CROSS JOIN pick p;
$fn$;
REVOKE ALL ON FUNCTION public.hub_first_game(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hub_first_game(uuid) TO service_role;

CREATE FUNCTION public.signup_scorecard(p_days integer DEFAULT 14)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public', 'auth', 'smarter_private', 'pg_temp' AS $fn$
  WITH people AS MATERIALIZED (
    SELECT (u.created_at AT TIME ZONE 'America/Chicago')::date AS day,
           p.phone_verified IS TRUE AS verified,
           public.fn_sp_player_has_played(u.id) AS played,
           greatest(coalesce(u.last_sign_in_at, u.created_at), coalesce(p.last_active, u.created_at)) AS seen,
           coalesce(nullif(u.raw_user_meta_data ->> 'club_invite_ad_id', ''), nullif(u.raw_app_meta_data -> 'signup_referral' ->> 'adId', ''),
                    nullif(q.utm_content, ''), nullif(q.utm_campaign, ''), nullif(u.raw_user_meta_data ->> 'acquisition_utm_campaign', '')) AS ad,
           nullif(u.raw_app_meta_data -> 'signup_referral' ->> 'code', '') AS code,
           nullif(u.raw_app_meta_data -> 'signup_referral' ->> 'inviterName', '') AS inviter
      FROM smarter_private.sp_real_humans h
      JOIN auth.users u ON u.id = h.id AND u.deleted_at IS NULL
      LEFT JOIN public.profiles p ON p.id = h.id
      LEFT JOIN LATERAL (SELECT c.utm_campaign, c.utm_content FROM public.club_invite_ticket_queue c
                          WHERE c.user_id = h.id AND (c.utm_content IS NOT NULL OR c.utm_campaign IS NOT NULL) ORDER BY c.created_at LIMIT 1) q ON true
     WHERE u.created_at >= ((now() AT TIME ZONE 'America/Chicago')::date - greatest(1, least(coalesce(p_days, 14), 60)) + 1)::timestamp AT TIME ZONE 'America/Chicago'
  ), marked AS (
    -- Came back: seen again on a later Chicago day. A player who joined today cannot have yet.
    SELECT *, (seen AT TIME ZONE 'America/Chicago')::date > day AS back,
           day < (now() AT TIME ZONE 'America/Chicago')::date AS can_be_back FROM people
  ), days AS (
    SELECT day, count(*) AS signed_up, count(*) FILTER (WHERE verified) AS verified, count(*) FILTER (WHERE played) AS played,
           count(*) FILTER (WHERE back) AS back, bool_and(can_be_back) AS settled FROM marked GROUP BY day
  ), sources AS (
    SELECT CASE WHEN m.ad IS NOT NULL THEN 'ad' WHEN m.code IS NOT NULL THEN 'referral' ELSE 'other' END AS via,
           coalesce(o.label, m.ad, m.code, '') AS code, max(m.inviter) FILTER (WHERE m.ad IS NULL) AS inviter,
           count(*) AS signed_up, count(*) FILTER (WHERE m.verified) AS verified, count(*) FILTER (WHERE m.played) AS played,
           count(*) FILTER (WHERE m.back) AS back, count(*) FILTER (WHERE m.can_be_back) AS could_be_back
      FROM marked m LEFT JOIN public.club_invite_ad_offer_map o ON o.ad_or_campaign_id = m.ad
     GROUP BY 1, 2
  )
  SELECT jsonb_build_object(
    'days', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', day, 'signedUp', signed_up, 'verified', verified, 'played', played, 'back', back, 'settled', settled) ORDER BY day DESC), '[]'::jsonb) FROM days),
    'sources', (SELECT coalesce(jsonb_agg(jsonb_build_object('via', via, 'code', code, 'inviter', inviter, 'signedUp', signed_up, 'verified', verified, 'played', played, 'back', back, 'couldBeBack', could_be_back) ORDER BY signed_up DESC, code), '[]'::jsonb)
                  FROM (SELECT * FROM sources ORDER BY signed_up DESC, code LIMIT 25) s));
$fn$;
REVOKE ALL ON FUNCTION public.signup_scorecard(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.signup_scorecard(integer) TO service_role;

CREATE FUNCTION public.quiet_features()
RETURNS TABLE (feature text, name text, recent bigint, usual numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public', 'auth', 'smarter_private', 'pg_temp' AS $fn$
  -- Whether what people do in their own browser still reaches the database, so it reads
  -- the accounts that use one. Two days of nothing where eight or more are usual.
  WITH used AS (
    SELECT 'messages' AS feature, 'Messages' AS name, sender_id AS who, created_at AS at FROM public.social_messages
    UNION ALL SELECT 'friend_requests', 'Friend Requests', user_id, created_at FROM public.friendships
    UNION ALL SELECT 'follows', 'Follows', follower_id, created_at FROM public.social_follows
    UNION ALL SELECT 'likes', 'Likes', user_id, created_at FROM public.social_likes
    UNION ALL SELECT 'reactions', 'Reactions', user_id, created_at FROM public.social_interactions
    UNION ALL SELECT 'comments', 'Comments', author_id, created_at FROM public.social_comments
    UNION ALL SELECT 'posts', 'Posts', author_id, created_at FROM public.social_posts
    UNION ALL SELECT 'trivia', 'Trivia Games', user_id, created_at FROM public.trivia_sessions
    UNION ALL SELECT 'training', 'Training', user_id, created_at FROM public.training_sessions
    UNION ALL SELECT 'notifications_on', 'Turning Notifications On', user_id, created_at FROM public.push_subscriptions
    UNION ALL SELECT 'phone_verified', 'Phone Verification', user_id, first_at FROM public.welcome_flow_steps WHERE step = 'phone_verified'
    UNION ALL SELECT 'tutorial', 'The Tutorial', user_id, claimed_at FROM public.hub_tutorial_claims
    UNION ALL SELECT 'signups', 'Sign Ups', id, created_at FROM auth.users
  )
  SELECT u.feature, u.name, count(*) FILTER (WHERE u.at > now() - interval '2 days'),
         round(count(*) FILTER (WHERE u.at <= now() - interval '2 days') / 7.0, 1)
    FROM used u JOIN smarter_private.sp_real_humans h ON h.id = u.who
   WHERE u.at > now() - interval '16 days'
   GROUP BY u.feature, u.name
  HAVING count(*) FILTER (WHERE u.at > now() - interval '2 days') = 0
     AND count(*) FILTER (WHERE u.at <= now() - interval '2 days') >= 56
   ORDER BY 4 DESC;
$fn$;
REVOKE ALL ON FUNCTION public.quiet_features() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.quiet_features() TO service_role;

COMMIT;
