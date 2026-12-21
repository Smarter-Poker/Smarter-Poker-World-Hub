-- Tier 3 | Codex | admission lookup at high fan-in | reversible
-- With an initially empty club the generic plan scanned the recipient's
-- entire queued history twice per admission (395M index reads in 22k joins).
-- Materialize the membership's receipts before applying viewer/status filters.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('smarter_private.prepare_join_preferences()'::regprocedure))
 IS DISTINCT FROM 'fb63799df93d1f9a1206d5699eaa3030' OR
 md5(pg_get_functiondef('smarter_private.club_invite_join_deliver(uuid,uuid,uuid,text,uuid)'::regprocedure))
 IS DISTINCT FROM 'dc7bdd20065d515c5b2220b5562fb7c3' THEN RAISE EXCEPTION 'Join helpers changed'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION smarter_private.prepare_join_preferences()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE options_ jsonb; tz text; quiet_start int; quiet_end int; local_hour int;
BEGIN
 SELECT preferences->'club_join',quiet_hours_start,quiet_hours_end,quiet_hours_tz
   INTO options_,quiet_start,quiet_end,tz FROM public.notification_preferences WHERE user_id=NEW.user_id;
 NEW.data:=NEW.data || smarter_private.join_delivery_flags(options_,NEW.data);
 IF EXISTS(WITH history AS MATERIALIZED (
     SELECT recipient_user_id,state,notification_id,queued_at FROM public.club_join_deliveries
       WHERE member_user_id=NEW.actor_id AND club_id::text=NEW.data->>'club_id'
   ) SELECT FROM history j WHERE j.recipient_user_id=NEW.user_id AND j.state='queued'
     AND j.notification_id<>NEW.id AND j.queued_at>=now()-interval '5 minutes') THEN
   NEW.data:=NEW.data || '{"join_suppression":"rapid_rejoin","in_app_disabled":true,"join_sound_off":true,"join_push_off":true,"join_email_off":true}'::jsonb;
 END IF;
 IF NEW.data->>'in_app_disabled'='true' THEN NEW.read:=true; NEW.is_read:=true; END IF;
 IF quiet_start IS NOT NULL AND quiet_end IS NOT NULL AND quiet_start<>quiet_end AND tz IS NOT NULL THEN
   BEGIN
     local_hour:=extract(hour FROM now() AT TIME ZONE tz);
     IF (quiet_start<quiet_end AND local_hour>=quiet_start AND local_hour<quiet_end)
       OR (quiet_start>quiet_end AND (local_hour>=quiet_start OR local_hour<quiet_end))
       THEN NEW.data:=NEW.data || '{"join_sound_off":true}'::jsonb; END IF;
   EXCEPTION WHEN invalid_parameter_value THEN NEW.data:=NEW.data || '{"join_sound_off":true}'::jsonb;
   END;
 END IF;
 RETURN NEW;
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
      WITH receipt AS MATERIALIZED (
        SELECT recipient_user_id,notification_id,state,queued_at FROM public.club_join_deliveries
         WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=v_admission
      )
      SELECT 1 FROM receipt j WHERE j.recipient_user_id=v_recipient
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
DO $post$
BEGIN
 IF position('history AS MATERIALIZED' in pg_get_functiondef('smarter_private.prepare_join_preferences()'::regprocedure))=0 OR
 position('receipt AS MATERIALIZED' in pg_get_functiondef('smarter_private.club_invite_join_deliver(uuid,uuid,uuid,text,uuid)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Missing membership lookup'; END IF;
END $post$;
COMMIT;
-- ROLLBACK as a new migration.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION smarter_private.prepare_join_preferences()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE options_ jsonb; tz text; quiet_start int; quiet_end int; local_hour int;
-- BEGIN
--  SELECT preferences->'club_join',quiet_hours_start,quiet_hours_end,quiet_hours_tz
--    INTO options_,quiet_start,quiet_end,tz FROM public.notification_preferences WHERE user_id=NEW.user_id;
--  NEW.data:=NEW.data || smarter_private.join_delivery_flags(options_,NEW.data);
--  IF EXISTS(SELECT FROM public.club_join_deliveries j WHERE j.club_id::text=NEW.data->>'club_id'
--      AND j.member_user_id=NEW.actor_id AND j.recipient_user_id=NEW.user_id AND j.state='queued'
--      AND j.notification_id<>NEW.id AND j.queued_at>=now()-interval '5 minutes') THEN
--    NEW.data:=NEW.data || '{"join_suppression":"rapid_rejoin","in_app_disabled":true,"join_sound_off":true,"join_push_off":true,"join_email_off":true}'::jsonb;
--  END IF;
--  IF NEW.data->>'in_app_disabled'='true' THEN NEW.read:=true; NEW.is_read:=true; END IF;
--  IF quiet_start IS NOT NULL AND quiet_end IS NOT NULL AND quiet_start<>quiet_end AND tz IS NOT NULL THEN
--    BEGIN
--      local_hour:=extract(hour FROM now() AT TIME ZONE tz);
--      IF (quiet_start<quiet_end AND local_hour>=quiet_start AND local_hour<quiet_end)
--        OR (quiet_start>quiet_end AND (local_hour>=quiet_start OR local_hour<quiet_end))
--        THEN NEW.data:=NEW.data || '{"join_sound_off":true}'::jsonb; END IF;
--    EXCEPTION WHEN invalid_parameter_value THEN NEW.data:=NEW.data || '{"join_sound_off":true}'::jsonb;
--    END;
--  END IF;
--  RETURN NEW;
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
--   IF v_member.status IS NULL OR v_member.departed_at IS NOT NULL OR v_member.status NOT IN ('active','approved','automatic') OR v_member.is_active IS NOT TRUE
--      OR COALESCE(v_member.membership_lifecycle_status::text,'active') <> 'active' THEN RETURN NULL; END IF;
--   IF NOT EXISTS(SELECT FROM public.club_members v WHERE v.club_id=p_club_id AND v.user_id=v_recipient
--     AND v.is_active IS TRUE AND v.departed_at IS NULL AND v.membership_lifecycle_status='active'
--     AND v.status IN ('active','approved','automatic')
--     AND (v_role<>'admin' OR v.role IN ('owner','admin'))) THEN RETURN NULL; END IF;
--   IF v_role IN ('agent','super_agent') AND NOT EXISTS(
--     SELECT FROM smarter_private.club_invite_join_upline_recipients(p_club_id,p_user_id,p_inviter_id) up
--     WHERE up.recipient_user_id=v_recipient AND up.upline_role=v_role) THEN RETURN NULL; END IF;
--   SELECT admission_id,confirmed_at INTO v_admission,v_event_at
--     FROM public.club_join_admissions WHERE club_id=p_club_id AND member_user_id=p_user_id AND closed_at IS NULL;
--   IF NOT FOUND THEN
--     v_admission := '00000000-0000-0000-0000-000000000000';
--     v_event_at := COALESCE(v_member.joined_at,v_member.created_at);
--     IF NOT EXISTS (SELECT FROM smarter_private.club_invite_join_notifications
--       WHERE club_id=p_club_id AND member_user_id=p_user_id AND recipient_user_id=v_recipient)
--     THEN RETURN NULL; END IF;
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
--     IF v_admission='00000000-0000-0000-0000-000000000000' THEN
--      SELECT o.id INTO v_outbox FROM public.push_outbox o
--      WHERE o.recipient_user_id = v_recipient AND o.event = v_type
--        AND o.related_entity_id = v_notification
--      ORDER BY o.created_at, o.id LIMIT 1;
--     END IF;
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
-- COMMIT;
