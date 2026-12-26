-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: function public.fn_welcome_flow_summary(integer), replaced.
-- WHY: The lane was read from one tap ("saw the offer"), so a referred player who
-- left before the offer counted as No Referral Code, and accounts older than the
-- welcome cards counted as new players (CLAUDE.md 10.73).
-- HOW: Only accounts made since the cards went live, inside the window by signup
-- time, and the lane from the referral on the account. Read only, counts only.
-- NEEDS: welcome_flow_steps, fn_welcome_flow_summary (20261225220719).
-- @live-proof: position('raw_app_meta_data' in pg_get_functiondef('public.fn_welcome_flow_summary(integer)'::regprocedure)) > 0
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

CREATE OR REPLACE FUNCTION public.fn_welcome_flow_summary(p_days integer DEFAULT 14)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $fn$
  WITH players AS (
    SELECT s.user_id, array_agg(s.step) AS steps
      FROM public.welcome_flow_steps s
     GROUP BY s.user_id
  ), laned AS (
    SELECT p.user_id, p.steps, COALESCE(pr.phone_verified, false) AS verified,
           CASE WHEN COALESCE(u.raw_app_meta_data #>> '{signup_referral,code}', '') <> ''
                  OR EXISTS (SELECT 1 FROM unnest(ARRAY['referral_player_number', 'arena_invite_code',
                       'signup_referral_expected', 'promo_signup_token', 'promo_code', 'club_invite_code',
                       'growth_reddit_welcome']) k
                       WHERE COALESCE(u.raw_user_meta_data ->> k, '') NOT IN ('', 'false'))
                  OR COALESCE(u.raw_user_meta_data ->> 'club_join_path', '') ~ '(/invite/|[?&](ref|invite|i|join|pt)=)'
                  OR ('offer' = ANY (p.steps) AND NOT 'welcome_card' = ANY (p.steps))
                THEN 'referral' ELSE 'no_code' END AS lane
      FROM players p
      JOIN auth.users u ON u.id = p.user_id
      LEFT JOIN public.profiles pr ON pr.id = p.user_id
     WHERE u.created_at >= GREATEST(timestamptz '2026-12-25 06:00:00+00',
             now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 14), 1), 90)))
  )
  SELECT COALESCE(jsonb_object_agg(lane, body), '{}'::jsonb) FROM (
    SELECT lane, jsonb_build_object(
      'players', count(*), 'phone_verified', count(*) FILTER (WHERE verified),
      'steps', (SELECT COALESCE(jsonb_object_agg(x.step, x.n), '{}'::jsonb) FROM (
                  SELECT st AS step, count(*) AS n FROM laned l2, unnest(l2.steps) st
                   WHERE l2.lane = l.lane GROUP BY st) x)) AS body
      FROM laned l GROUP BY lane) lanes;
$fn$;
REVOKE ALL ON FUNCTION public.fn_welcome_flow_summary(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.fn_welcome_flow_summary(integer) TO service_role;

-- @probe-for: public.fn_welcome_flow_summary
DO $post$
DECLARE rpc regprocedure := 'public.fn_welcome_flow_summary(integer)'::regprocedure;
BEGIN
  IF has_function_privilege('anon', rpc, 'EXECUTE') OR has_function_privilege('authenticated', rpc, 'EXECUTE')
     OR NOT has_function_privilege('service_role', rpc, 'EXECUTE')
     OR jsonb_typeof(public.fn_welcome_flow_summary(14)) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Welcome flow summary invalid';
  END IF;
END $post$;
NOTIFY pgrst, 'reload schema';
COMMIT;
