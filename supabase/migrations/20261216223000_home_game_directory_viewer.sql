-- TIER: 3. AUTHOR: Home Games. AFFECTS: discovery. IRREVERSIBLE: no.
-- The browser cannot call the service membership roster. Only expose whether
-- this specific viewer belongs to each already-visible public group.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_night_directory(uuid[])'::regprocedure)) IS DISTINCT FROM '0d296d175ecf70c0eaa7cbdf3d2719fb'
 THEN RAISE EXCEPTION 'pre-flight failed: directory drift'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.hg_night_directory(p_groups uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE viewer uuid:=auth.uid(); result jsonb;
BEGIN
 IF viewer IS NULL OR cardinality(p_groups)>100 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
 SELECT coalesce(jsonb_object_agg(g.id,jsonb_build_object(
   'member',g.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m
      WHERE m.group_id=g.id AND m.user_id=viewer AND m.status='approved'),
   'live',EXISTS(SELECT 1 FROM public.commander_home_games e WHERE e.group_id=g.id AND e.status='in_progress'),
   'friends',(SELECT count(DISTINCT r.user_id)
     FROM public.commander_home_games e JOIN public.commander_home_game_tables t ON t.game_id=e.id
     JOIN public.commander_home_seat_reservations r ON r.table_id=t.id
     WHERE e.group_id=g.id AND e.status IN ('scheduled','confirmed','in_progress')
       AND (e.status='in_progress' OR e.scheduled_date>=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(g.timezone,''),'America/Chicago'))::date)
       AND t.status IN ('running','open_for_rsvp') AND r.status IN ('reserved','seated') AND NOT r.is_guest
       AND (g.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.id
         AND m.user_id=viewer AND m.status='approved') OR (r.show_to_followers AND EXISTS(
           SELECT 1 FROM public.social_pages s JOIN public.social_page_followers f ON f.page_id=s.id
           WHERE s.linked_entity_type='home_group' AND s.linked_entity_id=g.id::text AND s.is_public
             AND f.user_id=viewer AND f.status='approved')))
       AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
         AND ((f.user_id=viewer AND f.friend_id=r.user_id) OR (f.friend_id=viewer AND f.user_id=r.user_id))))
  )), '{}'::jsonb) INTO result
 FROM public.commander_home_groups g WHERE g.id=ANY(p_groups) AND g.is_active AND NOT g.is_private
 AND (greatest(g.last_activity_at,g.created_at)>=now()-interval '45 days' OR g.visibility_override_until>now())
 AND NOT EXISTS(SELECT 1 FROM public.social_pages s WHERE s.linked_entity_type='home_group'
    AND s.linked_entity_id=g.id::text AND s.is_public IS NOT TRUE)
 AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.id AND m.user_id=viewer AND m.status IN ('declined','banned'));
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.hg_night_directory(uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_night_directory(uuid[]) TO authenticated;
DO $post$
BEGIN
 IF has_function_privilege('anon','public.hg_night_directory(uuid[])','EXECUTE') OR
    NOT has_function_privilege('authenticated','public.hg_night_directory(uuid[])','EXECUTE')
 THEN RAISE EXCEPTION 'post-apply assertion failed: directory access'; END IF;
END $post$;
NOTIFY pgrst,'reload schema';
COMMIT;
-- ROLLBACK: restore the previously installed directory with the original grants.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.hg_night_directory(p_groups uuid[]) RETURNS jsonb
-- LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
-- DECLARE viewer uuid:=auth.uid(); result jsonb;
-- BEGIN
--  IF viewer IS NULL OR cardinality(p_groups)>100 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
--  SELECT coalesce(jsonb_object_agg(g.id,jsonb_build_object(
--    'live',EXISTS(SELECT 1 FROM public.commander_home_games e WHERE e.group_id=g.id AND e.status='in_progress'),
--    'friends',(SELECT count(DISTINCT r.user_id)
--      FROM public.commander_home_games e JOIN public.commander_home_game_tables t ON t.game_id=e.id
--      JOIN public.commander_home_seat_reservations r ON r.table_id=t.id
--      WHERE e.group_id=g.id AND e.status IN ('scheduled','confirmed','in_progress')
--        AND (e.status='in_progress' OR e.scheduled_date>=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(g.timezone,''),'America/Chicago'))::date)
--        AND t.status IN ('running','open_for_rsvp') AND r.status IN ('reserved','seated') AND NOT r.is_guest
--        AND (g.owner_id=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.id
--          AND m.user_id=viewer AND m.status='approved') OR (r.show_to_followers AND EXISTS(
--            SELECT 1 FROM public.social_pages s JOIN public.social_page_followers f ON f.page_id=s.id
--            WHERE s.linked_entity_type='home_group' AND s.linked_entity_id=g.id::text AND s.is_public
--              AND f.user_id=viewer AND f.status='approved')))
--        AND EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted'
--          AND ((f.user_id=viewer AND f.friend_id=r.user_id) OR (f.friend_id=viewer AND f.user_id=r.user_id))))
--   )), '{}'::jsonb) INTO result
--  FROM public.commander_home_groups g WHERE g.id=ANY(p_groups) AND g.is_active AND NOT g.is_private
--  AND (greatest(g.last_activity_at,g.created_at)>=now()-interval '45 days' OR g.visibility_override_until>now())
--  AND NOT EXISTS(SELECT 1 FROM public.social_pages s WHERE s.linked_entity_type='home_group'
--     AND s.linked_entity_id=g.id::text AND s.is_public IS NOT TRUE)
--  AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m WHERE m.group_id=g.id AND m.user_id=viewer AND m.status IN ('declined','banned'));
--  RETURN result;
-- END $$;
-- REVOKE ALL ON FUNCTION public.hg_night_directory(uuid[]) FROM PUBLIC,anon;
-- GRANT EXECUTE ON FUNCTION public.hg_night_directory(uuid[]) TO authenticated;
-- COMMIT;
