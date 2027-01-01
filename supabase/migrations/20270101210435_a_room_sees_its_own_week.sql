-- TIER: 2   AFFECTS: public.pnm_room_week (new)
-- IRREVERSIBLE: no
-- Owner order 2027-01-01: a weekly report for the people who run a room. Totals only, for the
-- last seven Chicago days and the seven before, and only to somebody allowed to see that
-- room's numbers. No player is named and nothing is sent to anybody.
-- ROLLBACK: DROP FUNCTION public.pnm_room_week(integer);
BEGIN;
SET LOCAL lock_timeout = '2s';
DO $$ BEGIN
  IF to_regprocedure('public.pnm_room_week(integer)') IS NOT NULL THEN RAISE EXCEPTION 'pnm_room_week already exists'; END IF;
END $$;

CREATE FUNCTION public.pnm_room_week(p_venue_id integer) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'America/Chicago')::date;
  v_week timestamptz := (v_today - 6)::timestamp AT TIME ZONE 'America/Chicago';
  v_before timestamptz := (v_today - 13)::timestamp AT TIME ZONE 'America/Chicago';
BEGIN
  IF auth.uid() IS NULL OR (public.pnm_contribution_permissions(auth.uid(), p_venue_id)->>'can_view_analytics')::boolean IS NOT TRUE THEN
    RAISE EXCEPTION 'not allowed to see this room''s numbers' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object('from', v_today - 6, 'to', v_today,
    'views', (SELECT jsonb_build_array(coalesce(sum(views) FILTER (WHERE day >= v_today - 6), 0), coalesce(sum(views) FILTER (WHERE day < v_today - 6), 0))
      FROM public.pnm_venue_views WHERE venue_id = p_venue_id AND day BETWEEN v_today - 13 AND v_today),
    'saves', (SELECT jsonb_build_array(count(*) FILTER (WHERE created_at >= v_week), count(*) FILTER (WHERE created_at < v_week))
      FROM public.poker_near_me_favorites WHERE venue_id = p_venue_id::text AND created_at >= v_before),
    'checkins', (SELECT jsonb_build_array(count(*) FILTER (WHERE created_at >= v_week), count(*) FILTER (WHERE created_at < v_week))
      FROM public.venue_checkins WHERE venue_id = p_venue_id AND created_at >= v_before),
    'reports', (SELECT jsonb_build_array(count(*) FILTER (WHERE created_at >= v_week), count(*) FILTER (WHERE created_at < v_week))
      FROM public.live_games WHERE venue_id = p_venue_id AND created_at >= v_before),
    'reviews', (SELECT jsonb_build_array(count(*) FILTER (WHERE created_at >= v_week), count(*) FILTER (WHERE created_at < v_week))
      FROM public.venue_reviews WHERE venue_id = p_venue_id AND is_flagged IS NOT TRUE AND created_at >= v_before));
END $$;
REVOKE ALL ON FUNCTION public.pnm_room_week(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pnm_room_week(integer) TO authenticated;
COMMIT;
