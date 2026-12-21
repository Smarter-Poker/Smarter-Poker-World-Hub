-- TIER: 3. Separate admission from notifications. The legacy fallback could
-- invent a new event for an import. Approvals and retries must use the same
-- active admission. Never let delivery failures abort a join or ticket grant.
-- Cut the per-recipient historical outbox scan out of the current fast path.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('smarter_private.club_join_detail_signal()'::regprocedure)) IS DISTINCT FROM 'a03ea04d531f34f3d38d50a506ea3fbb' THEN RAISE EXCEPTION 'unexpected smarter_private.club_join_detail_signal()'; END IF;
 IF md5(pg_get_functiondef('smarter_private.club_join_admins(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '2ca474e15e1f40227ffd7f698579dea4' THEN RAISE EXCEPTION 'unexpected smarter_private.club_join_admins(uuid,uuid)'; END IF;
 IF md5(pg_get_functiondef('smarter_private.club_invite_join_deliver(uuid,uuid,uuid,text,uuid)'::regprocedure)) IS DISTINCT FROM '8c4e49d4e29da5cf854c74f93eb0395d' THEN RAISE EXCEPTION 'unexpected smarter_private.club_invite_join_deliver(uuid,uuid,uuid,text,uuid)'; END IF;
 IF md5(pg_get_functiondef('public.fn_club_invite_emit_joined(uuid,uuid)'::regprocedure)) IS DISTINCT FROM '0eec0b3c5d1c72b2cb7a8554dddcefcf' THEN RAISE EXCEPTION 'unexpected public.fn_club_invite_emit_joined(uuid,uuid)'; END IF;
 IF md5(pg_get_functiondef('public.fn_capture_club_messenger_admission()'::regprocedure)) IS DISTINCT FROM '54e5d54587b57a7de4e294b1a16a16e1' THEN RAISE EXCEPTION 'unexpected public.fn_capture_club_messenger_admission()'; END IF;
END $pre$;
ALTER TABLE public.club_join_admissions ADD COLUMN entry_point text;
CREATE OR REPLACE FUNCTION public.fn_capture_club_messenger_admission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE prior uuid; v_active boolean; v_previous boolean:=false; v_assignment_changed boolean:=false;
BEGIN
 v_active:=NEW.is_active=true AND NEW.status IN ('active','approved') AND NEW.membership_lifecycle_status='active';
 IF TG_OP='UPDATE' THEN
  v_previous:=OLD.is_active=true AND OLD.status IN ('active','approved') AND OLD.membership_lifecycle_status='active';
  v_assignment_changed:=NEW.agent_id IS DISTINCT FROM OLD.agent_id;
 END IF;
 IF v_active AND (NOT v_previous OR v_assignment_changed) THEN
  INSERT INTO public.club_messenger_admissions AS current_admission(club_id,user_id,active) VALUES(NEW.club_id,NEW.user_id,true)
  ON CONFLICT(club_id,user_id) DO UPDATE SET generation=EXCLUDED.generation,
   owner_generation=CASE WHEN v_previous
     THEN coalesce(current_admission.owner_generation,current_admission.generation)
     ELSE EXCLUDED.generation END,
   active=true,transaction_id=txid_current(),started_at=now();
 ELSIF NOT v_active THEN
  UPDATE public.club_messenger_admissions SET active=false WHERE club_id=NEW.club_id AND user_id=NEW.user_id;
 END IF;
 BEGIN
  -- Suspensions/reactivation and edits to joined_at do not constitute a new join.
  IF TG_OP='INSERT' OR NEW.membership_lifecycle_status='departed' OR NEW.departed_at IS NOT NULL
     OR NEW.status IN ('left','removed','kicked') THEN
    UPDATE public.club_join_admissions SET closed_at=clock_timestamp()
      WHERE club_id=NEW.club_id AND member_user_id=NEW.user_id AND closed_at IS NULL RETURNING admission_id INTO prior;
    UPDATE public.notifications n SET data=n.data||jsonb_build_object('join_closed',true,'join_detail_version',clock_timestamp())
      FROM public.club_join_deliveries j
      WHERE j.club_id=NEW.club_id AND j.member_user_id=NEW.user_id
        AND j.admission_id=COALESCE(prior,'00000000-0000-0000-0000-000000000000')
        AND n.id=j.notification_id AND n.user_id=j.recipient_user_id;

  END IF;
  IF NEW.status IN ('active','approved','automatic') AND NEW.is_active IS TRUE
     AND COALESCE(NEW.membership_lifecycle_status::text,'active')='active' AND NEW.role<>'owner' AND NEW.departed_at IS NULL
     AND (TG_OP='INSERT' OR OLD.status IN ('pending','left','removed','kicked') OR OLD.departed_at IS NOT NULL OR OLD.membership_lifecycle_status='departed') THEN
    -- Leave the existing Messenger generation and membership decisions intact.
    IF public.fn_ca_is_fixture_account(NEW.user_id) THEN RETURN NEW; END IF;
    -- Pending approvals and real lifecycle rejoins are fresh transitions even
    -- when the original member row is old. Imports have no such transition.
    IF TG_OP='INSERT' AND (COALESCE(NEW.joined_at,NEW.created_at) IS NULL
       OR COALESCE(NEW.joined_at,NEW.created_at) < transaction_timestamp()-interval '5 minutes'
       OR NEW.created_at < transaction_timestamp()-interval '5 minutes') THEN RETURN NEW; END IF;
    INSERT INTO public.club_join_admissions(club_id,member_user_id,entry_point)
      VALUES(NEW.club_id,NEW.user_id,CASE
        WHEN TG_OP='UPDATE' AND OLD.status='pending' THEN 'approval'
        WHEN TG_OP='UPDATE' THEN 'rejoin'
        WHEN current_setting('request.path',true) LIKE '%/rpc/hub_join_by_code' THEN 'hub_code'
        WHEN current_setting('request.path',true) LIKE '%/rpc/fn_join_club_atomic' THEN 'shared_join'
        ELSE 'membership' END) ON CONFLICT DO NOTHING;
    IF TG_OP='UPDATE' AND OLD.status='pending' THEN
      PERFORM smarter_private.club_join_admins(NEW.club_id,NEW.user_id);
    END IF;
  END IF;
 EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'club join capture failed SQLSTATE=%',SQLSTATE;
 END;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.fn_club_invite_emit_joined(p_club_id uuid, p_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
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
    OR member.is_active IS NOT TRUE OR member.departed_at IS NOT NULL OR COALESCE(member.membership_lifecycle_status::text,'active') <> 'active'
    OR member.role='owner' THEN RETURN NULL; END IF;
  SELECT * INTO a FROM public.club_join_admissions
    WHERE club_id=p_club_id AND member_user_id=p_user_id AND closed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    -- Only legacy events with durable evidence can be adopted.
    IF NOT EXISTS (SELECT FROM public.club_join_deliveries
      WHERE club_id=p_club_id AND member_user_id=p_user_id)
    AND NOT EXISTS (SELECT FROM smarter_private.club_invite_join_notifications
      WHERE club_id=p_club_id AND member_user_id=p_user_id) THEN RETURN NULL; END IF;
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
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'club join notice failed SQLSTATE=%',SQLSTATE;
  RETURN NULL;
END $function$;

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
  -- Both the direct callback and the admin fan-out enter here.
  IF public.fn_ca_is_fixture_account(p_user_id) OR public.fn_ca_is_fixture_account(v_recipient) THEN
    RETURN NULL;
  END IF;
  IF v_role NOT IN ('inviter','agent','super_agent','admin') THEN
    RAISE EXCEPTION 'club_invite_join_notification_role_unknown: %', v_role USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_member FROM public.club_members
   WHERE club_id = p_club_id AND user_id = p_user_id;
  IF NOT FOUND THEN RETURN NULL; END IF;

  IF v_member.status IS NULL OR v_member.departed_at IS NOT NULL OR v_member.status NOT IN ('active','approved','automatic') OR v_member.is_active IS NOT TRUE
     OR COALESCE(v_member.membership_lifecycle_status::text,'active') <> 'active' THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT FROM public.club_members v WHERE v.club_id=p_club_id AND v.user_id=v_recipient
    AND v.is_active IS TRUE AND v.departed_at IS NULL AND v.membership_lifecycle_status='active'
    AND v.status IN ('active','approved','automatic')
    AND (v_role<>'admin' OR v.role IN ('owner','admin'))) THEN RETURN NULL; END IF;
  IF v_role IN ('agent','super_agent') AND NOT EXISTS(
    SELECT FROM smarter_private.club_invite_join_upline_recipients(p_club_id,p_user_id,p_inviter_id) up
    WHERE up.recipient_user_id=v_recipient AND up.upline_role=v_role) THEN RETURN NULL; END IF;
  SELECT admission_id,confirmed_at INTO v_admission,v_event_at
    FROM public.club_join_admissions WHERE club_id=p_club_id AND member_user_id=p_user_id AND closed_at IS NULL;
  IF NOT FOUND THEN
    v_admission := '00000000-0000-0000-0000-000000000000';
    v_event_at := COALESCE(v_member.joined_at,v_member.created_at);
    IF NOT EXISTS (SELECT FROM smarter_private.club_invite_join_notifications
      WHERE club_id=p_club_id AND member_user_id=p_user_id AND recipient_user_id=v_recipient)
    THEN RETURN NULL; END IF;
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

    IF v_admission='00000000-0000-0000-0000-000000000000' THEN
     SELECT o.id INTO v_outbox FROM public.push_outbox o
     WHERE o.recipient_user_id = v_recipient AND o.event = v_type
       AND o.related_entity_id = v_notification
     ORDER BY o.created_at, o.id LIMIT 1;
    END IF;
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

CREATE OR REPLACE FUNCTION smarter_private.club_join_admins(c uuid, u uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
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
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'club join staff notice failed SQLSTATE=%',SQLSTATE;
END $function$;

CREATE OR REPLACE FUNCTION smarter_private.club_join_detail_signal()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
BEGIN
  UPDATE public.notifications n
    SET data=n.data||jsonb_build_object('join_detail_version',clock_timestamp())
    FROM public.club_join_deliveries j
    WHERE j.club_id=NEW.club_id AND j.member_user_id=NEW.user_id AND n.id=j.notification_id
      AND n.user_id=j.recipient_user_id AND j.state='queued'
      AND NOT (n.data ?| ARRAY['join_closed','join_dismissed']);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'club join detail signal failed SQLSTATE=%',SQLSTATE;
  RETURN NULL;
END $function$;

DO $post$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_attribute WHERE attrelid='public.club_join_admissions'::regclass AND attname='entry_point' AND NOT attisdropped)
  OR has_function_privilege('authenticated','public.fn_club_invite_emit_joined(uuid,uuid)','EXECUTE')
  OR position('join capture failed' IN pg_get_functiondef('public.fn_capture_club_messenger_admission()'::regprocedure))=0 THEN RAISE EXCEPTION 'join guard failed'; END IF;
END $post$;
COMMIT;
-- ROLLBACK as a new migration
-- BEGIN;
-- CREATE OR REPLACE FUNCTION smarter_private.club_join_detail_signal()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog'
-- AS $function$
-- BEGIN
--   UPDATE public.notifications n
--     SET data=n.data||jsonb_build_object('join_detail_version',clock_timestamp())
--     FROM public.club_join_deliveries j
--     WHERE j.club_id=NEW.club_id AND j.member_user_id=NEW.user_id AND n.id=j.notification_id
--       AND n.user_id=j.recipient_user_id AND j.state='queued'
--       AND NOT (n.data ?| ARRAY['join_closed','join_dismissed']);
--   RETURN NULL;
-- END $function$;
-- CREATE OR REPLACE FUNCTION smarter_private.club_join_admins(c uuid, u uuid)
--  RETURNS void
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog'
-- AS $function$
-- DECLARE dest uuid;
-- BEGIN
--   PERFORM public.fn_club_invite_emit_joined(c,u);
--   UPDATE public.club_join_admissions SET admin_requested=true
--    WHERE club_id=c AND member_user_id=u AND closed_at IS NULL AND NOT admin_requested;
--   IF NOT FOUND THEN RETURN; END IF;
--   FOR dest IN SELECT user_id FROM public.club_members
--     WHERE club_id=c AND role IN ('owner','admin') AND user_id<>u AND status IN ('active','approved','automatic')
--       AND is_active IS NOT FALSE AND COALESCE(membership_lifecycle_status::text,'active')='active' ORDER BY user_id
--   LOOP
--     PERFORM smarter_private.club_invite_join_deliver(c,u,dest,'admin',NULL);
--   END LOOP;
-- END $function$;
-- CREATE OR REPLACE FUNCTION smarter_private.club_invite_join_deliver(p_club_id uuid, p_user_id uuid, p_recipient uuid, p_role text, p_inviter_id uuid)
--  RETURNS uuid
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog', 'public', 'smarter_private'
-- AS $function$
-- DECLARE
--   v_admission uuid;
--   v_type text := CASE WHEN p_role='admin' THEN 'member_joined' ELSE 'club_invite_joined' END;
--   v_feed_off boolean;
--   v_sound_off boolean;
--   v_member public.club_members%ROWTYPE;
--   v_receipt public.club_join_deliveries%ROWTYPE;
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
--   -- Both the direct callback and the admin fan-out enter here.
--   IF public.fn_ca_is_fixture_account(p_user_id) OR public.fn_ca_is_fixture_account(v_recipient) THEN
--     RETURN NULL;
--   END IF;
--   IF v_role NOT IN ('inviter','agent','super_agent','admin') THEN
--     RAISE EXCEPTION 'club_invite_join_notification_role_unknown: %', v_role USING ERRCODE = '22023';
--   END IF;
--
--   SELECT * INTO v_member FROM public.club_members
--    WHERE club_id = p_club_id AND user_id = p_user_id;
--   IF NOT FOUND THEN RETURN NULL; END IF;
--
--   IF v_member.status NOT IN ('active','approved','automatic') OR v_member.is_active IS FALSE
--      OR COALESCE(v_member.membership_lifecycle_status::text,'active') <> 'active' THEN RETURN NULL; END IF;
--   SELECT admission_id,confirmed_at INTO v_admission,v_event_at
--     FROM public.club_join_admissions WHERE club_id=p_club_id AND member_user_id=p_user_id AND closed_at IS NULL;
--   IF NOT FOUND THEN
--     v_admission := '00000000-0000-0000-0000-000000000000';
--     v_event_at := COALESCE(v_member.joined_at,v_member.created_at);
--     -- Retain legacy adoption for callbacks from before this migration only.
--     SELECT n.id INTO v_notification FROM public.notifications n
--      WHERE n.user_id = v_recipient AND n.type = v_type AND n.data->>'club_id' = p_club_id::text
--        AND (n.actor_id = p_user_id OR n.data->>'referee_id' = p_user_id::text)
--        AND n.data->>'membership_status' IS DISTINCT FROM 'pending'
--      ORDER BY n.created_at, n.id LIMIT 1;
--   END IF;
--   v_notification := COALESCE(v_notification, gen_random_uuid());
--
--   -- This receipt is OUTSIDE the notification subtransaction. A dependency
--   -- error cannot turn a successful club join into lost notification intent.
--   INSERT INTO public.club_join_deliveries
--     (club_id, member_user_id, recipient_user_id, notification_id, recipient_role, admission_id)
--   VALUES (p_club_id, p_user_id, v_recipient, v_notification, v_role, v_admission)
--   ON CONFLICT (club_id, member_user_id, recipient_user_id, admission_id) DO NOTHING;
--
--   SELECT * INTO v_receipt FROM public.club_join_deliveries
--    WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient AND admission_id = v_admission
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
--   v_type := CASE WHEN v_role='admin' THEN 'member_joined' ELSE 'club_invite_joined' END;
--   v_had_failure := v_receipt.state = 'failed';
--   UPDATE public.club_join_deliveries
--      SET state = 'pending', attempts = attempts + 1,
--          last_attempt_at = clock_timestamp(), updated_at = clock_timestamp(),
--          last_error = NULL, last_sqlstate = NULL, queued_at = NULL
--    WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient AND admission_id = v_admission;
--
--   BEGIN
--     SELECT COALESCE(NULLIF(btrim(p.alias), ''), NULLIF(btrim(p.username), ''), 'A New Player')
--       INTO v_alias FROM public.profiles p WHERE p.id = p_user_id;
--     SELECT COALESCE(NULLIF(btrim(p.alias), ''), NULLIF(btrim(p.username), ''))
--       INTO v_inviter_alias FROM public.profiles p WHERE p.id = p_inviter_id;
--     SELECT c.name INTO v_club_name FROM public.clubs c WHERE c.id = p_club_id;
--     SELECT preferences #> '{club_join,feed}' = 'false'::jsonb, preferences #> '{club_join,sound}' = 'false'::jsonb
--       INTO v_feed_off,v_sound_off FROM public.notification_preferences WHERE user_id=v_recipient;
--     v_feed_off := COALESCE(v_feed_off,false);
--     v_sound_off := COALESCE(v_sound_off,false) OR COALESCE((
--       SELECT app_settings->>'soundEffects'='false' OR app_settings->>'notificationSounds'='false'
--              OR app_settings->>'masterVolume'='0' FROM public.profiles WHERE id=v_recipient),false);
--     v_recovered := v_event_at < now() - interval '30 minutes';
--     v_title := CASE v_role WHEN 'inviter' THEN 'Your Invite Joined The Club'
--                    WHEN 'admin' THEN 'New Member Joined'
--                    ELSE 'A Player In Your Downline Joined The Club' END;
--     v_message := COALESCE(v_alias,'A New Player') || ' Joined ' || COALESCE(v_club_name,'Your Club') ||
--       CASE WHEN v_role='admin' THEN '.' WHEN v_role='inviter' THEN ' From Your Invite.'
--            WHEN v_inviter_alias IS NOT NULL THEN ' From ' || v_inviter_alias || '''s Invite.' ELSE ' From An Invite.' END;
--     IF v_recovered THEN
--       v_message := v_message ||
--         ' Joined On ' ||
--         to_char(v_event_at AT TIME ZONE 'America/Chicago', 'Mon FMDD, YYYY FMHH12:MI AM') ||
--         ' Central (Delayed Notification).';
--     END IF;
--     v_url := '/hub/club-arena/clubs/' || p_club_id::text;
--     v_data := jsonb_build_object(
--       'club_id', p_club_id, 'referee_id', p_user_id, 'agent_id', v_member.agent_id,
--       'membership_status', 'active', 'admission_id', v_admission, 'join_delivery', true,
--       'in_app_disabled', v_feed_off, 'join_sound_off', COALESCE(v_sound_off,false), 'event_at', v_event_at,
--       'joined_at', v_event_at,
--       'recovered', COALESCE(v_recovered, false),
--       'recipient_role', v_role, 'inviter_id', p_inviter_id,
--       '_push', 'club_invite_receipt');
--
--     INSERT INTO public.notifications
--       (id, user_id, actor_id, type, title, message, data, action_url, read, is_read)
--     VALUES
--       (v_notification, v_recipient, p_user_id, v_type,
--        v_title, v_message, v_data, v_url, v_feed_off, v_feed_off)
--     ON CONFLICT (id) DO NOTHING;
--
--     -- BEFORE triggers can return NULL without raising. Prove the authoritative
--     -- row and its identity rather than treating a successful SQL call as one.
--     IF NOT EXISTS (
--       SELECT 1 FROM public.notifications n
--        WHERE n.id = v_notification AND n.user_id = v_recipient
--          AND n.type = v_type AND n.data->>'club_id' = p_club_id::text
--          AND (n.actor_id = p_user_id OR n.data->>'referee_id' = p_user_id::text)
--     ) THEN
--       RAISE EXCEPTION 'club_invite_notification_receipt_missing_or_conflicting' USING ERRCODE = '23514';
--     END IF;
--
--     SELECT o.id INTO v_outbox FROM public.push_outbox o
--      WHERE (o.id=v_notification OR v_admission='00000000-0000-0000-0000-000000000000') AND o.recipient_user_id = v_recipient AND o.event = v_type
--        AND o.related_entity_id = v_notification
--      ORDER BY o.created_at, o.id LIMIT 1;
--     IF v_outbox IS NULL THEN
--       -- The normal mirror is deliberately suppressed by our _push marker.
--       -- This durable event is not dropped by its generic 20-pending cap.
--       -- Consent and delivery policy remain in the existing dispatcher.
--       INSERT INTO public.push_outbox
--         (id, recipient_user_id, title, body, url, event, tag, status, related_entity_id)
--       VALUES
--         (v_notification, v_recipient, 'New Club Member', 'A Player Joined Your Club.', v_url,
--          v_type, 'club-join:' || v_notification::text, 'pending', v_notification)
--       ON CONFLICT (id) DO NOTHING;
--       v_outbox := v_notification;
--     END IF;
--     IF NOT EXISTS (
--       SELECT 1 FROM public.push_outbox o
--        WHERE o.id = v_outbox AND o.recipient_user_id = v_recipient
--          AND o.event = v_type AND o.related_entity_id = v_notification
--     ) THEN
--       RAISE EXCEPTION 'club_invite_push_receipt_missing_or_conflicting' USING ERRCODE = '23514';
--     END IF;
--
--     UPDATE public.club_join_deliveries
--        SET state = 'queued', queued_at = clock_timestamp(), updated_at = clock_timestamp(),
--            last_error = NULL, last_sqlstate = NULL
--      WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient AND admission_id = v_admission;
--     IF NOT EXISTS (
--       SELECT 1 FROM public.club_join_deliveries j
--        WHERE j.club_id=p_club_id AND j.member_user_id=p_user_id AND j.recipient_user_id=v_recipient
--          AND j.notification_id=v_notification AND j.state='queued' AND j.queued_at IS NOT NULL
--     ) THEN
--       RAISE EXCEPTION 'club_invite_join_notification_enqueue_not_recorded' USING ERRCODE='23514';
--     END IF;
--   EXCEPTION WHEN OTHERS THEN
--     GET STACKED DIAGNOSTICS v_error = MESSAGE_TEXT, v_sqlstate = RETURNED_SQLSTATE;
--     UPDATE public.club_join_deliveries
--        SET state = 'failed', queued_at = NULL, updated_at = clock_timestamp(),
--            last_error = left(v_error,2000), last_sqlstate = v_sqlstate
--      WHERE club_id = p_club_id AND member_user_id = p_user_id AND recipient_user_id = v_recipient AND admission_id = v_admission;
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
--  SET search_path TO 'pg_catalog'
-- AS $function$
-- DECLARE
--   a public.club_join_admissions%ROWTYPE;
--   member public.club_members%ROWTYPE;
--   r record;
--   target uuid;
--   result uuid;
--   first_event boolean;
-- BEGIN
--   IF p_club_id IS NULL OR p_user_id IS NULL THEN RETURN NULL; END IF;
--   PERFORM pg_advisory_xact_lock(hashtextextended('club-invite-joined:'||p_club_id::text||':'||p_user_id::text,20261210));
--   SELECT * INTO member FROM public.club_members WHERE club_id=p_club_id AND user_id=p_user_id;
--   IF NOT FOUND OR member.status IS NULL OR member.status NOT IN ('active','approved','automatic')
--     OR member.is_active IS FALSE OR COALESCE(member.membership_lifecycle_status::text,'active') <> 'active'
--     OR member.role='owner' THEN RETURN NULL; END IF;
--   SELECT * INTO a FROM public.club_join_admissions
--     WHERE club_id=p_club_id AND member_user_id=p_user_id AND closed_at IS NULL FOR UPDATE;
--   IF NOT FOUND THEN
--     -- An old callback cannot open a new event after departure.
--     IF EXISTS (SELECT 1 FROM public.club_join_admissions
--                WHERE club_id=p_club_id AND member_user_id=p_user_id) THEN RETURN NULL; END IF;
--     a.admission_id := '00000000-0000-0000-0000-000000000000';
--   END IF;
--   target := smarter_private.club_invite_join_notification_recipient(p_club_id,p_user_id);
--   -- An old referral cannot claim an unrelated second admission.
--   IF target IS NOT NULL AND member.invited_by IS DISTINCT FROM target
--     AND EXISTS (SELECT 1 FROM public.club_join_deliveries j
--       WHERE j.club_id=p_club_id AND j.member_user_id=p_user_id AND j.admission_id<>a.admission_id)
--     AND NOT EXISTS (SELECT 1 FROM public.club_invite_attributions t
--       WHERE t.club_id=p_club_id AND t.user_id=p_user_id AND t.inviter_id=target
--       AND greatest(t.claimed_at,t.joined_at)>=member.created_at AND t.status='joined') THEN
--     target := NULL;
--   END IF;
--   SELECT recipient_user_id INTO r FROM public.club_join_deliveries
--     WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id AND recipient_role='inviter';
--   first_event := NOT FOUND;
--   IF NOT first_event AND target IS DISTINCT FROM r.recipient_user_id THEN
--     UPDATE public.club_join_admissions SET reason='attribution_changed'
--       WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id;
--     RETURN NULL;
--   END IF;
--   IF target IS NOT NULL THEN
--     UPDATE public.club_join_admissions SET inviter_id=target,reason='attributed'
--       WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
--         AND inviter_id IS NULL;
--     -- A delayed claim may identify a recipient already notified as an admin.
--     -- Promote that same card in place, never reset its read state or queue another alert.
--     IF first_event THEN
--       UPDATE public.club_join_deliveries SET recipient_role='inviter'
--         WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
--           AND recipient_user_id=target AND recipient_role='admin' RETURNING notification_id INTO result;
--       IF FOUND THEN
--         UPDATE public.notifications SET data=data||jsonb_build_object('recipient_role','inviter','inviter_id',target,
--              'join_detail_version',clock_timestamp()), type='club_invite_joined',
--              title='Your Invite Joined The Club', message=regexp_replace(message,'[.]$',' From Your Invite.')
--           WHERE id=result AND user_id=target;
--       END IF;
--     END IF;
--     result := smarter_private.club_invite_join_deliver(p_club_id,p_user_id,target,'inviter',target);
--     IF first_event THEN
--       FOR r IN SELECT * FROM smarter_private.club_invite_join_upline_recipients(p_club_id,p_user_id,target)
--       LOOP
--         PERFORM smarter_private.club_invite_join_deliver(p_club_id,p_user_id,r.recipient_user_id,r.upline_role,target);
--       END LOOP;
--     END IF;
--   ELSIF EXISTS (SELECT 1 FROM public.club_invite_attributions t
--         WHERE t.club_id=p_club_id AND t.user_id=p_user_id AND t.status='blocked') THEN
--     UPDATE public.club_join_admissions SET reason='blocked'
--       WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id;
--   END IF;
--   -- Replay only the original failed recipients, never fan out to newly assigned staff.
--   FOR r IN SELECT * FROM public.club_join_deliveries
--     WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
--       AND state<>'queued' AND recipient_user_id IS DISTINCT FROM target
--       AND (recipient_role='admin' OR (target IS NOT NULL AND NOT first_event))
--   LOOP
--     PERFORM smarter_private.club_invite_join_deliver(p_club_id,p_user_id,r.recipient_user_id,r.recipient_role,target);
--   END LOOP;
--   RETURN result;
-- END $function$;
-- CREATE OR REPLACE FUNCTION public.fn_capture_club_messenger_admission()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE prior uuid; v_active boolean; v_previous boolean:=false; v_assignment_changed boolean:=false;
-- BEGIN
--  v_active:=NEW.is_active=true AND NEW.status IN ('active','approved') AND NEW.membership_lifecycle_status='active';
--  IF TG_OP='UPDATE' THEN
--   v_previous:=OLD.is_active=true AND OLD.status IN ('active','approved') AND OLD.membership_lifecycle_status='active';
--   v_assignment_changed:=NEW.agent_id IS DISTINCT FROM OLD.agent_id;
--  END IF;
--  IF v_active AND (NOT v_previous OR v_assignment_changed) THEN
--   INSERT INTO public.club_messenger_admissions AS current_admission(club_id,user_id,active) VALUES(NEW.club_id,NEW.user_id,true)
--   ON CONFLICT(club_id,user_id) DO UPDATE SET generation=EXCLUDED.generation,
--    owner_generation=CASE WHEN v_previous
--      THEN coalesce(current_admission.owner_generation,current_admission.generation)
--      ELSE EXCLUDED.generation END,
--    active=true,transaction_id=txid_current(),started_at=now();
--  ELSIF NOT v_active THEN
--   UPDATE public.club_messenger_admissions SET active=false WHERE club_id=NEW.club_id AND user_id=NEW.user_id;
--  END IF;
--   -- Suspensions/reactivation and edits to joined_at do not constitute a new join.
--   IF TG_OP='INSERT' OR NEW.membership_lifecycle_status='departed' OR NEW.departed_at IS NOT NULL
--      OR NEW.status IN ('left','removed','kicked') THEN
--     UPDATE public.club_join_admissions SET closed_at=clock_timestamp()
--       WHERE club_id=NEW.club_id AND member_user_id=NEW.user_id AND closed_at IS NULL RETURNING admission_id INTO prior;
--     UPDATE public.notifications n SET data=n.data||jsonb_build_object('join_closed',true,'join_detail_version',clock_timestamp())
--       FROM public.club_join_deliveries j
--       WHERE j.club_id=NEW.club_id AND j.member_user_id=NEW.user_id
--         AND j.admission_id=COALESCE(prior,'00000000-0000-0000-0000-000000000000')
--         AND n.id=j.notification_id AND n.user_id=j.recipient_user_id;
--
--   END IF;
--   IF NEW.status IN ('active','approved','automatic') AND NEW.is_active IS NOT FALSE
--      AND COALESCE(NEW.membership_lifecycle_status::text,'active')='active' AND NEW.role<>'owner' AND NEW.departed_at IS NULL
--      AND (TG_OP='INSERT' OR OLD.status IN ('pending','left','removed','kicked') OR OLD.departed_at IS NOT NULL OR OLD.membership_lifecycle_status='departed') THEN
--     -- Leave the existing Messenger generation and membership decisions intact.
--     IF public.fn_ca_is_fixture_account(NEW.user_id) THEN RETURN NEW; END IF;
--     INSERT INTO public.club_join_admissions(club_id,member_user_id)
--       VALUES(NEW.club_id,NEW.user_id) ON CONFLICT DO NOTHING;
--     IF TG_OP='UPDATE' AND OLD.status='pending' THEN
--       PERFORM smarter_private.club_join_admins(NEW.club_id,NEW.user_id);
--     END IF;
--   END IF;
--  RETURN NEW;
-- END $function$;
-- ALTER TABLE public.club_join_admissions DROP COLUMN entry_point;
-- COMMIT;
