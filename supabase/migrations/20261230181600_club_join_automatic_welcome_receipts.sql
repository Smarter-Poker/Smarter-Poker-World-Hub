-- Tier 2. The notification UUID identifies a manual send, but the automatic
-- agent introduction has its own committed receipt, keyed by Messenger
-- generation. Both settle the same active admission for every authorized
-- notice recipient. No messages, notices or historical timestamps are written.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
  IF md5(pg_get_functiondef('public.club_join_card_context(uuid,uuid[])'::regprocedure)) IS DISTINCT FROM '5145c040cf037c2f37e5ead587cc1866'
    OR md5(pg_get_functiondef('public.club_join_follow_up_context(uuid,uuid[],boolean)'::regprocedure)) IS DISTINCT FROM '084e7045f845594cdfc1a6a24d897a9c'
    OR md5(pg_get_functiondef('smarter_private.club_join_welcome_signal()'::regprocedure)) IS DISTINCT FROM 'd50e65e2227d5d03bf6e5186defc2903'
    OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.messenger_send_requests'::regclass
      AND tgfoid='smarter_private.club_join_welcome_signal()'::regprocedure AND tgenabled IN ('O','A'))
  THEN RAISE EXCEPTION 'pre-flight failed: join receipt contract changed'; END IF;
END $pre$;

-- Call only for a current admission, as authorized by club_join_card_context.
-- An agent change can rotate generation while preserving owner_generation.
-- A rejoin rotates both. created_at uses the transaction start, often BEFORE
-- confirmed_at. A replay can point at a much older message. Neither timestamp
-- nor message text is a safe key for matching a welcome.
CREATE FUNCTION smarter_private.club_join_automatic_welcome(p_club uuid,p_member uuid)
RETURNS TABLE(sender_id uuid,conversation_id uuid,created_at timestamptz)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path TO 'pg_catalog'
AS $function$
  SELECT w.sender_id,w.conversation_id,w.created_at
  FROM public.club_messenger_admissions g
  JOIN public.club_messenger_welcome_deliveries w
    ON w.generation IN (g.generation,g.owner_generation)
    AND w.club_id=g.club_id AND w.recipient_id=g.user_id
  WHERE g.club_id=p_club AND g.user_id=p_member AND g.active
    AND w.status='sent' AND w.message_id IS NOT NULL AND w.conversation_id IS NOT NULL
  ORDER BY w.created_at,w.generation LIMIT 1
$function$;
REVOKE ALL ON FUNCTION smarter_private.club_join_automatic_welcome(uuid,uuid) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.club_join_card_context(p_viewer uuid, p_notices uuid[])
 RETURNS TABLE(notification_id uuid, club_id uuid, player_id uuid, player_number text, player_name text, avatar_url text, welcomed boolean, can_manage boolean, agent_name text, referrer_name text, first_login boolean, first_game boolean, first_tournament boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT d.notification_id,d.club_id,d.member_user_id,p.player_number,
    coalesce(nullif(btrim(p.alias),''),nullif(btrim(p.username),'')),p.avatar_url,
    EXISTS(SELECT FROM public.club_join_deliveries w
      WHERE (w.club_id,w.member_user_id,w.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
        AND w.welcome_sent_at IS NOT NULL)
    OR EXISTS(SELECT FROM smarter_private.club_join_automatic_welcome(d.club_id,d.member_user_id)),
    access.manage,
    CASE WHEN access.manage THEN coalesce(nullif(btrim(agent.alias),''),nullif(btrim(agent.username),'')) END,
    CASE WHEN access.manage THEN coalesce(nullif(btrim(ref.alias),''),nullif(btrim(ref.username),'')) END,
    CASE WHEN access.manage THEN (SELECT u.last_sign_in_at IS NOT NULL FROM auth.users u WHERE u.id=p.id) END,
    CASE WHEN access.manage THEN m.hands_played>0 END,
    CASE WHEN access.manage THEN EXISTS(
      SELECT FROM public.tournament_players tp JOIN public.tournaments t ON t.id=tp.tournament_id
      WHERE tp.user_id=d.member_user_id AND t.club_id=d.club_id AND t.started_at IS NOT NULL
        AND tp.status IN ('playing','eliminated','winner') AND t.status NOT IN ('cancelled','canceled')
    ) END
  FROM public.club_join_deliveries d
  JOIN public.notifications n ON n.id=d.notification_id AND n.user_id=d.recipient_user_id
    AND n.type IN ('member_joined','club_invite_joined') AND n.actor_id=d.member_user_id
    AND n.data->>'club_id'=d.club_id::text AND n.data->>'membership_status' IN ('active','approved','automatic')
    AND n.data->>'join_closed' IS DISTINCT FROM 'true' AND n.data->>'join_dismissed' IS DISTINCT FROM 'true'
    AND n.data->>'join_fixture' IS DISTINCT FROM 'true'
  JOIN public.club_members m ON m.user_id=d.member_user_id AND m.club_id=d.club_id
  JOIN public.club_members v ON v.user_id=p_viewer AND v.club_id=d.club_id
  CROSS JOIN LATERAL (SELECT v.role IN ('owner','co_owner','admin') AS manage) access
  JOIN public.profiles p ON p.id=d.member_user_id
  LEFT JOIN public.profiles agent ON agent.id=m.agent_id AND access.manage
  LEFT JOIN public.club_join_admissions a ON a.club_id=d.club_id AND a.member_user_id=d.member_user_id
    AND a.closed_at IS NULL
  LEFT JOIN public.profiles ref ON ref.id=coalesce(a.inviter_id,
    CASE WHEN d.admission_id='00000000-0000-0000-0000-000000000000' THEN m.invited_by END) AND access.manage
  WHERE cardinality(p_notices) BETWEEN 1 AND 100 AND d.notification_id=ANY(p_notices)
    AND d.recipient_user_id=p_viewer AND d.state='queued'
    AND d.admission_id=coalesce(a.admission_id,'00000000-0000-0000-0000-000000000000'::uuid)
    AND a.reason IS DISTINCT FROM 'certification'
    AND m.status IN ('active','approved','automatic') AND m.is_active IS NOT FALSE AND m.departed_at IS NULL
    AND coalesce(m.membership_lifecycle_status::text,'active')='active'
    AND v.status IN ('active','approved','automatic') AND v.is_active IS NOT FALSE AND v.departed_at IS NULL
    AND coalesce(v.membership_lifecycle_status::text,'active')='active'
    AND CASE d.recipient_role
      WHEN 'admin' THEN access.manage
      WHEN 'inviter' THEN p_viewer=smarter_private.club_invite_join_notification_recipient(d.club_id,d.member_user_id)
      ELSE EXISTS (SELECT FROM smarter_private.club_invite_join_upline_recipients(d.club_id,d.member_user_id,a.inviter_id) up
        WHERE up.recipient_user_id=p_viewer AND up.upline_role=d.recipient_role)
    END
$function$;

CREATE OR REPLACE FUNCTION public.club_join_follow_up_context(p_viewer uuid, p_notices uuid[], p_details boolean)
 RETURNS SETOF jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
  SELECT to_jsonb(c) || jsonb_build_object(
    'recipient_role', d.recipient_role,
    'confirmed_at', a.confirmed_at,
    'welcomed_at', coalesce(w.welcome_sent_at,automatic.created_at),
    'welcome_thread', CASE WHEN w.recipient_user_id=p_viewer THEN (
      SELECT r.conversation_id FROM public.messenger_send_requests r
      JOIN public.social_conversations room ON room.id=r.conversation_id AND room.is_group IS NOT TRUE
      WHERE r.request_id=w.notification_id AND r.sender_id=p_viewer AND r.message_id IS NOT NULL
        AND EXISTS (SELECT FROM public.social_conversation_participants cp
          WHERE cp.conversation_id=r.conversation_id AND cp.user_id=p_viewer)
        AND EXISTS (SELECT FROM public.social_conversation_participants cp
          WHERE cp.conversation_id=r.conversation_id AND cp.user_id=d.member_user_id)
    ) WHEN automatic.sender_id=p_viewer THEN (
      SELECT room.id FROM public.social_conversations room
      WHERE room.id=automatic.conversation_id AND room.is_group IS NOT TRUE
        AND EXISTS (SELECT FROM public.social_conversation_participants cp
          WHERE cp.conversation_id=room.id AND cp.user_id=p_viewer)
        AND EXISTS (SELECT FROM public.social_conversation_participants cp
          WHERE cp.conversation_id=room.id AND cp.user_id=d.member_user_id)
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
  LEFT JOIN LATERAL smarter_private.club_join_automatic_welcome(d.club_id,d.member_user_id) automatic
    ON w.welcome_sent_at IS NULL
  LEFT JOIN public.profiles sender ON sender.id=coalesce(w.recipient_user_id,automatic.sender_id) AND c.can_manage
  LEFT JOIN LATERAL (
    SELECT e.revision,e.status,e.assignee_id,e.recorded_at FROM public.club_join_follow_up_events e
    WHERE (e.club_id,e.member_user_id,e.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
    ORDER BY e.revision DESC LIMIT 1
  ) latest ON c.can_manage
  LEFT JOIN public.profiles staff ON staff.id=latest.assignee_id
  WHERE NOT p_details OR (c.can_manage AND cardinality(p_notices)=1)
$function$;

CREATE OR REPLACE FUNCTION smarter_private.club_join_welcome_signal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  d public.club_join_deliveries%ROWTYPE;
  already_welcomed boolean;
BEGIN
  SELECT * INTO d FROM public.club_join_deliveries WHERE notification_id=NEW.request_id;
  IF NOT FOUND THEN
    IF EXISTS (SELECT FROM public.notifications n WHERE n.id=NEW.request_id
      AND n.type IN ('club_invite_joined','member_joined')) THEN
      RAISE EXCEPTION 'Unverified Club Welcome' USING ERRCODE='42501';
    END IF;
    RETURN NULL;
  END IF;
  -- Hold the current membership and sender role through commit. On concurrent
  -- sends the admission index is the final arbiter across distinct senders.
  PERFORM 1 FROM public.club_members cm WHERE cm.club_id=d.club_id
    AND cm.user_id IN (d.member_user_id,NEW.sender_id) ORDER BY cm.user_id FOR SHARE;
  SELECT c.welcomed INTO already_welcomed
    FROM public.club_join_card_context(NEW.sender_id,ARRAY[NEW.request_id]) c;
  IF NOT FOUND OR d.recipient_user_id IS DISTINCT FROM NEW.sender_id OR NOT EXISTS (
    SELECT FROM public.social_conversations c
    JOIN public.social_conversation_participants cp ON cp.conversation_id=c.id
    WHERE c.id=NEW.conversation_id AND c.is_group IS NOT TRUE
    GROUP BY c.id HAVING count(*)=2 AND bool_or(cp.user_id=d.member_user_id) AND bool_or(cp.user_id=NEW.sender_id)
  ) THEN
    RAISE EXCEPTION 'Invalid Club Welcome' USING ERRCODE='42501';
  END IF;
  -- An old card can still submit a request. Refuse it in the same
  -- transaction as the message, after verifying the actor and destination.
  IF already_welcomed THEN
    RAISE EXCEPTION 'Club Member Already Welcomed' USING ERRCODE='23505';
  END IF;
  BEGIN
    UPDATE public.club_join_deliveries SET welcome_sent_at=NEW.created_at
      WHERE notification_id=d.notification_id AND welcome_sent_at IS NULL;
    IF NOT FOUND THEN RAISE unique_violation; END IF;
  EXCEPTION WHEN unique_violation THEN
    RAISE EXCEPTION 'Club Member Already Welcomed' USING ERRCODE='23505';
  END;
  UPDATE public.notifications n SET data=n.data||jsonb_build_object(
    'join_detail_version',clock_timestamp(),'welcome_sent_at',NEW.created_at)
    FROM public.club_join_deliveries sibling
    WHERE (sibling.club_id,sibling.member_user_id,sibling.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
      AND n.id=sibling.notification_id AND n.user_id=sibling.recipient_user_id AND n.actor_id=d.member_user_id;
  RETURN NULL;
END $function$;

DO $post$ BEGIN
  IF has_function_privilege('authenticated','smarter_private.club_join_automatic_welcome(uuid,uuid)','EXECUTE')
    OR has_function_privilege('anon','smarter_private.club_join_automatic_welcome(uuid,uuid)','EXECUTE')
    OR position('club_join_automatic_welcome' IN pg_get_functiondef('public.club_join_card_context(uuid,uuid[])'::regprocedure))=0
    OR position('automatic.sender_id=p_viewer' IN pg_get_functiondef('public.club_join_follow_up_context(uuid,uuid[],boolean)'::regprocedure))=0
    OR position('IF already_welcomed THEN' IN pg_get_functiondef('smarter_private.club_join_welcome_signal()'::regprocedure))=0
  THEN RAISE EXCEPTION 'join receipt verification failed'; END IF;
END $post$;
COMMIT;

-- ROLLBACK: restore the exact previous functions as a new migration.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION smarter_private.club_join_welcome_signal()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog'
-- AS $function$
-- DECLARE
--   d public.club_join_deliveries%ROWTYPE;
-- BEGIN
--   SELECT * INTO d FROM public.club_join_deliveries WHERE notification_id=NEW.request_id;
--   IF NOT FOUND THEN
--     IF EXISTS (SELECT FROM public.notifications n WHERE n.id=NEW.request_id
--       AND n.type IN ('club_invite_joined','member_joined')) THEN
--       RAISE EXCEPTION 'Unverified Club Welcome' USING ERRCODE='42501';
--     END IF;
--     RETURN NULL;
--   END IF;
--   -- Hold the current membership and sender role through commit. On concurrent
--   -- sends the admission index is the final arbiter across distinct senders.
--   PERFORM 1 FROM public.club_members cm WHERE cm.club_id=d.club_id
--     AND cm.user_id IN (d.member_user_id,NEW.sender_id) ORDER BY cm.user_id FOR SHARE;
--   IF d.recipient_user_id IS DISTINCT FROM NEW.sender_id OR NOT EXISTS (
--     SELECT FROM public.club_join_card_context(NEW.sender_id,ARRAY[NEW.request_id]) c
--   ) OR NOT EXISTS (
--     SELECT FROM public.social_conversations c
--     JOIN public.social_conversation_participants cp ON cp.conversation_id=c.id
--     WHERE c.id=NEW.conversation_id AND c.is_group IS NOT TRUE
--     GROUP BY c.id HAVING count(*)=2 AND bool_or(cp.user_id=d.member_user_id) AND bool_or(cp.user_id=NEW.sender_id)
--   ) THEN
--     RAISE EXCEPTION 'Invalid Club Welcome' USING ERRCODE='42501';
--   END IF;
--   BEGIN
--     UPDATE public.club_join_deliveries SET welcome_sent_at=NEW.created_at
--       WHERE notification_id=d.notification_id AND welcome_sent_at IS NULL;
--     IF NOT FOUND THEN RAISE unique_violation; END IF;
--   EXCEPTION WHEN unique_violation THEN
--     RAISE EXCEPTION 'Club Member Already Welcomed' USING ERRCODE='23505';
--   END;
--   UPDATE public.notifications n SET data=n.data||jsonb_build_object(
--     'join_detail_version',clock_timestamp(),'welcome_sent_at',NEW.created_at)
--     FROM public.club_join_deliveries sibling
--     WHERE (sibling.club_id,sibling.member_user_id,sibling.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
--       AND n.id=sibling.notification_id AND n.user_id=sibling.recipient_user_id AND n.actor_id=d.member_user_id;
--   RETURN NULL;
-- END $function$;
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
--     'welcome_thread', CASE WHEN w.recipient_user_id=p_viewer THEN (
--       SELECT r.conversation_id FROM public.messenger_send_requests r
--       JOIN public.social_conversations room ON room.id=r.conversation_id AND room.is_group IS NOT TRUE
--       WHERE r.request_id=w.notification_id AND r.sender_id=p_viewer AND r.message_id IS NOT NULL
--         AND EXISTS (SELECT FROM public.social_conversation_participants cp
--           WHERE cp.conversation_id=r.conversation_id AND cp.user_id=p_viewer)
--         AND EXISTS (SELECT FROM public.social_conversation_participants cp
--           WHERE cp.conversation_id=r.conversation_id AND cp.user_id=d.member_user_id)
--     ) END,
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
--       'updatedAt',latest.recorded_at,'assigneeId',latest.assignee_id,'assigneeName',coalesce(nullif(btrim(staff.alias),''),staff.username)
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
--     SELECT e.revision,e.status,e.assignee_id,e.recorded_at FROM public.club_join_follow_up_events e
--     WHERE (e.club_id,e.member_user_id,e.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
--     ORDER BY e.revision DESC LIMIT 1
--   ) latest ON c.can_manage
--   LEFT JOIN public.profiles staff ON staff.id=latest.assignee_id
--   WHERE NOT p_details OR (c.can_manage AND cardinality(p_notices)=1)
-- $function$;
-- CREATE OR REPLACE FUNCTION public.club_join_card_context(p_viewer uuid, p_notices uuid[])
--  RETURNS TABLE(notification_id uuid, club_id uuid, player_id uuid, player_number text, player_name text, avatar_url text, welcomed boolean, can_manage boolean, agent_name text, referrer_name text, first_login boolean, first_game boolean, first_tournament boolean)
--  LANGUAGE sql
--  STABLE SECURITY DEFINER
--  SET search_path TO 'pg_catalog'
-- AS $function$
--   SELECT d.notification_id,d.club_id,d.member_user_id,p.player_number,
--     coalesce(nullif(btrim(p.alias),''),nullif(btrim(p.username),'')),p.avatar_url,
--     EXISTS(SELECT FROM public.club_join_deliveries w
--       WHERE (w.club_id,w.member_user_id,w.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
--         AND w.welcome_sent_at IS NOT NULL),
--     access.manage,
--     CASE WHEN access.manage THEN coalesce(nullif(btrim(agent.alias),''),nullif(btrim(agent.username),'')) END,
--     CASE WHEN access.manage THEN coalesce(nullif(btrim(ref.alias),''),nullif(btrim(ref.username),'')) END,
--     CASE WHEN access.manage THEN (SELECT u.last_sign_in_at IS NOT NULL FROM auth.users u WHERE u.id=p.id) END,
--     CASE WHEN access.manage THEN m.hands_played>0 END,
--     CASE WHEN access.manage THEN EXISTS(
--       SELECT FROM public.tournament_players tp JOIN public.tournaments t ON t.id=tp.tournament_id
--       WHERE tp.user_id=d.member_user_id AND t.club_id=d.club_id AND t.started_at IS NOT NULL
--         AND tp.status IN ('playing','eliminated','winner') AND t.status NOT IN ('cancelled','canceled')
--     ) END
--   FROM public.club_join_deliveries d
--   JOIN public.notifications n ON n.id=d.notification_id AND n.user_id=d.recipient_user_id
--     AND n.type IN ('member_joined','club_invite_joined') AND n.actor_id=d.member_user_id
--     AND n.data->>'club_id'=d.club_id::text AND n.data->>'membership_status' IN ('active','approved','automatic')
--     AND n.data->>'join_closed' IS DISTINCT FROM 'true' AND n.data->>'join_dismissed' IS DISTINCT FROM 'true'
--     AND n.data->>'join_fixture' IS DISTINCT FROM 'true'
--   JOIN public.club_members m ON m.user_id=d.member_user_id AND m.club_id=d.club_id
--   JOIN public.club_members v ON v.user_id=p_viewer AND v.club_id=d.club_id
--   CROSS JOIN LATERAL (SELECT v.role IN ('owner','co_owner','admin') AS manage) access
--   JOIN public.profiles p ON p.id=d.member_user_id
--   LEFT JOIN public.profiles agent ON agent.id=m.agent_id AND access.manage
--   LEFT JOIN public.club_join_admissions a ON a.club_id=d.club_id AND a.member_user_id=d.member_user_id
--     AND a.closed_at IS NULL
--   LEFT JOIN public.profiles ref ON ref.id=coalesce(a.inviter_id,
--     CASE WHEN d.admission_id='00000000-0000-0000-0000-000000000000' THEN m.invited_by END) AND access.manage
--   WHERE cardinality(p_notices) BETWEEN 1 AND 100 AND d.notification_id=ANY(p_notices)
--     AND d.recipient_user_id=p_viewer AND d.state='queued'
--     AND d.admission_id=coalesce(a.admission_id,'00000000-0000-0000-0000-000000000000'::uuid)
--     AND a.reason IS DISTINCT FROM 'certification'
--     AND m.status IN ('active','approved','automatic') AND m.is_active IS NOT FALSE AND m.departed_at IS NULL
--     AND coalesce(m.membership_lifecycle_status::text,'active')='active'
--     AND v.status IN ('active','approved','automatic') AND v.is_active IS NOT FALSE AND v.departed_at IS NULL
--     AND coalesce(v.membership_lifecycle_status::text,'active')='active'
--     AND CASE d.recipient_role
--       WHEN 'admin' THEN access.manage
--       WHEN 'inviter' THEN p_viewer=smarter_private.club_invite_join_notification_recipient(d.club_id,d.member_user_id)
--       ELSE EXISTS (SELECT FROM smarter_private.club_invite_join_upline_recipients(d.club_id,d.member_user_id,a.inviter_id) up
--         WHERE up.recipient_user_id=p_viewer AND up.upline_role=d.recipient_role)
--     END
-- $function$;
-- DROP FUNCTION smarter_private.club_join_automatic_welcome(uuid,uuid);
-- COMMIT;
