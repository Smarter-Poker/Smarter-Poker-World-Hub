-- Tier 2. A shared decision at the actual send boundary covers the fast path,
-- minute dispatcher and foreground cue. Claims survive lost responses. A backup
-- requires either no active primary or one confirmed expiry, never a timeout.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF to_regclass('smarter_private.club_join_push_attempts') IS NULL OR
    to_regclass('smarter_private.club_join_foreground') IS NULL OR
    EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN
      ('reserve_join_foreground','reserve_join_push','finish_join_push','record_join_device'))
 THEN RAISE EXCEPTION 'unexpected join attempt owner'; END IF;
END $pre$;

CREATE FUNCTION public.reserve_join_foreground(p_user uuid,p_id uuid,p_device text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended('join-alert:'||p_user::text,0));
 IF EXISTS(SELECT FROM smarter_private.club_join_push_attempts WHERE notification_id=p_id)
    OR EXISTS(SELECT FROM smarter_private.club_join_push_attempts WHERE recipient_user_id=p_user
              AND started_at>clock_timestamp()-interval '3 seconds')
    OR EXISTS(SELECT FROM smarter_private.club_join_foreground WHERE recipient_user_id=p_user
              AND claimed_at>clock_timestamp()-interval '3 seconds') THEN RETURN false; END IF;
 INSERT INTO smarter_private.club_join_foreground(notification_id,recipient_user_id)
 SELECT n.id,n.user_id FROM public.notifications n
 JOIN public.club_join_alert_eligible(ARRAY[p_id]) e ON e.notification_id=n.id AND e.recipient_user_id=n.user_id
 LEFT JOIN public.notification_preferences f ON f.user_id=n.user_id
 WHERE n.id=p_id AND n.user_id=p_user AND n.created_at>=clock_timestamp()-interval '60 seconds'
   AND f.mute_all IS NOT TRUE AND n.data->>'join_sound_off' IS DISTINCT FROM 'true'
   AND n.data->>'in_app_disabled' IS DISTINCT FROM 'true'
   AND smarter_private.join_delivery_flags(f.preferences->'club_join',n.data)->>'join_sound_off'='false'
   AND (f.preferences#>>'{club_join,primaryDevice}' IS NULL OR
      (f.preferences#>>'{club_join,primaryDevice}'=p_device AND EXISTS(
       SELECT FROM public.push_subscriptions WHERE user_id=p_user AND device_id=p_device AND is_active)))
 ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $fn$;

CREATE FUNCTION public.reserve_join_push(p_id uuid,p_user uuid,p_claim timestamptz,p_route text,p_candidates jsonb,p_backup boolean)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE opts jsonb; primary_ text; single_ boolean; backup_ boolean:=false; current_event text;
    candidate record; permitted uuid[]:='{}'; prior record;
BEGIN
 IF p_claim IS NULL OR p_route NOT IN ('immediate','scheduled') OR p_backup IS NULL
    OR jsonb_typeof(p_candidates) IS DISTINCT FROM 'array' OR jsonb_array_length(p_candidates)>100
 THEN RAISE EXCEPTION 'invalid join request'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('join-alert:'||p_user::text,0));
 SELECT event INTO current_event FROM public.push_outbox
 WHERE id=p_id AND related_entity_id=p_id AND recipient_user_id=p_user AND claimed_at=p_claim
   AND status='processing' AND event IN ('club_invite_joined','member_joined')
   AND created_at>clock_timestamp()-interval '5 minutes' FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"reason":"join_claim_changed"}'; END IF;
 IF NOT EXISTS(SELECT FROM public.club_join_alert_eligible(ARRAY[p_id]) WHERE recipient_user_id=p_user AND push_allowed)
   THEN RETURN '{"reason":"join_no_longer_eligible"}'; END IF;
 SELECT preferences->'club_join' INTO opts FROM public.notification_preferences WHERE user_id=p_user
    AND mute_all IS NOT TRUE AND push_enabled IS NOT FALSE;
 IF NOT FOUND AND EXISTS(SELECT FROM public.notification_preferences WHERE user_id=p_user)
   THEN RETURN '{"reason":"join_preferences_disabled"}'; END IF;
 primary_:=opts->>'primaryDevice';
 single_:=opts->'singleDevice' IS NOT DISTINCT FROM 'true'::jsonb;
 IF p_backup THEN
   SELECT * INTO prior FROM smarter_private.club_join_push_attempts WHERE notification_id=p_id AND NOT is_backup;
   IF NOT FOUND OR NOT prior.single_device OR NOT single_ OR prior.outcome<>'expired' OR prior.route<>p_route
      OR opts->'failover' IS DISTINCT FROM 'true'::jsonb
      OR EXISTS(SELECT FROM smarter_private.club_join_push_attempts WHERE notification_id=p_id AND is_backup)
      OR EXISTS(SELECT FROM smarter_private.push_device_receipts WHERE push_outbox_id=p_id AND received_at IS NOT NULL)
      OR NOT EXISTS(SELECT FROM public.push_subscriptions WHERE id=prior.subscription_id AND user_id=p_user
          AND device_id=primary_ AND rotation_revision=prior.rotation_revision)
      THEN RETURN '{"reason":"join_backup_ineligible"}'; END IF;
   backup_:=true;
 ELSE
   IF EXISTS(SELECT FROM smarter_private.club_join_push_attempts WHERE notification_id=p_id)
      OR EXISTS(SELECT FROM smarter_private.push_device_receipts WHERE push_outbox_id=p_id)
      THEN RETURN '{"reason":"join_attempt_exists"}'; END IF;
   IF EXISTS(SELECT FROM smarter_private.club_join_foreground WHERE notification_id=p_id)
      THEN RETURN '{"reason":"join_foreground"}'; END IF;
   IF EXISTS(SELECT FROM smarter_private.club_join_push_attempts WHERE recipient_user_id=p_user
         AND started_at>clock_timestamp()-interval '3 seconds')
      OR EXISTS(SELECT FROM smarter_private.club_join_foreground WHERE recipient_user_id=p_user
         AND claimed_at>clock_timestamp()-interval '3 seconds')
      THEN RETURN '{"reason":"join_burst"}'; END IF;
   IF single_ AND NOT EXISTS(SELECT FROM public.push_subscriptions WHERE user_id=p_user AND device_id=primary_ AND is_active) THEN
     IF primary_ IS NULL OR opts->'failover' IS DISTINCT FROM 'true'::jsonb THEN RETURN '{"reason":"join_primary_unavailable"}'; END IF;
     backup_:=true;
   END IF;
 END IF;
 FOR candidate IN
   SELECT s.id,s.transport,s.rotation_revision,c.token_hash,c.open_hash,
     sha256(convert_to(jsonb_build_array(s.endpoint,s.p256dh,s.auth)::text,'UTF8')) AS registration_hash FROM public.push_subscriptions s
   JOIN jsonb_to_recordset(p_candidates) AS c(id uuid,revision bigint,token_hash text,open_hash text)
     ON s.id=c.id AND s.rotation_revision=c.revision
   WHERE s.user_id=p_user AND s.is_active AND (NOT single_ OR
     (CASE WHEN backup_ THEN s.device_id IS NOT NULL AND s.device_id<>primary_ ELSE s.device_id=primary_ END))
   ORDER BY s.last_receipt_at DESC NULLS LAST,s.created_at DESC,s.id
   LIMIT CASE WHEN single_ THEN 1 ELSE 100 END
 LOOP
   INSERT INTO smarter_private.club_join_push_attempts(notification_id,subscription_id,recipient_user_id,
       route,transport,rotation_revision,is_backup,single_device,open_hash,registration_hash)
   VALUES (p_id,candidate.id,p_user,p_route,candidate.transport,candidate.rotation_revision,backup_,single_,candidate.open_hash,candidate.registration_hash);
   IF candidate.transport='webpush' THEN
     INSERT INTO smarter_private.push_device_receipts(push_outbox_id,subscription_id,recipient_user_id,event,token_sha256)
     VALUES(p_id,candidate.id,p_user,current_event,candidate.token_hash);
   END IF;
   permitted:=array_append(permitted,candidate.id);
 END LOOP;
 IF cardinality(permitted)=0 THEN RETURN '{"reason":"join_device_unavailable"}'; END IF;
 RETURN jsonb_build_object('ids',permitted,'backup',backup_,'single',single_,
     'primary',primary_,'privacy',opts->'privatePreview' IS NOT DISTINCT FROM 'true'::jsonb,
     'failover',single_ AND NOT backup_ AND opts->'failover' IS NOT DISTINCT FROM 'true'::jsonb);
END $fn$;

CREATE FUNCTION public.finish_join_push(p_id uuid,p_results jsonb)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE affected int;
BEGIN
 UPDATE smarter_private.club_join_push_attempts a SET outcome=r.outcome,finished_at=clock_timestamp()
 FROM jsonb_to_recordset(p_results) AS r(id uuid,outcome text)
 WHERE a.notification_id=p_id AND a.subscription_id=r.id AND a.finished_at IS NULL;
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected>0 AND affected=jsonb_array_length(p_results);
END $fn$;

-- Device proof cannot authorize a send, reveal details, or read account data.
-- Only the first valid pre-display claim can authorize showing a banner.
CREATE FUNCTION public.record_join_device(p_outbox_id uuid,p_token_sha256 text,p_stage text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $fn$
DECLARE attempt smarter_private.club_join_push_attempts; reason text;
BEGIN
 SELECT a.* INTO attempt FROM smarter_private.club_join_push_attempts a
 JOIN smarter_private.push_device_receipts r ON r.push_outbox_id=a.notification_id
     AND r.subscription_id=a.subscription_id AND r.recipient_user_id=a.recipient_user_id
 WHERE a.notification_id=p_outbox_id AND (CASE WHEN p_stage='opened' THEN a.open_hash ELSE r.token_sha256 END)=p_token_sha256 FOR UPDATE OF a;
 IF NOT FOUND THEN RETURN '{"ok":false,"result":"not_found"}'; END IF;
 IF p_stage='opened' AND attempt.display_reserved_at IS NOT NULL AND attempt.suppressed_reason IS NULL THEN
   UPDATE smarter_private.club_join_push_attempts SET opened_at=coalesce(opened_at,clock_timestamp())
     WHERE notification_id=p_outbox_id AND subscription_id=attempt.subscription_id;
   RETURN jsonb_build_object('ok',true,'result',CASE WHEN attempt.opened_at IS NULL THEN 'recorded' ELSE 'duplicate' END,'stage','opened');
 END IF;
 IF p_stage IS DISTINCT FROM 'present' THEN RETURN '{"ok":false,"result":"invalid"}'; END IF;
 IF attempt.display_reserved_at IS NOT NULL THEN RETURN '{"ok":true,"result":"duplicate","stage":"suppressed"}'; END IF;
 IF NOT EXISTS(SELECT FROM public.push_subscriptions WHERE id=attempt.subscription_id AND user_id=attempt.recipient_user_id
        AND is_active
        -- rotation_revision also increments for last_used_at and receipts.
        AND sha256(convert_to(jsonb_build_array(endpoint,p256dh,auth)::text,'UTF8'))=attempt.registration_hash)
        THEN reason:='registration_changed';
 ELSIF NOT EXISTS(SELECT FROM public.push_outbox WHERE id=p_outbox_id AND created_at>clock_timestamp()-interval '5 minutes')
      THEN reason:='expired';
 ELSIF NOT EXISTS(SELECT FROM public.club_join_alert_eligible(ARRAY[p_outbox_id]) WHERE recipient_user_id=attempt.recipient_user_id AND push_allowed)
      THEN reason:='seen_or_ineligible';
 ELSIF EXISTS(SELECT FROM public.notification_preferences WHERE user_id=attempt.recipient_user_id
      AND (mute_all OR push_enabled IS FALSE)) THEN reason:='muted';
 END IF;
 UPDATE smarter_private.club_join_push_attempts SET display_reserved_at=clock_timestamp(),suppressed_reason=reason
   WHERE notification_id=p_outbox_id AND subscription_id=attempt.subscription_id;
 RETURN jsonb_build_object('ok',true,'result','recorded','stage',CASE WHEN reason IS NULL THEN 'present' ELSE 'suppressed' END);
END $fn$;
REVOKE ALL ON FUNCTION public.reserve_join_foreground(uuid,uuid,text),
 public.reserve_join_push(uuid,uuid,timestamptz,text,jsonb,boolean),
 public.finish_join_push(uuid,jsonb),public.record_join_device(uuid,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_join_foreground(uuid,uuid,text),
 public.reserve_join_push(uuid,uuid,timestamptz,text,jsonb,boolean),
 public.finish_join_push(uuid,jsonb),public.record_join_device(uuid,text,text) TO service_role;
DO $post$ DECLARE fn regprocedure;
BEGIN
 FOREACH fn IN ARRAY ARRAY['public.reserve_join_foreground(uuid,uuid,text)'::regprocedure,
   'public.reserve_join_push(uuid,uuid,timestamptz,text,jsonb,boolean)'::regprocedure,
   'public.finish_join_push(uuid,jsonb)'::regprocedure,'public.record_join_device(uuid,text,text)'::regprocedure] LOOP
   IF has_function_privilege('authenticated',fn,'EXECUTE') OR has_function_privilege('anon',fn,'EXECUTE')
     OR NOT has_function_privilege('service_role',fn,'EXECUTE') THEN RAISE EXCEPTION 'join device permission drift'; END IF;
 END LOOP;
END $post$;
COMMIT;
-- ROLLBACK after rolling back the clients and dispatcher
-- BEGIN;
-- DROP FUNCTION public.reserve_join_foreground(uuid,uuid,text),public.reserve_join_push(uuid,uuid,timestamptz,text,jsonb,boolean),public.finish_join_push(uuid,jsonb),public.record_join_device(uuid,text,text);
-- COMMIT;
