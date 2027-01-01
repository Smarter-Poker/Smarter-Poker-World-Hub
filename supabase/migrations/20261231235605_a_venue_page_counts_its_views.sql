-- 20261231235605_a_venue_page_counts_its_views.sql
-- TIER: 3. AUTHOR: Poker Near Me (claude).
-- AFFECTS: new table public.pnm_venue_views; new functions
-- public.pnm_count_venue_view(integer) and public.poker_near_me_week().
-- IRREVERSIBLE: no. Roll back with DROP FUNCTION on both and DROP TABLE.
--
-- WHY: an owner has no reason to claim a listing he thinks nobody sees, and we
-- could not say how many people look at one: nothing counted it. Five of 522
-- rooms were claimed on December 31, 2026. One count per venue per day is kept.
-- Nothing about the viewer is stored. The weekly figures are for the owner's
-- daily email: what real people did, with the week before beside it. Test
-- groups are left out with the function that marks them.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$ BEGIN
 IF to_regclass('public.pnm_venue_views') IS NOT NULL OR to_regprocedure('public.pnm_count_venue_view(integer)') IS NOT NULL
  OR to_regprocedure('public.poker_near_me_week()') IS NOT NULL OR to_regprocedure('smarter_private.hg_is_fixture_group(uuid)') IS NULL
 THEN RAISE EXCEPTION 'pre-flight failed: venue view objects drifted'; END IF;
END $pre$;

CREATE TABLE public.pnm_venue_views(
 venue_id integer NOT NULL REFERENCES public.poker_venues(id) ON DELETE CASCADE,
 day date NOT NULL, views integer NOT NULL DEFAULT 0 CHECK(views>=0), PRIMARY KEY(venue_id,day)
);
ALTER TABLE public.pnm_venue_views ENABLE ROW LEVEL SECURITY;
CREATE POLICY internal_only ON public.pnm_venue_views FOR ALL USING(false) WITH CHECK(false);
REVOKE ALL ON TABLE public.pnm_venue_views FROM PUBLIC,anon,authenticated,service_role;

-- Adds one and answers how many in the last 30 days, this one included. NULL for a venue nobody may see.
CREATE FUNCTION public.pnm_count_venue_view(p_venue integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $$
DECLARE today date:=(now() AT TIME ZONE 'America/Chicago')::date; total integer;
BEGIN
 INSERT INTO public.pnm_venue_views(venue_id,day,views)
 SELECT v.id,today,1 FROM public.poker_venues v WHERE v.id=p_venue AND v.is_active AND NOT coalesce(v.is_suppressed,false) AND v.home_group_id IS NULL
 ON CONFLICT(venue_id,day) DO UPDATE SET views=public.pnm_venue_views.views+1;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT sum(w.views)::integer INTO total FROM public.pnm_venue_views w WHERE w.venue_id=p_venue AND w.day>today-30;
 RETURN total;
END $$;
REVOKE ALL ON FUNCTION public.pnm_count_venue_view(integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.pnm_count_venue_view(integer) TO service_role;

CREATE FUNCTION public.poker_near_me_week() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,public AS $$
 WITH t AS (SELECT (now() AT TIME ZONE 'America/Chicago')::date AS d), n AS (SELECT now() AS at)
 SELECT jsonb_build_object(
  'venueViews',(SELECT jsonb_build_array(coalesce(sum(views) FILTER(WHERE day>t.d-7),0),coalesce(sum(views) FILTER(WHERE day<=t.d-7),0)) FROM public.pnm_venue_views,t WHERE day>t.d-14),
  'claims',(SELECT jsonb_build_array(count(*) FILTER(WHERE claimed_at>n.at-interval '7 days'),count(*) FILTER(WHERE claimed_at<=n.at-interval '7 days')) FROM public.poker_venues,n WHERE is_claimed AND claimed_at>n.at-interval '14 days'),
  'games',(SELECT jsonb_build_array(count(*) FILTER(WHERE g.scheduled_date>t.d-7),count(*) FILTER(WHERE g.scheduled_date<=t.d-7)) FROM public.commander_home_games g,t
    WHERE g.scheduled_date>t.d-14 AND g.scheduled_date<=t.d AND g.status IN ('in_progress','completed') AND NOT smarter_private.hg_is_fixture_group(g.group_id)),
  'checkins',(SELECT jsonb_build_array(count(*) FILTER(WHERE created_at>n.at-interval '7 days'),count(*) FILTER(WHERE created_at<=n.at-interval '7 days')) FROM public.venue_checkins,n WHERE created_at>n.at-interval '14 days'),
  'reviews',(SELECT jsonb_build_array(count(*) FILTER(WHERE created_at>n.at-interval '7 days'),count(*) FILTER(WHERE created_at<=n.at-interval '7 days')) FROM public.venue_reviews,n WHERE created_at>n.at-interval '14 days'),
  'emailsSent',(SELECT jsonb_build_array(count(*) FILTER(WHERE touch1_sent_at>n.at-interval '7 days'),count(*) FILTER(WHERE touch1_sent_at<=n.at-interval '7 days')) FROM public.growth_auto_outreach_queue,n WHERE touch1_sent_at>n.at-interval '14 days'),
  'replies',(SELECT jsonb_build_array(count(*) FILTER(WHERE replied_at>n.at-interval '7 days'),count(*) FILTER(WHERE replied_at<=n.at-interval '7 days')) FROM public.growth_auto_outreach_queue,n WHERE replied_at>n.at-interval '14 days'))
$$;
REVOKE ALL ON FUNCTION public.poker_near_me_week() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.poker_near_me_week() TO service_role;

DO $post$ DECLARE w jsonb:=public.poker_near_me_week(); k text; BEGIN
 FOREACH k IN ARRAY ARRAY['venueViews','claims','games','checkins','reviews','emailsSent','replies'] LOOP
  IF jsonb_array_length(w->k) IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'weekly figure % is wrong: %',k,w->k; END IF;
 END LOOP;
 IF has_function_privilege('anon','public.pnm_count_venue_view(integer)','EXECUTE') OR has_table_privilege('authenticated','public.pnm_venue_views','SELECT')
 THEN RAISE EXCEPTION 'venue view access is wrong'; END IF;
END $post$;
COMMIT;
