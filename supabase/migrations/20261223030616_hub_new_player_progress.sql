-- TIER: 2. AUTHOR: Claude. IRREVERSIBLE: no.
-- AFFECTS: public.hub_new_player_progress(integer) (new, read-only, service_role only).
-- WHY: The Hub report could say what was tapped but not whether a new player
-- ever played a hand or returned. Throwaway accounts from automated checks
-- (PostDeploy..., crest_cert_...) outnumbered people about ten to one, so every
-- raw count of new accounts was wrong.
-- HOW: One row per Central day an account was created, counted from
-- smarter_private.sp_real_humans, the platform's one definition of a real
-- person. Totals only: no account leaves the function.
-- ROLLBACK: DROP FUNCTION public.hub_new_player_progress(integer);
-- @live-proof: (SELECT has_function_privilege('service_role','public.hub_new_player_progress(integer)','EXECUTE') AND NOT has_function_privilege('authenticated','public.hub_new_player_progress(integer)','EXECUTE') AND NOT has_function_privilege('anon','public.hub_new_player_progress(integer)','EXECUTE'))
BEGIN;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '8s';
CREATE FUNCTION public.hub_new_player_progress(p_days integer)
RETURNS TABLE (day date, joined bigint, toured bigint, in_club bigint, played_hand bigint, came_back bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $fn$
  SELECT (h.created_at AT TIME ZONE 'America/Chicago')::date,
    count(*),
    count(*) FILTER (WHERE EXISTS (SELECT FROM public.hub_tutorial_claims AS t WHERE t.user_id = h.id AND t.world = 'poker')),
    count(*) FILTER (WHERE EXISTS (SELECT FROM public.club_members AS m WHERE m.user_id = h.id)),
    count(*) FILTER (WHERE EXISTS (SELECT FROM public.player_stats AS s WHERE s.user_id = h.id
      AND (s.hands_dealt > 0 OR s.hands_played > 0))),
    count(*) FILTER (WHERE (h.last_seen AT TIME ZONE 'America/Chicago')::date > (h.created_at AT TIME ZONE 'America/Chicago')::date)
  FROM smarter_private.sp_real_humans AS h
  WHERE h.created_at >= ((now() AT TIME ZONE 'America/Chicago')::date - (least(greatest(p_days, 1), 90) - 1))::timestamp AT TIME ZONE 'America/Chicago'
  GROUP BY 1 ORDER BY 1;
$fn$;
REVOKE ALL ON FUNCTION public.hub_new_player_progress(integer) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.hub_new_player_progress(integer) TO service_role;
COMMIT;
