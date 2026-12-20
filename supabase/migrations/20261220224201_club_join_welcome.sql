-- TIER: 2. A Messenger request id protects one sender. A welcome belongs to
-- one admission, even when an inviter and an administrator act concurrently.
-- Use the existing delivery ledger, including the legacy sentinel admission.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('smarter_private.club_join_welcome_signal()'::regprocedure))
    IS DISTINCT FROM '6dcf983065e2bcd810f92576a977d3c4' THEN
    RAISE EXCEPTION 'pre-flight failed: welcome signal changed';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.messenger_send_requests'::regclass
    AND tgname='join_welcome_delivery' AND tgenabled='O'
    AND tgfoid='smarter_private.club_join_welcome_signal()'::regprocedure) THEN
    RAISE EXCEPTION 'pre-flight failed: welcome trigger missing';
  END IF;
END $pre$;

ALTER TABLE public.club_join_deliveries ADD COLUMN welcome_sent_at timestamptz;
-- Only committed Messenger requests can certify an earlier welcome. If two
-- operators already welcomed someone, keep the earliest successful receipt.
WITH previous AS (
  SELECT DISTINCT ON (d.club_id,d.member_user_id,d.admission_id) d.notification_id,r.created_at
  FROM public.club_join_deliveries d
  JOIN public.notifications n ON n.id=d.notification_id AND n.user_id=d.recipient_user_id AND n.actor_id=d.member_user_id
  JOIN public.messenger_send_requests r ON r.sender_id=d.recipient_user_id AND r.request_id=d.notification_id
  WHERE r.message_id IS NOT NULL AND n.data ? 'welcome_sent_at'
  ORDER BY d.club_id,d.member_user_id,d.admission_id,r.created_at,d.notification_id
)
UPDATE public.club_join_deliveries d SET welcome_sent_at=p.created_at FROM previous p
WHERE d.notification_id=p.notification_id;
CREATE UNIQUE INDEX club_join_one_welcome ON public.club_join_deliveries(club_id,member_user_id,admission_id)
  WHERE welcome_sent_at IS NOT NULL;

-- The caller supplies only notification IDs from the viewer's feed. Resolve
-- player and club from the private receipt, never from editable display data.
-- Do not expose login timestamps, user metadata, or another club's activity.
CREATE FUNCTION public.club_join_card_context(p_viewer uuid,p_notices uuid[])
RETURNS TABLE(notification_id uuid,club_id uuid,player_id uuid,player_number text,player_name text,avatar_url text,
  welcomed boolean,can_manage boolean,agent_name text,referrer_name text,
  first_login boolean,first_game boolean,first_tournament boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog
AS $body$
  SELECT d.notification_id,d.club_id,d.member_user_id,p.player_number,
    coalesce(nullif(btrim(p.alias),''),nullif(btrim(p.username),'')),p.avatar_url,
    EXISTS(SELECT FROM public.club_join_deliveries w
      WHERE (w.club_id,w.member_user_id,w.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
        AND w.welcome_sent_at IS NOT NULL),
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
$body$;
REVOKE ALL ON FUNCTION public.club_join_card_context(uuid,uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.club_join_card_context(uuid,uuid[]) TO service_role;

-- Invoked by the existing Messenger commit trigger. Reject the entire send
-- transaction (including outbox writes) if access or the recipient changed.
CREATE OR REPLACE FUNCTION smarter_private.club_join_welcome_signal()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $body$
DECLARE
  d public.club_join_deliveries%ROWTYPE;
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
  IF d.recipient_user_id IS DISTINCT FROM NEW.sender_id OR NOT EXISTS (
    SELECT FROM public.club_join_card_context(NEW.sender_id,ARRAY[NEW.request_id]) c
  ) OR NOT EXISTS (
    SELECT FROM public.social_conversations c
    JOIN public.social_conversation_participants cp ON cp.conversation_id=c.id
    WHERE c.id=NEW.conversation_id AND c.is_group IS NOT TRUE
    GROUP BY c.id HAVING count(*)=2 AND bool_or(cp.user_id=d.member_user_id) AND bool_or(cp.user_id=NEW.sender_id)
  ) THEN
    RAISE EXCEPTION 'Invalid Club Welcome' USING ERRCODE='42501';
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
END $body$;
REVOKE ALL ON FUNCTION smarter_private.club_join_welcome_signal() FROM PUBLIC,anon,authenticated;
DO $post$
BEGIN
  IF has_function_privilege('anon','public.club_join_card_context(uuid,uuid[])','EXECUTE')
    OR has_function_privilege('authenticated','public.club_join_card_context(uuid,uuid[])','EXECUTE')
    OR NOT has_function_privilege('service_role','public.club_join_card_context(uuid,uuid[])','EXECUTE')
    OR NOT EXISTS (SELECT FROM pg_index WHERE indexrelid='public.club_join_one_welcome'::regclass
      AND indisvalid AND indisunique) THEN RAISE EXCEPTION 'welcome controls incomplete'; END IF;
END $post$;
COMMIT;

-- ROLLBACK (retain committed delivery evidence)
-- BEGIN;
-- CREATE OR REPLACE FUNCTION smarter_private.club_join_welcome_signal()
-- RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
-- AS $function$
-- BEGIN
--   UPDATE public.notifications n SET data=n.data||jsonb_build_object(
--     'join_detail_version',clock_timestamp(),'welcome_sent_at',NEW.created_at)
--     WHERE n.id=NEW.request_id AND n.user_id=NEW.sender_id AND n.type IN ('club_invite_joined','member_joined')
--       AND n.data->>'membership_status' IN ('active','approved','automatic')
--       AND EXISTS (SELECT 1 FROM public.social_conversation_participants p
--          WHERE p.conversation_id=NEW.conversation_id AND p.user_id=n.actor_id);
--   RETURN NULL;
-- END $function$;
-- DROP FUNCTION public.club_join_card_context(uuid,uuid[]);
-- COMMIT;
