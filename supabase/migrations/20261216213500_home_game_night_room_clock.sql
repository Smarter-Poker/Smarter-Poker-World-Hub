-- TIER: 3. AUTHOR: Home Games. AFFECTS: game night times and directory. IRREVERSIBLE: no.
-- Commander stores room-local date and time, with an optional event override.
-- Resolve the room clock before comparing dates, including west of UTC at night.
BEGIN;
SET LOCAL lock_timeout='3s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_night(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '443115f6c0ab98d914b08264b08bdac5'
 OR md5(pg_get_functiondef('public.hg_night_directory(uuid[])'::regprocedure)) IS DISTINCT FROM '5975dac5d813da53ff86aa68adb3dbd7'
 THEN RAISE EXCEPTION 'pre-flight failed: community read or write drift'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.hg_night_directory(p_groups uuid[]) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE viewer uuid:=auth.uid(); result jsonb;
BEGIN
 IF viewer IS NULL OR cardinality(p_groups)>100 THEN RAISE EXCEPTION 'INVALID_REQUEST'; END IF;
 SELECT coalesce(jsonb_object_agg(g.id,jsonb_build_object(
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

CREATE OR REPLACE FUNCTION public.hg_night(p_group uuid,p_action text DEFAULT 'read',p_data jsonb DEFAULT '{}') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
DECLARE
 viewer uuid:=auth.uid(); host uuid; staff boolean; private_group boolean; target uuid:=(p_data->>'id')::uuid;
 body text:=trim(p_data->>'body'); image text:=nullif(p_data->>'photo',''); opts jsonb; choice text:=p_data->>'choice';
 is_liked boolean; result jsonb; post_kind text:='update';
BEGIN
 IF viewer IS NULL OR p_action IS NULL OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 IF p_action<>'read' THEN
   PERFORM pg_advisory_xact_lock(hashtextextended('night:'||p_group::text,0));
 END IF;
 SELECT g.owner_id,g.is_private INTO host,private_group FROM public.commander_home_groups g
   WHERE g.id=p_group AND g.is_active;
 IF host IS NULL OR (host<>viewer AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m
    WHERE m.group_id=p_group AND m.user_id=viewer AND m.status='approved')) THEN
    IF p_action='read' THEN RETURN NULL; END IF;
    RAISE EXCEPTION 'MEMBERS_ONLY';
 END IF;
 staff:=host=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m
    WHERE m.group_id=p_group AND m.user_id=viewer AND m.status='approved' AND m.role='admin');

 IF p_action='read' THEN
   SELECT jsonb_build_object('owner',host=viewer,'staff',staff,'private',private_group,
     'people',(SELECT coalesce(jsonb_agg(person ORDER BY person->>'name'),'[]') FROM (
        SELECT jsonb_strip_nulls(jsonb_build_object('id',CASE WHEN host=viewer THEN m.user_id END,
          'name',public.fn_hg_caller_display_name(m.user_id),'role',m.role,'mine',m.user_id=viewer,
          'friend',EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted' AND
            ((f.user_id=viewer AND f.friend_id=m.user_id) OR (f.friend_id=viewer AND f.user_id=m.user_id))),
          'attendance',CASE WHEN staff THEN (SELECT count(*) FROM public.commander_home_rsvps r
           JOIN public.commander_home_games e ON e.id=r.game_id WHERE e.group_id=p_group AND r.user_id=m.user_id
             AND r.checked_in_at IS NOT NULL) END)) person
        FROM public.commander_home_members m WHERE m.group_id=p_group AND m.status='approved' AND m.user_id IS NOT NULL
        ORDER BY m.joined_at,m.id LIMIT 500) members),
     'history',(SELECT coalesce(jsonb_agg(game),'[]') FROM (
       SELECT e.title,e.scheduled_date,e.game_type,e.stakes,
         (SELECT count(*) FROM public.commander_home_rsvps r WHERE r.game_id=e.id AND r.checked_in_at IS NOT NULL) checked_in,
         (SELECT count(*) FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.started_at IS NOT NULL) tables
       FROM public.commander_home_games e WHERE e.group_id=p_group AND e.status='completed'
       ORDER BY e.scheduled_date DESC,e.start_time DESC LIMIT 20) game),
     'upcoming',(SELECT coalesce(jsonb_agg(upcoming),'[]') FROM (
       SELECT e.id,e.title,e.scheduled_date,e.start_time,coalesce(nullif(e.timezone,''),nullif(g.timezone,''),'America/Chicago') AS timezone,e.status,e.special_rules,e.food_drinks,
         e.min_players,e.allow_guests,e.guest_limit FROM public.commander_home_games e
       JOIN public.commander_home_groups g ON g.id=e.group_id
       WHERE e.group_id=p_group AND (e.status='in_progress' OR (e.status IN ('scheduled','confirmed') AND e.scheduled_date>=(now() AT TIME ZONE coalesce(nullif(e.timezone,''),nullif(g.timezone,''),'America/Chicago'))::date))
       ORDER BY (e.status='in_progress') DESC,e.scheduled_date,e.start_time LIMIT 12) upcoming),
     'polls',(SELECT coalesce(jsonb_agg(poll),'[]') FROM (
       SELECT p.id,p.question,p.is_closed,p.closes_at,
         (SELECT jsonb_agg(jsonb_build_object('id',o->>'id','label',o->>'label',
           'votes',(SELECT count(*) FROM public.commander_home_poll_votes v WHERE v.poll_id=p.id AND o->>'id'=ANY(v.option_ids)),
           'mine',EXISTS(SELECT 1 FROM public.commander_home_poll_votes v WHERE v.poll_id=p.id AND v.user_id=viewer AND o->>'id'=ANY(v.option_ids))))
          FROM jsonb_array_elements(p.options) o) options
       FROM public.commander_home_polls p WHERE p.group_id=p_group AND p.poll_type='single_choice'
       ORDER BY p.created_at DESC LIMIT 8) poll),
     'posts',(SELECT coalesce(jsonb_agg(post),'[]') FROM (
       SELECT a.id,a.content,a.is_pinned,a.likes_count,a.created_at,a.author_id=viewer mine,
        public.fn_hg_caller_display_name(a.author_id) author,
        CASE WHEN a.image_urls[1] LIKE 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/social-media/comment-images/%' THEN a.image_urls[1] END photo,
        EXISTS(SELECT 1 FROM public.commander_home_post_likes l WHERE l.post_id=a.id AND l.user_id=viewer) liked,
        (SELECT coalesce(jsonb_agg(reply),'[]') FROM (SELECT c.id,c.content,public.fn_hg_caller_display_name(c.author_id) author
           FROM public.commander_home_post_comments c WHERE c.post_id=a.id AND c.is_hidden IS NOT TRUE
           ORDER BY c.created_at DESC LIMIT 12) reply) replies
       FROM public.commander_home_posts a WHERE a.group_id=p_group AND a.is_published AND a.is_hidden IS NOT TRUE
         AND a.visible_to IN ('members','public') ORDER BY a.is_pinned DESC,a.created_at DESC LIMIT 25) post)
    ) INTO result;
    RETURN result;
 ELSIF p_action='poll' THEN
   IF NOT staff OR coalesce(length(body),0) NOT BETWEEN 1 AND 300 OR jsonb_typeof(p_data->'options') IS DISTINCT FROM 'array'
   THEN RAISE EXCEPTION 'INVALID_POLL'; END IF;
   SELECT jsonb_agg(jsonb_build_object('id',i::text,'label',trim(v)) ORDER BY i) INTO opts
     FROM jsonb_array_elements_text(p_data->'options') WITH ORDINALITY a(v,i)
     WHERE length(trim(v)) BETWEEN 1 AND 65;
   IF coalesce(jsonb_array_length(opts),0) NOT BETWEEN 2 AND 10 OR jsonb_array_length(opts)<>jsonb_array_length(p_data->'options')
      OR (SELECT count(DISTINCT lower(o->>'label')) FROM jsonb_array_elements(opts) o)<>jsonb_array_length(opts)
   THEN RAISE EXCEPTION 'INVALID_POLL'; END IF;
   IF EXISTS(SELECT 1 FROM public.commander_home_polls WHERE group_id=p_group AND created_by=viewer AND question=body AND options=opts AND NOT is_closed AND closes_at>now())
   THEN RETURN jsonb_build_object('success',true); END IF;
   RETURN public.create_home_group_poll(p_group,viewer,body,opts,'single_choice',now()+interval '7 days');
 ELSIF p_action IN ('vote','close') THEN
   SELECT options INTO opts FROM public.commander_home_polls WHERE id=target AND group_id=p_group AND NOT is_closed
     AND (closes_at IS NULL OR closes_at>now()) AND poll_type='single_choice' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'POLL_CLOSED'; END IF;
   IF p_action='close' AND staff THEN
     UPDATE public.commander_home_polls SET is_closed=true WHERE id=target;
     RETURN jsonb_build_object('success',true);
   END IF;
   IF p_action<>'vote' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(opts) o WHERE o->>'id'=choice)
   THEN RAISE EXCEPTION 'INVALID_CHOICE'; END IF;
   RETURN public.vote_home_group_poll(target,viewer,ARRAY[choice]);
 ELSIF p_action='post' THEN
   IF coalesce(length(body),0) NOT BETWEEN 1 AND 1500 THEN RAISE EXCEPTION 'INVALID_MESSAGE'; END IF;
   IF image IS NOT NULL THEN
     IF private_group OR NOT starts_with(image,'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/social-media/comment-images/'||viewer::text||'/')
        OR image ~ '[?#%]' OR strpos(image,'..')>0 THEN RAISE EXCEPTION 'INVALID_IMAGE'; END IF;
     post_kind:='photo';
   END IF;
   IF EXISTS(SELECT 1 FROM public.commander_home_posts WHERE author_id=viewer AND group_id=p_group AND content=body AND created_at>now()-interval '60 seconds')
   THEN RETURN jsonb_build_object('success',true); END IF;
   RETURN public.create_home_group_post(p_group,viewer,body,post_kind,CASE WHEN image IS NOT NULL THEN ARRAY[image] END,NULL,false,'members');
 ELSIF p_action IN ('like','comment','pin','remove') THEN
   PERFORM 1 FROM public.commander_home_posts a WHERE a.id=target AND a.group_id=p_group AND a.is_published
     AND a.is_hidden IS NOT TRUE AND a.visible_to IN ('members','public') FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'POST_UNAVAILABLE'; END IF;
   IF p_action='comment' THEN
     IF coalesce(length(body),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'INVALID_MESSAGE'; END IF;
     IF EXISTS(SELECT 1 FROM public.commander_home_post_comments WHERE author_id=viewer AND post_id=target AND content=body AND created_at>now()-interval '60 seconds')
     THEN RETURN jsonb_build_object('success',true); END IF;
     RETURN public.create_home_post_comment(target,viewer,body);
   ELSIF p_action='like' THEN
     SELECT EXISTS(SELECT 1 FROM public.commander_home_post_likes WHERE post_id=target AND user_id=viewer) INTO is_liked;
     IF is_liked IS DISTINCT FROM (p_data->>'on')::boolean AND p_data->>'on' IS NOT NULL THEN RETURN public.toggle_home_post_like(target,viewer); END IF;
   ELSIF p_action='pin' AND staff THEN
     UPDATE public.commander_home_posts SET is_pinned=(p_data->>'on')::boolean WHERE id=target;
   ELSIF p_action='remove' THEN RETURN public.delete_home_group_post(target,viewer);
   ELSE RAISE EXCEPTION 'STAFF_ONLY'; END IF;
   RETURN jsonb_build_object('success',true);
 ELSIF host=viewer AND p_action IN ('transfer','promote_admin','demote_member') AND target<>viewer THEN
   PERFORM 1 FROM public.commander_home_groups WHERE id=p_group AND owner_id=viewer FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_CHANGED'; END IF;
   PERFORM 1 FROM public.commander_home_members WHERE user_id=target AND group_id=p_group AND status='approved' FOR UPDATE;
   IF NOT FOUND THEN RAISE EXCEPTION 'NOT_APPROVED'; END IF;
   IF p_action='transfer' THEN
     IF p_data->>'confirm' IS DISTINCT FROM target::text OR EXISTS(SELECT 1 FROM public.commander_home_games WHERE group_id=p_group AND status='in_progress')
     THEN RAISE EXCEPTION 'CONFIRM_AFTER_GAME'; END IF;
     result:=public.transfer_home_group_ownership(p_group,target,viewer);
     DELETE FROM public.home_host_text_permissions WHERE member_id IN (SELECT id FROM public.commander_home_members WHERE group_id=p_group);
     RETURN result;
   END IF;
   RETURN public.manage_home_group_member(p_group,target,p_action,viewer);
 END IF;
 RAISE EXCEPTION 'ACTION_NOT_ALLOWED';
END $$;
REVOKE ALL ON FUNCTION public.hg_night(uuid,text,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.hg_night(uuid,text,jsonb) TO authenticated;
DO $post$
BEGIN
 IF has_function_privilege('anon','public.hg_night(uuid,text,jsonb)','EXECUTE') OR
    has_function_privilege('anon','public.hg_night_directory(uuid[])','EXECUTE') OR
    NOT has_function_privilege('authenticated','public.hg_night(uuid,text,jsonb)','EXECUTE')
 THEN RAISE EXCEPTION 'post-apply assertion failed: community access'; END IF;
END $post$;
NOTIFY pgrst,'reload schema';
COMMIT;
-- ROLLBACK: restore both pinned procedures with their previous grants.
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
--        AND (e.status='in_progress' OR e.scheduled_date>=current_date)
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
--
-- CREATE OR REPLACE FUNCTION public.hg_night(p_group uuid,p_action text DEFAULT 'read',p_data jsonb DEFAULT '{}') RETURNS jsonb
-- LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,extensions AS $$
-- DECLARE
--  viewer uuid:=auth.uid(); host uuid; staff boolean; private_group boolean; target uuid:=(p_data->>'id')::uuid;
--  body text:=trim(p_data->>'body'); image text:=nullif(p_data->>'photo',''); opts jsonb; choice text:=p_data->>'choice';
--  is_liked boolean; result jsonb; post_kind text:='update';
-- BEGIN
--  IF viewer IS NULL OR p_action IS NULL OR octet_length(p_data::text)>12000 THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
--  IF p_action<>'read' THEN
--    PERFORM pg_advisory_xact_lock(hashtextextended('night:'||p_group::text,0));
--  END IF;
--  SELECT g.owner_id,g.is_private INTO host,private_group FROM public.commander_home_groups g
--    WHERE g.id=p_group AND g.is_active;
--  IF host IS NULL OR (host<>viewer AND NOT EXISTS(SELECT 1 FROM public.commander_home_members m
--     WHERE m.group_id=p_group AND m.user_id=viewer AND m.status='approved')) THEN
--     IF p_action='read' THEN RETURN NULL; END IF;
--     RAISE EXCEPTION 'MEMBERS_ONLY';
--  END IF;
--  staff:=host=viewer OR EXISTS(SELECT 1 FROM public.commander_home_members m
--     WHERE m.group_id=p_group AND m.user_id=viewer AND m.status='approved' AND m.role='admin');
--
--  IF p_action='read' THEN
--    SELECT jsonb_build_object('owner',host=viewer,'staff',staff,'private',private_group,
--      'people',(SELECT coalesce(jsonb_agg(person ORDER BY person->>'name'),'[]') FROM (
--         SELECT jsonb_strip_nulls(jsonb_build_object('id',CASE WHEN host=viewer THEN m.user_id END,
--           'name',public.fn_hg_caller_display_name(m.user_id),'role',m.role,'mine',m.user_id=viewer,
--           'friend',EXISTS(SELECT 1 FROM public.friendships f WHERE f.status='accepted' AND
--             ((f.user_id=viewer AND f.friend_id=m.user_id) OR (f.friend_id=viewer AND f.user_id=m.user_id))),
--           'attendance',CASE WHEN staff THEN (SELECT count(*) FROM public.commander_home_rsvps r
--            JOIN public.commander_home_games e ON e.id=r.game_id WHERE e.group_id=p_group AND r.user_id=m.user_id
--              AND r.checked_in_at IS NOT NULL) END)) person
--         FROM public.commander_home_members m WHERE m.group_id=p_group AND m.status='approved' AND m.user_id IS NOT NULL
--         ORDER BY m.joined_at,m.id LIMIT 500) members),
--      'history',(SELECT coalesce(jsonb_agg(game),'[]') FROM (
--        SELECT e.title,e.scheduled_date,e.game_type,e.stakes,
--          (SELECT count(*) FROM public.commander_home_rsvps r WHERE r.game_id=e.id AND r.checked_in_at IS NOT NULL) checked_in,
--          (SELECT count(*) FROM public.commander_home_game_tables t WHERE t.game_id=e.id AND t.started_at IS NOT NULL) tables
--        FROM public.commander_home_games e WHERE e.group_id=p_group AND e.status='completed'
--        ORDER BY e.scheduled_date DESC,e.start_time DESC LIMIT 20) game),
--      'upcoming',(SELECT coalesce(jsonb_agg(upcoming),'[]') FROM (
--        SELECT e.id,e.title,e.scheduled_date,e.start_time,e.timezone,e.status,e.special_rules,e.food_drinks,
--          e.min_players,e.allow_guests,e.guest_limit FROM public.commander_home_games e
--        WHERE e.group_id=p_group AND (e.status='in_progress' OR (e.status IN ('scheduled','confirmed') AND e.scheduled_date>=current_date-1))
--        ORDER BY (e.status='in_progress') DESC,e.scheduled_date,e.start_time LIMIT 12) upcoming),
--      'polls',(SELECT coalesce(jsonb_agg(poll),'[]') FROM (
--        SELECT p.id,p.question,p.is_closed,p.closes_at,
--          (SELECT jsonb_agg(jsonb_build_object('id',o->>'id','label',o->>'label',
--            'votes',(SELECT count(*) FROM public.commander_home_poll_votes v WHERE v.poll_id=p.id AND o->>'id'=ANY(v.option_ids)),
--            'mine',EXISTS(SELECT 1 FROM public.commander_home_poll_votes v WHERE v.poll_id=p.id AND v.user_id=viewer AND o->>'id'=ANY(v.option_ids))))
--           FROM jsonb_array_elements(p.options) o) options
--        FROM public.commander_home_polls p WHERE p.group_id=p_group AND p.poll_type='single_choice'
--        ORDER BY p.created_at DESC LIMIT 8) poll),
--      'posts',(SELECT coalesce(jsonb_agg(post),'[]') FROM (
--        SELECT a.id,a.content,a.is_pinned,a.likes_count,a.created_at,a.author_id=viewer mine,
--         public.fn_hg_caller_display_name(a.author_id) author,
--         CASE WHEN a.image_urls[1] LIKE 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/social-media/comment-images/%' THEN a.image_urls[1] END photo,
--         EXISTS(SELECT 1 FROM public.commander_home_post_likes l WHERE l.post_id=a.id AND l.user_id=viewer) liked,
--         (SELECT coalesce(jsonb_agg(reply),'[]') FROM (SELECT c.id,c.content,public.fn_hg_caller_display_name(c.author_id) author
--            FROM public.commander_home_post_comments c WHERE c.post_id=a.id AND c.is_hidden IS NOT TRUE
--            ORDER BY c.created_at DESC LIMIT 12) reply) replies
--        FROM public.commander_home_posts a WHERE a.group_id=p_group AND a.is_published AND a.is_hidden IS NOT TRUE
--          AND a.visible_to IN ('members','public') ORDER BY a.is_pinned DESC,a.created_at DESC LIMIT 25) post)
--     ) INTO result;
--     RETURN result;
--  ELSIF p_action='poll' THEN
--    IF NOT staff OR coalesce(length(body),0) NOT BETWEEN 1 AND 300 OR jsonb_typeof(p_data->'options') IS DISTINCT FROM 'array'
--    THEN RAISE EXCEPTION 'INVALID_POLL'; END IF;
--    SELECT jsonb_agg(jsonb_build_object('id',i::text,'label',trim(v)) ORDER BY i) INTO opts
--      FROM jsonb_array_elements_text(p_data->'options') WITH ORDINALITY a(v,i)
--      WHERE length(trim(v)) BETWEEN 1 AND 65;
--    IF coalesce(jsonb_array_length(opts),0) NOT BETWEEN 2 AND 10 OR jsonb_array_length(opts)<>jsonb_array_length(p_data->'options')
--       OR (SELECT count(DISTINCT lower(o->>'label')) FROM jsonb_array_elements(opts) o)<>jsonb_array_length(opts)
--    THEN RAISE EXCEPTION 'INVALID_POLL'; END IF;
--    IF EXISTS(SELECT 1 FROM public.commander_home_polls WHERE group_id=p_group AND created_by=viewer AND question=body AND options=opts AND NOT is_closed AND closes_at>now())
--    THEN RETURN jsonb_build_object('success',true); END IF;
--    RETURN public.create_home_group_poll(p_group,viewer,body,opts,'single_choice',now()+interval '7 days');
--  ELSIF p_action IN ('vote','close') THEN
--    SELECT options INTO opts FROM public.commander_home_polls WHERE id=target AND group_id=p_group AND NOT is_closed
--      AND (closes_at IS NULL OR closes_at>now()) AND poll_type='single_choice' FOR UPDATE;
--    IF NOT FOUND THEN RAISE EXCEPTION 'POLL_CLOSED'; END IF;
--    IF p_action='close' AND staff THEN
--      UPDATE public.commander_home_polls SET is_closed=true WHERE id=target;
--      RETURN jsonb_build_object('success',true);
--    END IF;
--    IF p_action<>'vote' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(opts) o WHERE o->>'id'=choice)
--    THEN RAISE EXCEPTION 'INVALID_CHOICE'; END IF;
--    RETURN public.vote_home_group_poll(target,viewer,ARRAY[choice]);
--  ELSIF p_action='post' THEN
--    IF coalesce(length(body),0) NOT BETWEEN 1 AND 1500 THEN RAISE EXCEPTION 'INVALID_MESSAGE'; END IF;
--    IF image IS NOT NULL THEN
--      IF private_group OR NOT starts_with(image,'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/social-media/comment-images/'||viewer::text||'/')
--         OR image ~ '[?#%]' OR strpos(image,'..')>0 THEN RAISE EXCEPTION 'INVALID_IMAGE'; END IF;
--      post_kind:='photo';
--    END IF;
--    IF EXISTS(SELECT 1 FROM public.commander_home_posts WHERE author_id=viewer AND group_id=p_group AND content=body AND created_at>now()-interval '60 seconds')
--    THEN RETURN jsonb_build_object('success',true); END IF;
--    RETURN public.create_home_group_post(p_group,viewer,body,post_kind,CASE WHEN image IS NOT NULL THEN ARRAY[image] END,NULL,false,'members');
--  ELSIF p_action IN ('like','comment','pin','remove') THEN
--    PERFORM 1 FROM public.commander_home_posts a WHERE a.id=target AND a.group_id=p_group AND a.is_published
--      AND a.is_hidden IS NOT TRUE AND a.visible_to IN ('members','public') FOR UPDATE;
--    IF NOT FOUND THEN RAISE EXCEPTION 'POST_UNAVAILABLE'; END IF;
--    IF p_action='comment' THEN
--      IF coalesce(length(body),0) NOT BETWEEN 1 AND 500 THEN RAISE EXCEPTION 'INVALID_MESSAGE'; END IF;
--      IF EXISTS(SELECT 1 FROM public.commander_home_post_comments WHERE author_id=viewer AND post_id=target AND content=body AND created_at>now()-interval '60 seconds')
--      THEN RETURN jsonb_build_object('success',true); END IF;
--      RETURN public.create_home_post_comment(target,viewer,body);
--    ELSIF p_action='like' THEN
--      SELECT EXISTS(SELECT 1 FROM public.commander_home_post_likes WHERE post_id=target AND user_id=viewer) INTO is_liked;
--      IF is_liked IS DISTINCT FROM (p_data->>'on')::boolean AND p_data->>'on' IS NOT NULL THEN RETURN public.toggle_home_post_like(target,viewer); END IF;
--    ELSIF p_action='pin' AND staff THEN
--      UPDATE public.commander_home_posts SET is_pinned=(p_data->>'on')::boolean WHERE id=target;
--    ELSIF p_action='remove' THEN RETURN public.delete_home_group_post(target,viewer);
--    ELSE RAISE EXCEPTION 'STAFF_ONLY'; END IF;
--    RETURN jsonb_build_object('success',true);
--  ELSIF host=viewer AND p_action IN ('transfer','promote_admin','demote_member') AND target<>viewer THEN
--    PERFORM 1 FROM public.commander_home_groups WHERE id=p_group AND owner_id=viewer FOR UPDATE;
--    IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_CHANGED'; END IF;
--    PERFORM 1 FROM public.commander_home_members WHERE user_id=target AND group_id=p_group AND status='approved' FOR UPDATE;
--    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_APPROVED'; END IF;
--    IF p_action='transfer' THEN
--      IF p_data->>'confirm' IS DISTINCT FROM target::text OR EXISTS(SELECT 1 FROM public.commander_home_games WHERE group_id=p_group AND status='in_progress')
--      THEN RAISE EXCEPTION 'CONFIRM_AFTER_GAME'; END IF;
--      result:=public.transfer_home_group_ownership(p_group,target,viewer);
--      DELETE FROM public.home_host_text_permissions WHERE member_id IN (SELECT id FROM public.commander_home_members WHERE group_id=p_group);
--      RETURN result;
--    END IF;
--    RETURN public.manage_home_group_member(p_group,target,p_action,viewer);
--  END IF;
--  RAISE EXCEPTION 'ACTION_NOT_ALLOWED';
-- END $$;
-- REVOKE ALL ON FUNCTION public.hg_night(uuid,text,jsonb) FROM PUBLIC,anon;
-- GRANT EXECUTE ON FUNCTION public.hg_night(uuid,text,jsonb) TO authenticated;
-- DO $post$
-- BEGIN
--  IF has_function_privilege('anon','public.hg_night(uuid,text,jsonb)','EXECUTE') OR
--     has_function_privilege('anon','public.hg_night_directory(uuid[])','EXECUTE') OR
--     NOT has_function_privilege('authenticated','public.hg_night(uuid,text,jsonb)','EXECUTE')
--  THEN RAISE EXCEPTION 'post-apply assertion failed: community access'; END IF;
-- END $post$;
-- NOTIFY pgrst,'reload schema';
-- COMMIT;
