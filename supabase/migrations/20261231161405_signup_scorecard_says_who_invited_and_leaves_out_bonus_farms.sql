-- signup_scorecard_says_who_invited_and_leaves_out_bonus_farms
-- TIER: 1 (one read-only function replaced; same name, arguments and existing keys).
-- AFFECTS: signup_scorecard(integer).
-- ROLLBACK: the previous body is in 20261226202643_hub_first_game_and_signup_scorecard.sql.
--
-- WHY (read from production, 2026-12-31):
--   1. "Invite links" mixed the owner's own ad and email links with real invitations.
--      Of 397 invited signups in two weeks, 242 came through the owner's link.
--   2. 22 accounts opened to farm the free chips on 2026-12-28 and 12-29 were counted
--      as players. They verified, emptied the chips and left, so visitors from Google
--      looked as if they never came back. Accounts refused the signup bonus as
--      duplicates are now counted on their own (heldBack) and left out of the rates.
--   3. The site's own menu links (utm_source world_hub_..., hub_...) read as a source.
CREATE OR REPLACE FUNCTION public.signup_scorecard(p_days integer DEFAULT 14)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = 'public', 'auth', 'smarter_private', 'pg_temp' AS $fn$
  WITH everyone AS MATERIALIZED (
    SELECT (u.created_at AT TIME ZONE 'America/Chicago')::date AS day,
           p.phone_verified IS TRUE AS verified,
           public.fn_sp_player_has_played(u.id) AS played,
           greatest(coalesce(u.last_sign_in_at, u.created_at), coalesce(p.last_active, u.created_at)) AS seen,
           coalesce(nullif(u.raw_user_meta_data ->> 'club_invite_ad_id', ''), nullif(u.raw_app_meta_data -> 'signup_referral' ->> 'adId', ''),
                    nullif(q.utm_content, ''), nullif(q.utm_campaign, ''), nullif(u.raw_user_meta_data ->> 'acquisition_utm_campaign', '')) AS ad,
           nullif(u.raw_app_meta_data -> 'signup_referral' ->> 'code', '') AS code,
           nullif(u.raw_app_meta_data -> 'signup_referral' ->> 'inviterName', '') AS inviter,
           h.referred_by,
           h.referred_by IS NOT NULL AND EXISTS (SELECT 1 FROM smarter_private.sp_real_humans f WHERE f.id = h.referred_by) AS friend,
           lower(coalesce(u.raw_user_meta_data ->> 'acquisition_utm_source', '')) AS src,
           lower(coalesce(u.raw_user_meta_data ->> 'acquisition_utm_medium', '')) AS medium,
           EXISTS (SELECT 1 FROM public.ca_signup_bonus_reviews r WHERE r.user_id = u.id AND r.decision = 'denied') AS held_back
      FROM smarter_private.sp_real_humans h
      JOIN auth.users u ON u.id = h.id AND u.deleted_at IS NULL
      LEFT JOIN public.profiles p ON p.id = h.id
      LEFT JOIN LATERAL (SELECT c.utm_campaign, c.utm_content FROM public.club_invite_ticket_queue c
                          WHERE c.user_id = h.id AND (c.utm_content IS NOT NULL OR c.utm_campaign IS NOT NULL) ORDER BY c.created_at LIMIT 1) q ON true
     WHERE u.created_at >= ((now() AT TIME ZONE 'America/Chicago')::date - greatest(1, least(coalesce(p_days, 14), 60)) + 1)::timestamp AT TIME ZONE 'America/Chicago'
  ), marked AS (
    -- Came back: seen again on a later Chicago day. A player who joined today cannot have yet.
    SELECT *, (seen AT TIME ZONE 'America/Chicago')::date > day AS back,
           day < (now() AT TIME ZONE 'America/Chicago')::date AS can_be_back,
           CASE WHEN ad IS NOT NULL THEN 'ad'
                WHEN friend THEN 'friend'
                WHEN referred_by IS NOT NULL THEN 'own_link'
                WHEN medium IN ('ai', 'ai_referral', 'geo') OR src ~ '^(chatgpt|openai|perplexity|claude|gemini|copilot|grok)' THEN 'ai'
                WHEN src IN ('google', 'bing', 'duckduckgo', 'yahoo', 'brave', 'ecosia') THEN 'search'
                WHEN medium = 'email' OR src IN ('email', 'newsletter', 'lifecycle', 'organic_drip') THEN 'email'
                WHEN src = '' OR src ~ '^(world_hub|hub_)' THEN 'unknown'
                WHEN medium = 'social' OR src IN ('fb', 'facebook', 'ig', 'instagram', 'reddit', 'reddit_organic', 'x', 'twitter', 'tiktok', 'youtube', 'linkedin', 'threads') THEN 'social'
                ELSE 'other' END AS channel
      FROM everyone WHERE NOT held_back
  ), days AS (
    SELECT day, count(*) AS signed_up, count(*) FILTER (WHERE verified) AS verified, count(*) FILTER (WHERE played) AS played,
           count(*) FILTER (WHERE back) AS back, bool_and(can_be_back) AS settled FROM marked GROUP BY day
  ), channels AS (
    SELECT channel, count(*) AS signed_up, count(*) FILTER (WHERE verified) AS verified, count(*) FILTER (WHERE played) AS played,
           count(*) FILTER (WHERE back) AS back, count(*) FILTER (WHERE can_be_back) AS could_be_back,
           count(DISTINCT referred_by) FILTER (WHERE channel = 'friend') AS inviters
      FROM marked GROUP BY channel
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
    'channels', (SELECT coalesce(jsonb_agg(jsonb_build_object('channel', channel, 'signedUp', signed_up, 'verified', verified, 'played', played, 'back', back, 'couldBeBack', could_be_back, 'inviters', inviters) ORDER BY signed_up DESC, channel), '[]'::jsonb) FROM channels),
    'heldBack', (SELECT count(*) FROM everyone WHERE held_back),
    'sources', (SELECT coalesce(jsonb_agg(jsonb_build_object('via', via, 'code', code, 'inviter', inviter, 'signedUp', signed_up, 'verified', verified, 'played', played, 'back', back, 'couldBeBack', could_be_back) ORDER BY signed_up DESC, code), '[]'::jsonb)
                  FROM (SELECT * FROM sources ORDER BY signed_up DESC, code LIMIT 25) s));
$fn$;
REVOKE ALL ON FUNCTION public.signup_scorecard(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.signup_scorecard(integer) TO service_role;
