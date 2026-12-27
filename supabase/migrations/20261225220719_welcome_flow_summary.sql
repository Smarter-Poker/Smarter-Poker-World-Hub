-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: new function public.fn_welcome_flow_summary(integer).
-- WHY: /admin/signup-health shows where new players stop in their first screens
-- (CLAUDE.md 10.73). Counts only, never who.
-- HOW: Players whose first recorded step is inside the window, by lane, with how
-- many reached each step and how many verified their phone. Read only.
-- NEEDS: welcome_flow_steps (the table, shipped just before this file).
-- @live-proof: to_regprocedure('public.fn_welcome_flow_summary(integer)') IS NOT NULL
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';

CREATE FUNCTION public.fn_welcome_flow_summary(p_days integer DEFAULT 14)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public
AS $fn$
  WITH players AS (
    SELECT s.user_id, array_agg(s.step) AS steps
      FROM public.welcome_flow_steps s
     GROUP BY s.user_id
    HAVING min(s.first_at) >= now() - make_interval(days => LEAST(GREATEST(COALESCE(p_days, 14), 1), 90))
  ), laned AS (
    SELECT p.user_id, p.steps, COALESCE(pr.phone_verified, false) AS verified,
           CASE WHEN 'offer' = ANY (p.steps) THEN 'referral' ELSE 'no_code' END AS lane
      FROM players p LEFT JOIN public.profiles pr ON pr.id = p.user_id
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
     OR public.fn_welcome_flow_summary(14) IS DISTINCT FROM '{}'::jsonb THEN
    RAISE EXCEPTION 'Welcome flow summary invalid';
  END IF;
END $post$;
NOTIFY pgrst, 'reload schema';
COMMIT;
