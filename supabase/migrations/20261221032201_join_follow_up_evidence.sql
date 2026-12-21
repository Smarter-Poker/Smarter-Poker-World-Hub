-- Tier 2. Follow up in the sender's own committed welcome thread, never
-- another operator's. Only Messenger handles read receipt preferences.
-- Supply revision time for escalation without adding a timer or alert.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.club_join_follow_up_context(uuid,uuid[],boolean)'::regprocedure)) IS DISTINCT FROM '158626a5bb4d356ee1fd6b6aa0aca019'
    OR (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='club_join_follow_up_context')<>1
 THEN RAISE EXCEPTION 'pre-flight failed: club_join_follow_up_context changed'; END IF;
 PERFORM conversation_id FROM public.messenger_send_requests LIMIT 0;
 PERFORM recorded_at FROM public.club_join_follow_up_events LIMIT 0;
END $pre$;

CREATE OR REPLACE FUNCTION public.club_join_follow_up_context(p_viewer uuid, p_notices uuid[], p_details boolean)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT to_jsonb(c) || jsonb_build_object(
    'recipient_role', d.recipient_role,
    'confirmed_at', a.confirmed_at,
    'welcomed_at', w.welcome_sent_at,
    'welcome_thread', CASE WHEN w.recipient_user_id=p_viewer THEN (
      SELECT r.conversation_id FROM public.messenger_send_requests r
      JOIN public.social_conversations room ON room.id=r.conversation_id AND room.is_group IS NOT TRUE
      WHERE r.request_id=w.notification_id AND r.sender_id=p_viewer AND r.message_id IS NOT NULL
        AND EXISTS (SELECT FROM public.social_conversation_participants cp
          WHERE cp.conversation_id=r.conversation_id AND cp.user_id=p_viewer)
        AND EXISTS (SELECT FROM public.social_conversation_participants cp
          WHERE cp.conversation_id=r.conversation_id AND cp.user_id=d.member_user_id)
    ) END,
    'avatar_url', CASE WHEN p.use_avatar_as_profile_pic THEN coalesce(nullif(p.arena_avatar_url,''),c.avatar_url) ELSE c.avatar_url END
  ) || CASE WHEN c.can_manage THEN jsonb_build_object(
    'welcomed_by',coalesce(nullif(btrim(sender.alias),''),sender.username),
    'phone_verified',p.phone_verified,
    'onboarding_complete',p.onboarding_complete,
    'history', (
      SELECT jsonb_agg(to_jsonb(h) ORDER BY h.confirmed_at DESC) FROM (
        SELECT prev.confirmed_at,prev.closed_at,coalesce(nullif(btrim(r.alias),''),r.username) AS referrer
        FROM public.club_join_admissions prev LEFT JOIN public.profiles r ON r.id=prev.inviter_id
        WHERE prev.club_id=d.club_id AND prev.member_user_id=d.member_user_id
          AND prev.closed_at IS NOT NULL AND prev.reason<>'certification'
        ORDER BY prev.confirmed_at DESC LIMIT 5
      ) h
    ),
    'follow_up',jsonb_build_object(
      'revision',coalesce(latest.revision,0),'status',coalesce(latest.status,'open'),
      'updatedAt',latest.recorded_at,'assigneeId',latest.assignee_id,'assigneeName',coalesce(nullif(btrim(staff.alias),''),staff.username)
    )
  ) || CASE WHEN p_details AND cardinality(p_notices)=1 THEN jsonb_build_object(
    'staff',(
      SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(nullif(btrim(u.alias),''),u.username),
        'playerNumber',u.player_number) ORDER BY u.username,u.id)
      FROM public.club_join_deliveries s JOIN public.profiles u ON u.id=s.recipient_user_id
      WHERE (s.club_id,s.member_user_id,s.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
        AND EXISTS(SELECT FROM public.club_join_card_context(s.recipient_user_id,ARRAY[s.notification_id]) candidate
          WHERE candidate.can_manage)
    ),
    'events',(
      SELECT jsonb_agg(to_jsonb(ev) ORDER BY ev.revision DESC) FROM (
        SELECT e.revision,e.status,e.note,e.recorded_at,coalesce(nullif(btrim(o.alias),''),o.username) AS operator,
          coalesce(nullif(btrim(s.alias),''),s.username) AS assignee
        FROM public.club_join_follow_up_events e
        LEFT JOIN public.profiles o ON o.id=e.operator_id LEFT JOIN public.profiles s ON s.id=e.assignee_id
        WHERE (e.club_id,e.member_user_id,e.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
        ORDER BY e.revision DESC LIMIT 20
      ) ev
    )
  ) ELSE '{}'::jsonb END ELSE '{}'::jsonb END
  FROM public.club_join_card_context(p_viewer,p_notices) c
  JOIN public.club_join_deliveries d ON d.notification_id=c.notification_id
  JOIN public.profiles p ON p.id=d.member_user_id
  LEFT JOIN public.club_join_admissions a ON (a.club_id,a.member_user_id,a.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
  LEFT JOIN public.club_join_deliveries w ON (w.club_id,w.member_user_id,w.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
    AND w.welcome_sent_at IS NOT NULL
  LEFT JOIN public.profiles sender ON sender.id=w.recipient_user_id AND c.can_manage
  LEFT JOIN LATERAL (
    SELECT e.revision,e.status,e.assignee_id,e.recorded_at FROM public.club_join_follow_up_events e
    WHERE (e.club_id,e.member_user_id,e.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
    ORDER BY e.revision DESC LIMIT 1
  ) latest ON c.can_manage
  LEFT JOIN public.profiles staff ON staff.id=latest.assignee_id
  WHERE NOT p_details OR (c.can_manage AND cardinality(p_notices)=1)
$function$;

REVOKE ALL ON FUNCTION public.club_join_follow_up_context(uuid,uuid[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.club_join_follow_up_context(uuid,uuid[],boolean) TO service_role;
DO $post$ BEGIN
 IF has_function_privilege('authenticated','public.club_join_follow_up_context(uuid,uuid[],boolean)','EXECUTE')
 OR has_function_privilege('anon','public.club_join_follow_up_context(uuid,uuid[],boolean)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.club_join_follow_up_context(uuid,uuid[],boolean)','EXECUTE')
 OR position('welcome_thread' IN pg_get_functiondef('public.club_join_follow_up_context(uuid,uuid[],boolean)'::regprocedure))=0
 THEN RAISE EXCEPTION 'unexpected club_join_follow_up_context access or body'; END IF;
END $post$;
COMMIT;

-- ROLLBACK in a separate migration after confirming the installed body.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.club_join_follow_up_context(p_viewer uuid, p_notices uuid[], p_details boolean)
--  RETURNS SETOF jsonb
--  LANGUAGE sql
--  STABLE SECURITY DEFINER
--  SET search_path TO 'pg_catalog'
-- AS $function$
--   SELECT to_jsonb(c) || jsonb_build_object(
--     'recipient_role', d.recipient_role,
--     'confirmed_at', a.confirmed_at,
--     'welcomed_at', w.welcome_sent_at,
--     'avatar_url', CASE WHEN p.use_avatar_as_profile_pic THEN coalesce(nullif(p.arena_avatar_url,''),c.avatar_url) ELSE c.avatar_url END
--   ) || CASE WHEN c.can_manage THEN jsonb_build_object(
--     'welcomed_by',coalesce(nullif(btrim(sender.alias),''),sender.username),
--     'phone_verified',p.phone_verified,
--     'onboarding_complete',p.onboarding_complete,
--     'history', (
--       SELECT jsonb_agg(to_jsonb(h) ORDER BY h.confirmed_at DESC) FROM (
--         SELECT prev.confirmed_at,prev.closed_at,coalesce(nullif(btrim(r.alias),''),r.username) AS referrer
--         FROM public.club_join_admissions prev LEFT JOIN public.profiles r ON r.id=prev.inviter_id
--         WHERE prev.club_id=d.club_id AND prev.member_user_id=d.member_user_id
--           AND prev.closed_at IS NOT NULL AND prev.reason<>'certification'
--         ORDER BY prev.confirmed_at DESC LIMIT 5
--       ) h
--     ),
--     'follow_up',jsonb_build_object(
--       'revision',coalesce(latest.revision,0),'status',coalesce(latest.status,'open'),
--       'assigneeId',latest.assignee_id,'assigneeName',coalesce(nullif(btrim(staff.alias),''),staff.username)
--     )
--   ) || CASE WHEN p_details AND cardinality(p_notices)=1 THEN jsonb_build_object(
--     'staff',(
--       SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(nullif(btrim(u.alias),''),u.username),
--         'playerNumber',u.player_number) ORDER BY u.username,u.id)
--       FROM public.club_join_deliveries s JOIN public.profiles u ON u.id=s.recipient_user_id
--       WHERE (s.club_id,s.member_user_id,s.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
--         AND EXISTS(SELECT FROM public.club_join_card_context(s.recipient_user_id,ARRAY[s.notification_id]) candidate
--           WHERE candidate.can_manage)
--     ),
--     'events',(
--       SELECT jsonb_agg(to_jsonb(ev) ORDER BY ev.revision DESC) FROM (
--         SELECT e.revision,e.status,e.note,e.recorded_at,coalesce(nullif(btrim(o.alias),''),o.username) AS operator,
--           coalesce(nullif(btrim(s.alias),''),s.username) AS assignee
--         FROM public.club_join_follow_up_events e
--         LEFT JOIN public.profiles o ON o.id=e.operator_id LEFT JOIN public.profiles s ON s.id=e.assignee_id
--         WHERE (e.club_id,e.member_user_id,e.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
--         ORDER BY e.revision DESC LIMIT 20
--       ) ev
--     )
--   ) ELSE '{}'::jsonb END ELSE '{}'::jsonb END
--   FROM public.club_join_card_context(p_viewer,p_notices) c
--   JOIN public.club_join_deliveries d ON d.notification_id=c.notification_id
--   JOIN public.profiles p ON p.id=d.member_user_id
--   LEFT JOIN public.club_join_admissions a ON (a.club_id,a.member_user_id,a.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
--   LEFT JOIN public.club_join_deliveries w ON (w.club_id,w.member_user_id,w.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
--     AND w.welcome_sent_at IS NOT NULL
--   LEFT JOIN public.profiles sender ON sender.id=w.recipient_user_id AND c.can_manage
--   LEFT JOIN LATERAL (
--     SELECT e.revision,e.status,e.assignee_id FROM public.club_join_follow_up_events e
--     WHERE (e.club_id,e.member_user_id,e.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
--     ORDER BY e.revision DESC LIMIT 1
--   ) latest ON c.can_manage
--   LEFT JOIN public.profiles staff ON staff.id=latest.assignee_id
--   WHERE NOT p_details OR (c.can_manage AND cardinality(p_notices)=1)
-- $function$;
-- COMMIT;
