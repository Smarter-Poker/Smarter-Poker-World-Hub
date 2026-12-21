-- TIER: 3. Author: Codex. Affects club admission, notification receipts and status signals.
-- Independent signup/award callbacks and admin fan-out previously raced a lifetime
-- invite receipt. Only a committed admission opens a new delivery identity. No
-- historical sends, money operations, scheduled repairs or client-selected recipients.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
  IF md5(pg_get_functiondef('smarter_private.club_invite_join_deliver(uuid,uuid,uuid,text,uuid)'::regprocedure))
       IS DISTINCT FROM '85ec824bf16994f1e5bb94339f563b20'
     OR md5(pg_get_functiondef('public.fn_club_invite_emit_joined(uuid,uuid)'::regprocedure))
       IS DISTINCT FROM '3dcaeca50cb420755cf8acc74c5ced53' THEN
    RAISE EXCEPTION 'Join receipt producer changed. Requalify first.';
  END IF;
END $pre$;


-- Carry forward exact old identities without sending anything. Older financial
-- and referral callbacks read the latest receipt from the original projection.
INSERT INTO public.club_join_deliveries(club_id,member_user_id,recipient_user_id,admission_id,notification_id,
 recipient_role,state,attempts,created_at,updated_at,last_attempt_at,queued_at,last_error,last_sqlstate)
 SELECT club_id,member_user_id,recipient_user_id,'00000000-0000-0000-0000-000000000000',notification_id,
 recipient_role,state,attempts,created_at,updated_at,last_attempt_at,queued_at,last_error,last_sqlstate
 FROM smarter_private.club_invite_join_notifications;
CREATE FUNCTION smarter_private.club_join_latest_receipt() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO smarter_private.club_invite_join_notifications AS j
  (club_id,member_user_id,recipient_user_id,notification_id,recipient_role,state,attempts,created_at,updated_at,
   last_attempt_at,queued_at,last_error,last_sqlstate)
 VALUES(NEW.club_id,NEW.member_user_id,NEW.recipient_user_id,NEW.notification_id,NEW.recipient_role,
   NEW.state,NEW.attempts,NEW.created_at,NEW.updated_at,NEW.last_attempt_at,NEW.queued_at,NEW.last_error,NEW.last_sqlstate)
 ON CONFLICT(club_id,member_user_id,recipient_user_id) DO UPDATE
   SET notification_id=excluded.notification_id, recipient_role=excluded.recipient_role,state=excluded.state,
   attempts=excluded.attempts,updated_at=excluded.updated_at,last_attempt_at=excluded.last_attempt_at,
   queued_at=excluded.queued_at,last_error=excluded.last_error,last_sqlstate=excluded.last_sqlstate;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION smarter_private.club_join_latest_receipt() FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION smarter_private.club_invite_join_deliver(p_club_id uuid, p_user_id uuid, p_recipient uuid, p_role text, p_inviter_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'smarter_private'
AS $function$
DECLARE
  v_admission uuid;
  v_type text := CASE WHEN p_role='admin' THEN 'member_joined' ELSE 'club_invite_joined' END;
  v_feed_off boolean;
  v_sound_off boolean;
  v_member public.club_members%ROWTYPE;
  v_receipt public.club_join_deliveries%ROWTYPE;
  v_recipient uuid := p_recipient;
  v_role text := COALESCE(p_role, 'inviter');
  v_notification uuid;
  v_outbox uuid;
  v_alias text;
  v_inviter_alias text;
  v_club_name text;
  v_title text;
  v_message text;
  v_url text;
  v_event_at timestamptz;
  v_recovered boolean;
  v_data jsonb;
  v_error text;
  v_sqlstate text;
  v_had_failure boolean;
BEGIN
  IF p_club_id IS NULL OR p_user_id IS NULL OR v_recipient IS NULL OR v_recipient = p_user_id THEN
    RETURN NULL;
  END IF;
  IF v_role NOT IN ('inviter','agent','super_agent','admin') THEN
    RAISE EXCEPTION 'club_invite_join_notification_role_unknown: %', v_role USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_member FROM public.club_members
   WHERE club_id = p_club_id AND user_id = p_user_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF v_member.status NOT IN ('active','approved','automatic') OR v_member.is_active IS FALSE
     OR COALESCE(v_member.membership_lifecycle_status::text,'active') <> 'active' THEN RETURN NULL; END IF;
  SELECT admission_id,confirmed_at INTO v_admission,v_event_at
    FROM public.club_join_admissions WHERE club_id=p_club_id AND member_user_id=p_user_id AND closed_at IS NULL;
  IF NOT FOUND THEN
    v_admission := '00000000-0000-0000-0000-000000000000';
    v_event_at := COALESCE(v_member.joined_at,v_member.created_at);
    -- Retain legacy adoption for callbacks from before this migration only.
    SELECT n.id INTO v_notification FROM public.notifications n
     WHERE n.user_id = v_recipient AND n.type = v_type AND n.data->>'club_id' = p_club_id::text
       AND (n.actor_id = p_user_id OR n.data->>'referee_id' = p_user_id::text)
       AND n.data->>'membership_status' IS DISTINCT FROM 'pending'
     ORDER BY n.created_at, n.id LIMIT 1;
  END IF;
  v_notification := COALESCE(v_notification, gen_random_uuid());

  -- This receipt is OUTSIDE the notification subtransaction. A dependency
  -- error cannot turn a successful club join into lost notification intent.
  INSERT INTO public.club_join_deliveries
    (club_id, member_user_id, recipient_user_id, notification_id, recipient_role, admission_id)
  VALUES (p_club_id, p_user_id, v_recipient, v_notification, v_role, v_admission)
  ON CONFLICT (club_id, member_user_id, recipient_user_id, admission_id) DO NOTHING;

  SELECT * INTO v_receipt FROM public.club_join_deliveries
   WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient AND admission_id = v_admission
   FOR UPDATE;
  IF NOT FOUND THEN
    -- A future BEFORE trigger may suppress INSERT without an SQL error.
    -- A join cannot report success unless its durable intent really exists.
    RAISE EXCEPTION 'club_invite_join_notification_intent_not_stored' USING ERRCODE = '23514';
  END IF;
  IF v_receipt.state = 'queued' THEN
    -- The durable enqueue receipt survives ordinary downstream retention.
    -- A replay must never resend a previously accepted event.
    RETURN v_receipt.notification_id;
  END IF;
  v_notification := v_receipt.notification_id;
  -- The role recorded with the original event names the relationship.
  v_role := v_receipt.recipient_role;
  v_type := CASE WHEN v_role='admin' THEN 'member_joined' ELSE 'club_invite_joined' END;
  v_had_failure := v_receipt.state = 'failed';
  UPDATE public.club_join_deliveries
     SET state = 'pending', attempts = attempts + 1,
         last_attempt_at = clock_timestamp(), updated_at = clock_timestamp(),
         last_error = NULL, last_sqlstate = NULL, queued_at = NULL
   WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient AND admission_id = v_admission;

  BEGIN
    SELECT COALESCE(NULLIF(btrim(p.alias), ''), NULLIF(btrim(p.username), ''), 'A New Player')
      INTO v_alias FROM public.profiles p WHERE p.id = p_user_id;
    SELECT COALESCE(NULLIF(btrim(p.alias), ''), NULLIF(btrim(p.username), ''))
      INTO v_inviter_alias FROM public.profiles p WHERE p.id = p_inviter_id;
    SELECT c.name INTO v_club_name FROM public.clubs c WHERE c.id = p_club_id;
    SELECT preferences #> '{club_join,feed}' = 'false'::jsonb, preferences #> '{club_join,sound}' = 'false'::jsonb
      INTO v_feed_off,v_sound_off FROM public.notification_preferences WHERE user_id=v_recipient;
    v_feed_off := COALESCE(v_feed_off,false);
    v_sound_off := COALESCE(v_sound_off,false) OR COALESCE((
      SELECT app_settings->>'soundEffects'='false' OR app_settings->>'notificationSounds'='false'
             OR app_settings->>'masterVolume'='0' FROM public.profiles WHERE id=v_recipient),false);
    v_recovered := v_event_at < now() - interval '30 minutes';
    v_title := CASE v_role WHEN 'inviter' THEN 'Your Invite Joined The Club'
                   WHEN 'admin' THEN 'New Member Joined'
                   ELSE 'A Player In Your Downline Joined The Club' END;
    v_message := COALESCE(v_alias,'A New Player') || ' Joined ' || COALESCE(v_club_name,'Your Club') ||
      CASE WHEN v_role='admin' THEN '.' WHEN v_role='inviter' THEN ' From Your Invite.'
           WHEN v_inviter_alias IS NOT NULL THEN ' From ' || v_inviter_alias || '''s Invite.' ELSE ' From An Invite.' END;
    IF v_recovered THEN
      v_message := v_message ||
        ' Joined On ' ||
        to_char(v_event_at AT TIME ZONE 'America/Chicago', 'Mon FMDD, YYYY FMHH12:MI AM') ||
        ' Central (Delayed Notification).';
    END IF;
    v_url := '/hub/club-arena/clubs/' || p_club_id::text;
    v_data := jsonb_build_object(
      'club_id', p_club_id, 'referee_id', p_user_id, 'agent_id', v_member.agent_id,
      'membership_status', 'active', 'admission_id', v_admission, 'join_delivery', true,
      'in_app_disabled', v_feed_off, 'join_sound_off', COALESCE(v_sound_off,false), 'event_at', v_event_at,
      'joined_at', v_event_at,
      'recovered', COALESCE(v_recovered, false),
      'recipient_role', v_role, 'inviter_id', p_inviter_id,
      '_push', 'club_invite_receipt');

    INSERT INTO public.notifications
      (id, user_id, actor_id, type, title, message, data, action_url, read, is_read)
    VALUES
      (v_notification, v_recipient, p_user_id, v_type,
       v_title, v_message, v_data, v_url, v_feed_off, v_feed_off)
    ON CONFLICT (id) DO NOTHING;

    -- BEFORE triggers can return NULL without raising. Prove the authoritative
    -- row and its identity rather than treating a successful SQL call as one.
    IF NOT EXISTS (
      SELECT 1 FROM public.notifications n
       WHERE n.id = v_notification AND n.user_id = v_recipient
         AND n.type = v_type AND n.data->>'club_id' = p_club_id::text
         AND (n.actor_id = p_user_id OR n.data->>'referee_id' = p_user_id::text)
    ) THEN
      RAISE EXCEPTION 'club_invite_notification_receipt_missing_or_conflicting' USING ERRCODE = '23514';
    END IF;

    SELECT o.id INTO v_outbox FROM public.push_outbox o
     WHERE (o.id=v_notification OR v_admission='00000000-0000-0000-0000-000000000000') AND o.recipient_user_id = v_recipient AND o.event = v_type
       AND o.related_entity_id = v_notification
     ORDER BY o.created_at, o.id LIMIT 1;
    IF v_outbox IS NULL THEN
      -- The normal mirror is deliberately suppressed by our _push marker.
      -- This durable event is not dropped by its generic 20-pending cap.
      -- Consent and delivery policy remain in the existing dispatcher.
      INSERT INTO public.push_outbox
        (id, recipient_user_id, title, body, url, event, tag, status, related_entity_id)
      VALUES
        (v_notification, v_recipient, 'New Club Member', 'A Player Joined Your Club.', v_url,
         v_type, 'club-join:' || v_notification::text, 'pending', v_notification)
      ON CONFLICT (id) DO NOTHING;
      v_outbox := v_notification;
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.push_outbox o
       WHERE o.id = v_outbox AND o.recipient_user_id = v_recipient
         AND o.event = v_type AND o.related_entity_id = v_notification
    ) THEN
      RAISE EXCEPTION 'club_invite_push_receipt_missing_or_conflicting' USING ERRCODE = '23514';
    END IF;

    UPDATE public.club_join_deliveries
       SET state = 'queued', queued_at = clock_timestamp(), updated_at = clock_timestamp(),
           last_error = NULL, last_sqlstate = NULL
     WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient AND admission_id = v_admission;
    IF NOT EXISTS (
      SELECT 1 FROM public.club_join_deliveries j
       WHERE j.club_id=p_club_id AND j.member_user_id=p_user_id AND j.recipient_user_id=v_recipient
         AND j.notification_id=v_notification AND j.state='queued' AND j.queued_at IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'club_invite_join_notification_enqueue_not_recorded' USING ERRCODE='23514';
    END IF;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT, v_sqlstate = RETURNED_SQLSTATE;
    UPDATE public.club_join_deliveries
       SET state = 'failed', queued_at = NULL, updated_at = clock_timestamp(),
           last_error = left(v_error,2000), last_sqlstate = v_sqlstate
     WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient AND admission_id = v_admission;
    BEGIN
      PERFORM public.fn_record_operational_alert(
        'club-invite-notifications', 'club-invite-joined:' || v_notification::text,
        'ClubInviteJoinNotificationFailed', 'firing', 'warning',
        jsonb_build_object('target_task_id','01a09b86-5ba8-7290-8657-1041f13dd3ca',
          'club_id',p_club_id,'member_user_id',p_user_id,
          'recipient_user_id',v_recipient,'recipient_role',v_role,'notification_id',v_notification,
          'sqlstate',v_sqlstate,'error',left(v_error,1000),
          'summary','A club join committed but its ' || replace(v_role,'_',' ') ||
            ' notification needs the original event retried.'));
    EXCEPTION WHEN OTHERS THEN
      -- The failed receipt remains authoritative even when alert intake also
      -- fails. The original request still returns no notification receipt.
      RAISE WARNING 'club_invite_join_notification_alert_failed for % SQLSTATE=%',v_notification,SQLSTATE;
    END;
    RETURN NULL;
  END;

  IF v_had_failure THEN
    BEGIN
      -- Resolve this producer's original failure row. Preserve its original
      -- error, summary, received time and delivery count as evidence.
      UPDATE public.operational_alert_events
         SET status='resolved',
             payload=COALESCE(payload,'{}'::jsonb) || jsonb_build_object(
               'resolved_at',clock_timestamp(),
               'recovery_summary','The original club join notification is now durably queued.')
       WHERE source='club-invite-notifications'
         AND event_key='club-invite-joined:' || v_notification::text
         AND alertname='ClubInviteJoinNotificationFailed' AND status='firing';
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'club_invite_join_notification_resolution_alert_failed for % SQLSTATE=%',v_notification,SQLSTATE;
    END;
  END IF;
  RETURN v_notification;
END;
$function$;

CREATE OR REPLACE FUNCTION public.fn_club_invite_emit_joined(p_club_id uuid, p_user_id uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog AS $$
DECLARE
  a public.club_join_admissions%ROWTYPE;
  member public.club_members%ROWTYPE;
  r record;
  target uuid;
  result uuid;
  first_event boolean;
BEGIN
  IF p_club_id IS NULL OR p_user_id IS NULL THEN RETURN NULL; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('club-invite-joined:'||p_club_id::text||':'||p_user_id::text,20261210));
  SELECT * INTO member FROM public.club_members WHERE club_id=p_club_id AND user_id=p_user_id;
  IF NOT FOUND OR member.status IS NULL OR member.status NOT IN ('active','approved','automatic')
    OR member.is_active IS FALSE OR COALESCE(member.membership_lifecycle_status::text,'active') <> 'active'
    OR member.role='owner' THEN RETURN NULL; END IF;
  SELECT * INTO a FROM public.club_join_admissions
    WHERE club_id=p_club_id AND member_user_id=p_user_id AND closed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    -- An old callback cannot open a new event after departure.
    IF EXISTS (SELECT 1 FROM public.club_join_admissions
               WHERE club_id=p_club_id AND member_user_id=p_user_id) THEN RETURN NULL; END IF;
    a.admission_id := '00000000-0000-0000-0000-000000000000';
  END IF;
  target := smarter_private.club_invite_join_notification_recipient(p_club_id,p_user_id);
  -- An old referral cannot claim an unrelated second admission.
  IF target IS NOT NULL AND member.invited_by IS DISTINCT FROM target
    AND EXISTS (SELECT 1 FROM public.club_join_deliveries j
      WHERE j.club_id=p_club_id AND j.member_user_id=p_user_id AND j.admission_id<>a.admission_id)
    AND NOT EXISTS (SELECT 1 FROM public.club_invite_attributions t
      WHERE t.club_id=p_club_id AND t.user_id=p_user_id AND t.inviter_id=target
      AND greatest(t.claimed_at,t.joined_at)>=member.created_at AND t.status='joined') THEN
    target := NULL;
  END IF;
  SELECT recipient_user_id INTO r FROM public.club_join_deliveries
    WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id AND recipient_role='inviter';
  first_event := NOT FOUND;
  IF NOT first_event AND target IS DISTINCT FROM r.recipient_user_id THEN
    UPDATE public.club_join_admissions SET reason='attribution_changed'
      WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id;
    RETURN NULL;
  END IF;
  IF target IS NOT NULL THEN
    UPDATE public.club_join_admissions SET inviter_id=target,reason='attributed'
      WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
        AND inviter_id IS NULL;
    -- A delayed claim may identify a recipient already notified as an admin.
    -- Promote that same card in place, never reset its read state or queue another alert.
    IF first_event THEN
      UPDATE public.club_join_deliveries SET recipient_role='inviter'
        WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
          AND recipient_user_id=target AND recipient_role='admin' RETURNING notification_id INTO result;
      IF FOUND THEN
        UPDATE public.notifications SET data=data||jsonb_build_object('recipient_role','inviter','inviter_id',target,
             'join_detail_version',clock_timestamp()), type='club_invite_joined',
             title='Your Invite Joined The Club', message=regexp_replace(message,'[.]$',' From Your Invite.')
          WHERE id=result AND user_id=target;
      END IF;
    END IF;
    result := smarter_private.club_invite_join_deliver(p_club_id,p_user_id,target,'inviter',target);
    IF first_event THEN
      FOR r IN SELECT * FROM smarter_private.club_invite_join_upline_recipients(p_club_id,p_user_id,target)
      LOOP
        PERFORM smarter_private.club_invite_join_deliver(p_club_id,p_user_id,r.recipient_user_id,r.upline_role,target);
      END LOOP;
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.club_invite_attributions t
        WHERE t.club_id=p_club_id AND t.user_id=p_user_id AND t.status='blocked') THEN
    UPDATE public.club_join_admissions SET reason='blocked'
      WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id;
  END IF;
  -- Replay only the original failed recipients, never fan out to newly assigned staff.
  FOR r IN SELECT * FROM public.club_join_deliveries
    WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
      AND state<>'queued' AND recipient_user_id IS DISTINCT FROM target
      AND (recipient_role='admin' OR (target IS NOT NULL AND NOT first_event))
  LOOP
    PERFORM smarter_private.club_invite_join_deliver(p_club_id,p_user_id,r.recipient_user_id,r.recipient_role,target);
  END LOOP;
  RETURN result;
END $$;

-- Owner/admin delivery is reserved for the explicit join API and approvals.
-- The recipient PK makes overlapping inviter, agent and administrator roles one send.
CREATE FUNCTION smarter_private.club_join_admins(c uuid,u uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE dest uuid;
BEGIN
  PERFORM public.fn_club_invite_emit_joined(c,u);
  UPDATE public.club_join_admissions SET admin_requested=true
   WHERE club_id=c AND member_user_id=u AND closed_at IS NULL AND NOT admin_requested;
  IF NOT FOUND THEN RETURN; END IF;
  FOR dest IN SELECT user_id FROM public.club_members
    WHERE club_id=c AND role IN ('owner','admin') AND user_id<>u AND status IN ('active','approved','automatic')
      AND is_active IS NOT FALSE AND COALESCE(membership_lifecycle_status::text,'active')='active' ORDER BY user_id
  LOOP
    PERFORM smarter_private.club_invite_join_deliver(c,u,dest,'admin',NULL);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION smarter_private.club_join_admins(uuid,uuid) FROM PUBLIC,anon,authenticated;

-- Deferred to see the committed attribution/placement within this transaction.
-- The canonical callbacks also invoke the same producer on retry/late attribution.
CREATE FUNCTION smarter_private.club_join_confirm() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF EXISTS (SELECT FROM public.club_join_admissions a WHERE a.club_id=NEW.club_id
     AND a.member_user_id=NEW.member_user_id AND a.admission_id=NEW.admission_id AND a.closed_at IS NULL) THEN
    PERFORM public.fn_club_invite_emit_joined(NEW.club_id,NEW.member_user_id);
  END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION smarter_private.club_join_confirm() FROM PUBLIC,anon,authenticated;


-- Same validated member insert as the Hub join endpoint, with its admin intent
-- in the same transaction. Respect BEFORE triggers' actual approval decision.
CREATE FUNCTION public.fn_hub_insert_club_member(p_club uuid,p_user uuid,p_agent uuid,p_pending boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE actual text;
BEGIN
  INSERT INTO public.club_members(club_id,user_id,role,status,agent_id,joined_at)
    VALUES (p_club,p_user,'player',CASE WHEN p_pending THEN 'pending' ELSE 'active' END,p_agent,now())
    RETURNING status INTO STRICT actual;
  IF actual IN ('active','approved','automatic') THEN
    PERFORM smarter_private.club_join_admins(p_club,p_user);
  END IF;
  RETURN actual;
END $$;
REVOKE ALL ON FUNCTION public.fn_hub_insert_club_member(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_hub_insert_club_member(uuid,uuid,uuid,boolean) TO service_role;

-- Only the opaque version changes. The authorized feed fetches ticket/bonus details.
CREATE FUNCTION smarter_private.club_join_detail_signal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  UPDATE public.notifications n
    SET data=n.data||jsonb_build_object('join_detail_version',clock_timestamp())
    FROM public.club_join_deliveries j
    WHERE j.club_id=NEW.club_id AND j.member_user_id=NEW.user_id AND n.id=j.notification_id
      AND n.user_id=j.recipient_user_id AND j.state='queued'
      AND NOT (n.data ?| ARRAY['join_closed','join_dismissed']);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION smarter_private.club_join_detail_signal() FROM PUBLIC,anon,authenticated;



CREATE FUNCTION smarter_private.club_join_welcome_signal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  UPDATE public.notifications n SET data=n.data||jsonb_build_object(
    'join_detail_version',clock_timestamp(),'welcome_sent_at',NEW.created_at)
    WHERE n.id=NEW.request_id AND n.user_id=NEW.sender_id AND n.type IN ('club_invite_joined','member_joined')
      AND n.data->>'membership_status' IN ('active','approved','automatic')
      AND EXISTS (SELECT 1 FROM public.social_conversation_participants p
         WHERE p.conversation_id=NEW.conversation_id AND p.user_id=n.actor_id);
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION smarter_private.club_join_welcome_signal() FROM PUBLIC,anon,authenticated;


-- Aggregate only, no player identity, invite codes, or private reasons in the client.
CREATE FUNCTION public.fn_join_delivery_health() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
WITH events AS MATERIALIZED (
  SELECT * FROM public.club_join_admissions WHERE confirmed_at>=now()-interval '7 days'
), receipts AS MATERIALIZED (
  SELECT a.admission_id,j.recipient_user_id,j.state,n.id,n.data,
    n.user_id IS DISTINCT FROM j.recipient_user_id OR n.actor_id IS DISTINCT FROM a.member_user_id
     OR n.data->>'club_id' IS DISTINCT FROM a.club_id::text AS mismatch
  FROM events a JOIN public.club_join_deliveries j USING(club_id,member_user_id,admission_id)
  LEFT JOIN public.notifications n ON n.id=j.notification_id
), stats AS (
  SELECT a.*,
    EXISTS (SELECT 1 FROM receipts r WHERE r.admission_id=a.admission_id AND r.recipient_user_id=a.inviter_id) AS attributed,
    EXISTS (SELECT 1 FROM public.club_invite_attributions t WHERE t.club_id=a.club_id AND t.user_id=a.member_user_id
      AND t.status='joined' AND t.inviter_id IS DISTINCT FROM a.inviter_id AND t.joined_at>=a.confirmed_at-interval '1 minute') AS conflict
  FROM events a
)
SELECT jsonb_build_object(
  'admissions',count(*),'attributed',count(*) FILTER(WHERE attributed),
  'noInvite',count(*) FILTER(WHERE reason='no_attribution'),
  'blocked',count(*) FILTER(WHERE reason='blocked'),
  'queued',(SELECT count(*) FROM receipts WHERE state='queued'),
  'failed',(SELECT count(*) FROM receipts WHERE state<>'queued'),
  'hidden',(SELECT count(*) FROM receipts WHERE data->>'in_app_disabled'='true' OR data->>'turned_off'='true'),
  'dismissed',(SELECT count(*) FROM receipts WHERE data->>'join_dismissed'='true'),
  'missing',count(*) FILTER(WHERE inviter_id IS NOT NULL AND NOT attributed)
      + (SELECT count(*) FROM receipts WHERE id IS NULL AND state='queued'),
  'mismatched',count(*) FILTER(WHERE reason='attribution_changed' OR conflict)
      + (SELECT count(*) FROM receipts WHERE id IS NOT NULL AND mismatch),
  'duplicates',(SELECT coalesce(sum(extra),0) FROM (
    SELECT count(*)-1 extra FROM public.notifications n JOIN (SELECT DISTINCT recipient_user_id FROM receipts) r
      ON r.recipient_user_id=n.user_id WHERE n.created_at>=now()-interval '7 days'
      AND n.type IN ('club_invite_joined','member_joined') AND n.data->>'join_delivery'='true'
    GROUP BY n.user_id,n.data->>'admission_id',n.data->>'club_id',n.actor_id HAVING count(*)>1
  ) d)
) FROM stats
$$;
REVOKE ALL ON FUNCTION public.fn_join_delivery_health() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.fn_join_delivery_health() TO service_role;

-- Keep a dismissed join as a terminal receipt. Realtime can filter UPDATE
-- on user_id, unlike a DELETE which carries only the primary key under RLS.
create function public.dismiss_personal_notifications(p_ids uuid[])
returns table(id uuid) language plpgsql security invoker set search_path = '' as $dismiss$
begin
  if coalesce(cardinality(p_ids), 0) not between 1 and 100 then
    raise exception 'Expected 1 to 100 notification ids' using errcode = '22023';
  end if;
  return query
    update public.notifications as n
       set data = coalesce(n.data, '{}'::jsonb) || '{"join_dismissed":true}'::jsonb,
           read = true, is_read = true
     where n.id = any(p_ids) and n.user_id = (select auth.uid())
       and (n.type = 'member_joined' or (n.type = 'club_invite_joined'
            and (n.data->>'join_delivery' = 'true' or n.data->>'membership_status' in ('active','approved'))))
     returning n.id;
  return query
    delete from public.notifications as n
     where n.id = any(p_ids) and n.user_id = (select auth.uid())
       and (n.type = 'member_joined' or (n.type = 'club_invite_joined'
            and (n.data->>'join_delivery' = 'true' or n.data->>'membership_status' in ('active','approved')))) is not true
     returning n.id;
end;
$dismiss$;
revoke all on function public.dismiss_personal_notifications(uuid[]) from public, anon;
grant execute on function public.dismiss_personal_notifications(uuid[]) to authenticated;

DO $post$
BEGIN
 IF has_function_privilege('authenticated','public.fn_hub_insert_club_member(uuid,uuid,uuid,boolean)','execute')
   OR has_function_privilege('anon','public.dismiss_personal_notifications(uuid[])','execute')
   OR has_function_privilege('authenticated','public.fn_join_delivery_health()','execute')
   OR NOT has_function_privilege('authenticated','public.dismiss_personal_notifications(uuid[])','execute')
   OR public.fn_join_delivery_health() IS NULL THEN RAISE EXCEPTION 'join delivery contract failed'; END IF;
END $post$;
COMMIT;

-- ROLLBACK: restore admission capture first and retire dependent signals.
-- Keep delivery records for audit, never delete an issued receipt.
-- BEGIN;
-- DROP TRIGGER IF EXISTS club_join_confirm ON public.club_join_admissions;
-- DROP TRIGGER IF EXISTS club_join_compatibility ON public.club_join_deliveries;
-- DROP TRIGGER IF EXISTS club_join_opted_in_email ON public.club_join_deliveries;
-- DROP TRIGGER IF EXISTS join_ticket_insert ON public.club_invite_ticket_queue;
-- DROP TRIGGER IF EXISTS join_ticket_update ON public.club_invite_ticket_queue;
-- DROP TRIGGER IF EXISTS join_welcome_delivery ON public.messenger_send_requests;
-- DROP TRIGGER IF EXISTS join_bonus_update ON public.club_invite_chip_offers;
-- CREATE OR REPLACE FUNCTION smarter_private.club_invite_join_deliver(p_club_id uuid, p_user_id uuid, p_recipient uuid, p_role text, p_inviter_id uuid)
--  RETURNS uuid
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog', 'public', 'smarter_private'
-- AS $function$
-- DECLARE
--   v_member public.club_members%ROWTYPE;
--   v_receipt smarter_private.club_invite_join_notifications%ROWTYPE;
--   v_recipient uuid := p_recipient;
--   v_role text := COALESCE(p_role, 'inviter');
--   v_notification uuid;
--   v_outbox uuid;
--   v_alias text;
--   v_inviter_alias text;
--   v_club_name text;
--   v_title text;
--   v_message text;
--   v_url text;
--   v_event_at timestamptz;
--   v_recovered boolean;
--   v_data jsonb;
--   v_error text;
--   v_sqlstate text;
--   v_had_failure boolean;
-- BEGIN
--   IF p_club_id IS NULL OR p_user_id IS NULL OR v_recipient IS NULL OR v_recipient = p_user_id THEN
--     RETURN NULL;
--   END IF;
--   IF v_role NOT IN ('inviter','agent','super_agent') THEN
--     RAISE EXCEPTION 'club_invite_join_notification_role_unknown: %', v_role USING ERRCODE = '22023';
--   END IF;
--
--   SELECT * INTO v_member FROM public.club_members
--    WHERE club_id = p_club_id AND user_id = p_user_id;
--   IF NOT FOUND THEN RETURN NULL; END IF;
--
--   -- Adopt a genuine existing notice. An attribution's status is never a
--   -- notification receipt, and an existing notice is never sent twice merely
--   -- because its old push used a randomly generated outbox ID.
--   SELECT n.id INTO v_notification FROM public.notifications n
--    WHERE n.user_id = v_recipient AND n.type = 'club_invite_joined'
--      AND n.data->>'club_id' = p_club_id::text
--      AND (n.actor_id = p_user_id OR n.data->>'referee_id' = p_user_id::text)
--    ORDER BY n.created_at, n.id LIMIT 1;
--   v_notification := COALESCE(v_notification,
--     md5('club-invite-joined:' || p_club_id::text || ':' ||
--         p_user_id::text || ':' || v_recipient::text)::uuid);
--
--   -- This receipt is OUTSIDE the notification subtransaction. A dependency
--   -- error cannot turn a successful club join into lost notification intent.
--   INSERT INTO smarter_private.club_invite_join_notifications
--     (club_id, member_user_id, recipient_user_id, notification_id, recipient_role)
--   VALUES (p_club_id, p_user_id, v_recipient, v_notification, v_role)
--   ON CONFLICT (club_id, member_user_id, recipient_user_id) DO NOTHING;
--
--   SELECT * INTO v_receipt FROM smarter_private.club_invite_join_notifications
--    WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient
--    FOR UPDATE;
--   IF NOT FOUND THEN
--     -- A future BEFORE trigger may suppress INSERT without an SQL error.
--     -- A join cannot report success unless its durable intent really exists.
--     RAISE EXCEPTION 'club_invite_join_notification_intent_not_stored' USING ERRCODE = '23514';
--   END IF;
--   IF v_receipt.state = 'queued' THEN
--     -- The durable enqueue receipt survives ordinary downstream retention.
--     -- A replay must never resend a previously accepted event.
--     RETURN v_receipt.notification_id;
--   END IF;
--   v_notification := v_receipt.notification_id;
--   -- The role recorded with the original event names the relationship.
--   v_role := v_receipt.recipient_role;
--   v_had_failure := v_receipt.state = 'failed';
--   UPDATE smarter_private.club_invite_join_notifications
--      SET state = 'pending', attempts = attempts + 1,
--          last_attempt_at = clock_timestamp(), updated_at = clock_timestamp(),
--          last_error = NULL, last_sqlstate = NULL, queued_at = NULL
--    WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient;
--
--   BEGIN
--     SELECT COALESCE(NULLIF(btrim(p.alias), ''), NULLIF(btrim(p.username), ''), 'A New Player')
--       INTO v_alias FROM public.profiles p WHERE p.id = p_user_id;
--     SELECT COALESCE(NULLIF(btrim(p.alias), ''), NULLIF(btrim(p.username), ''))
--       INTO v_inviter_alias FROM public.profiles p WHERE p.id = p_inviter_id;
--     SELECT c.name INTO v_club_name FROM public.clubs c WHERE c.id = p_club_id;
--     SELECT COALESCE(a.joined_at, v_member.joined_at, v_member.created_at)
--       INTO v_event_at FROM public.club_invite_attributions a
--      WHERE a.club_id = p_club_id AND a.user_id = p_user_id;
--     v_event_at := COALESCE(v_event_at, v_member.joined_at, v_member.created_at);
--     v_recovered := v_event_at < now() - interval '30 minutes';
--     IF v_role = 'inviter' THEN
--       v_title := CASE WHEN v_member.status = 'pending'
--         THEN 'Your Invite Requested To Join' ELSE 'Your Invite Joined The Club' END;
--       v_message := COALESCE(v_alias, 'A New Player') ||
--         CASE WHEN v_member.status = 'pending' THEN ' Requested To Join ' ELSE ' Joined ' END ||
--         COALESCE(v_club_name, 'Your Club') || ' From Your Invite.';
--     ELSE
--       v_title := CASE WHEN v_member.status = 'pending'
--         THEN 'A Player In Your Downline Requested To Join'
--         ELSE 'A Player In Your Downline Joined The Club' END;
--       v_message := COALESCE(v_alias, 'A New Player') ||
--         CASE WHEN v_member.status = 'pending' THEN ' Requested To Join ' ELSE ' Joined ' END ||
--         COALESCE(v_club_name, 'Your Club') ||
--         CASE WHEN v_inviter_alias IS NOT NULL
--           THEN ' From ' || v_inviter_alias || '''s Invite.' ELSE ' From An Invite.' END;
--     END IF;
--     IF v_recovered THEN
--       v_message := v_message ||
--         CASE WHEN v_member.status = 'pending' THEN ' Requested On ' ELSE ' Joined On ' END ||
--         to_char(v_event_at AT TIME ZONE 'America/Chicago', 'Mon FMDD, YYYY FMHH12:MI AM') ||
--         ' Central (Delayed Notification).';
--     END IF;
--     v_url := '/hub/club-arena/clubs/' || p_club_id::text;
--     v_data := jsonb_build_object(
--       'club_id', p_club_id, 'referee_id', p_user_id, 'agent_id', v_member.agent_id,
--       'membership_status', v_member.status, 'event_at', v_event_at,
--       'joined_at', CASE WHEN v_member.status = 'pending' THEN NULL ELSE v_event_at END,
--       'recovered', COALESCE(v_recovered, false),
--       'recipient_role', v_role, 'inviter_id', p_inviter_id,
--       '_push', 'club_invite_receipt');
--
--     INSERT INTO public.notifications
--       (id, user_id, actor_id, type, title, message, data, action_url, read, is_read)
--     VALUES
--       (v_notification, v_recipient, p_user_id, 'club_invite_joined',
--        v_title, v_message, v_data, v_url, false, false)
--     ON CONFLICT (id) DO NOTHING;
--
--     -- BEFORE triggers can return NULL without raising. Prove the authoritative
--     -- row and its identity rather than treating a successful SQL call as one.
--     IF NOT EXISTS (
--       SELECT 1 FROM public.notifications n
--        WHERE n.id = v_notification AND n.user_id = v_recipient
--          AND n.type = 'club_invite_joined' AND n.data->>'club_id' = p_club_id::text
--          AND (n.actor_id = p_user_id OR n.data->>'referee_id' = p_user_id::text)
--     ) THEN
--       RAISE EXCEPTION 'club_invite_notification_receipt_missing_or_conflicting' USING ERRCODE = '23514';
--     END IF;
--
--     SELECT o.id INTO v_outbox FROM public.push_outbox o
--      WHERE o.recipient_user_id = v_recipient AND o.event = 'club_invite_joined'
--        AND o.related_entity_id = v_notification
--      ORDER BY o.created_at, o.id LIMIT 1;
--     IF v_outbox IS NULL THEN
--       -- The normal mirror is deliberately suppressed by our _push marker.
--       -- This durable event is not dropped by its generic 20-pending cap.
--       -- Consent and delivery policy remain in the existing dispatcher.
--       INSERT INTO public.push_outbox
--         (id, recipient_user_id, title, body, url, event, tag, status, related_entity_id)
--       VALUES
--         (v_notification, v_recipient, left(v_title,120), left(v_message,500), v_url,
--          'club_invite_joined', 'club_invite_joined:' || p_user_id::text, 'pending', v_notification)
--       ON CONFLICT (id) DO NOTHING;
--       v_outbox := v_notification;
--     END IF;
--     IF NOT EXISTS (
--       SELECT 1 FROM public.push_outbox o
--        WHERE o.id = v_outbox AND o.recipient_user_id = v_recipient
--          AND o.event = 'club_invite_joined' AND o.related_entity_id = v_notification
--     ) THEN
--       RAISE EXCEPTION 'club_invite_push_receipt_missing_or_conflicting' USING ERRCODE = '23514';
--     END IF;
--
--     UPDATE smarter_private.club_invite_join_notifications
--        SET state = 'queued', queued_at = clock_timestamp(), updated_at = clock_timestamp(),
--            last_error = NULL, last_sqlstate = NULL
--      WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient;
--     IF NOT EXISTS (
--       SELECT 1 FROM smarter_private.club_invite_join_notifications j
--        WHERE j.club_id=p_club_id AND j.member_user_id=p_user_id AND j.recipient_user_id=v_recipient
--          AND j.notification_id=v_notification AND j.state='queued' AND j.queued_at IS NOT NULL
--     ) THEN
--       RAISE EXCEPTION 'club_invite_join_notification_enqueue_not_recorded' USING ERRCODE='23514';
--     END IF;
--   EXCEPTION WHEN OTHERS THEN
--     GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT, v_sqlstate = RETURNED_SQLSTATE;
--     UPDATE smarter_private.club_invite_join_notifications
--        SET state = 'failed', queued_at = NULL, updated_at = clock_timestamp(),
--            last_error = left(v_error,2000), last_sqlstate = v_sqlstate
--      WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient;
--     BEGIN
--       PERFORM public.fn_record_operational_alert(
--         'club-invite-notifications', 'club-invite-joined:' || v_notification::text,
--         'ClubInviteJoinNotificationFailed', 'firing', 'warning',
--         jsonb_build_object('target_task_id','01a09b86-5ba8-7290-8657-1041f13dd3ca',
--           'club_id',p_club_id,'member_user_id',p_user_id,
--           'recipient_user_id',v_recipient,'recipient_role',v_role,'notification_id',v_notification,
--           'sqlstate',v_sqlstate,'error',left(v_error,1000),
--           'summary','A club join committed but its ' || replace(v_role,'_',' ') ||
--             ' notification needs the original event retried.'));
--     EXCEPTION WHEN OTHERS THEN
--       -- The failed receipt remains authoritative even when alert intake also
--       -- fails. The original request still returns no notification receipt.
--       RAISE WARNING 'club_invite_join_notification_alert_failed for % SQLSTATE=%',v_notification,SQLSTATE;
--     END;
--     RETURN NULL;
--   END;
--
--   IF v_had_failure THEN
--     BEGIN
--       -- Resolve this producer's original failure row. Preserve its original
--       -- error, summary, received time and delivery count as evidence.
--       UPDATE public.operational_alert_events
--          SET status='resolved',
--              payload=COALESCE(payload,'{}'::jsonb) || jsonb_build_object(
--                'resolved_at',clock_timestamp(),
--                'recovery_summary','The original club join notification is now durably queued.')
--        WHERE source='club-invite-notifications'
--          AND event_key='club-invite-joined:' || v_notification::text
--          AND alertname='ClubInviteJoinNotificationFailed' AND status='firing';
--     EXCEPTION WHEN OTHERS THEN
--       RAISE WARNING 'club_invite_join_notification_resolution_alert_failed for % SQLSTATE=%',v_notification,SQLSTATE;
--     END;
--   END IF;
--   RETURN v_notification;
-- END;
-- $function$;
-- CREATE OR REPLACE FUNCTION public.fn_club_invite_emit_joined(p_club_id uuid, p_user_id uuid)
--  RETURNS uuid
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog', 'public', 'smarter_private'
-- AS $function$
-- DECLARE
--   v_recipient uuid;
--   v_first_event boolean;
--   v_result uuid;
--   v_upline record;
--   v_retry record;
-- BEGIN
--   IF p_club_id IS NULL OR p_user_id IS NULL THEN RETURN NULL; END IF;
--
--   -- One join event at a time, including independent requests and an invite
--   -- claim that arrives after the automatic membership was created.
--   PERFORM pg_advisory_xact_lock(
--     hashtextextended('club-invite-joined:' || p_club_id::text || ':' || p_user_id::text, 20261210));
--   v_recipient := smarter_private.club_invite_join_notification_recipient(p_club_id, p_user_id);
--   IF v_recipient IS NULL THEN RETURN NULL; END IF;
--   IF NOT EXISTS (SELECT 1 FROM public.club_members
--                   WHERE club_id = p_club_id AND user_id = p_user_id) THEN
--     RETURN NULL;
--   END IF;
--
--   -- The first call that records the inviter's receipt is the join event. Only
--   -- that call reads the upline, so a replay or a later reassignment never
--   -- tells somebody about a join that happened before they were responsible.
--   v_first_event := NOT EXISTS (
--     SELECT 1 FROM smarter_private.club_invite_join_notifications j
--      WHERE j.club_id = p_club_id AND j.member_user_id = p_user_id
--        AND j.recipient_user_id = v_recipient);
--
--   -- The inviter: exactly one notice (December 2 rule). The return value stays
--   -- the inviter's notification identity, or NULL while it is not queued.
--   v_result := smarter_private.club_invite_join_deliver(
--     p_club_id, p_user_id, v_recipient, 'inviter', v_recipient);
--
--   IF v_first_event THEN
--     FOR v_upline IN
--       SELECT u.recipient_user_id, u.upline_role
--         FROM smarter_private.club_invite_join_upline_recipients(p_club_id, p_user_id, v_recipient) u
--     LOOP
--       PERFORM smarter_private.club_invite_join_deliver(
--         p_club_id, p_user_id, v_upline.recipient_user_id, v_upline.upline_role, v_recipient);
--     END LOOP;
--   ELSE
--     -- The original event retries its own failed or pending upline receipts.
--     FOR v_retry IN
--       SELECT j.recipient_user_id, j.recipient_role AS upline_role
--         FROM smarter_private.club_invite_join_notifications j
--        WHERE j.club_id = p_club_id AND j.member_user_id = p_user_id
--          AND j.recipient_role <> 'inviter' AND j.recipient_user_id <> v_recipient
--          AND j.state <> 'queued'
--        ORDER BY j.created_at, j.recipient_user_id
--     LOOP
--       PERFORM smarter_private.club_invite_join_deliver(
--         p_club_id, p_user_id, v_retry.recipient_user_id, v_retry.upline_role, v_recipient);
--     END LOOP;
--   END IF;
--   RETURN v_result;
-- END;
-- $function$;
-- COMMIT;
