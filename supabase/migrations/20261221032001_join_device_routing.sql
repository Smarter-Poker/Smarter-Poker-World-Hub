-- Tier 3. World Hub notifications, Codex. Reversible RPC changes.
-- Dispatch previously broadcast to all registrations for five minutes
-- without explicit consent. Serialize one automatic choice, preserve explicit
-- all and manual choices, and recheck eligibility at Web Push presentation.
-- Quality samples are bounded per account and invalidated on key rotation.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.reserve_join_push(uuid,uuid,timestamptz,text,jsonb,boolean)'::regprocedure))
    IS DISTINCT FROM 'a0e617fa909d10ffb4ef921949f5d3d1' THEN RAISE EXCEPTION 'pre-flight failed: reserve_join_push changed'; END IF;
 IF md5(pg_get_functiondef('public.record_join_device(uuid,text,text)'::regprocedure))
    IS DISTINCT FROM 'abc4d638c5a439eaabbb63b03a4e56be' THEN RAISE EXCEPTION 'pre-flight failed: record_join_device changed'; END IF;
END $pre$;
-- The dispatcher's first gate may predate a toggle, snooze or quiet
-- hours boundary. Check the same current values on reservation and display.
CREATE FUNCTION public.join_phone_enabled(p_user uuid) RETURNS boolean
LANGUAGE plpgsql STABLE SET search_path = pg_catalog AS $fn$
DECLARE prefs record; local_hour int;
BEGIN
 IF EXISTS(SELECT FROM public.user_notification_preferences WHERE user_id=p_user AND club_updates IS FALSE)
    THEN RETURN false; END IF;
 SELECT mute_all,push_enabled,push_type_prefs,quiet_hours_start,quiet_hours_end,quiet_hours_tz
 INTO prefs FROM public.notification_preferences WHERE user_id=p_user;
 IF NOT FOUND THEN RETURN true; END IF;
 IF prefs.mute_all OR prefs.push_enabled IS FALSE
    OR public.fn_notification_pref_off(prefs.push_type_prefs->'club_announcement')
    OR prefs.push_type_prefs->'phone:club_announcement'='false'::jsonb THEN RETURN false; END IF;
 IF prefs.quiet_hours_tz IS NOT NULL AND prefs.quiet_hours_start<>prefs.quiet_hours_end THEN
   BEGIN
     local_hour:=extract(hour FROM now() AT TIME ZONE prefs.quiet_hours_tz);
   EXCEPTION WHEN invalid_parameter_value THEN RETURN true;
   END;
   RETURN NOT CASE WHEN prefs.quiet_hours_start>prefs.quiet_hours_end
     THEN local_hour>=prefs.quiet_hours_start OR local_hour<prefs.quiet_hours_end
     ELSE local_hour>=prefs.quiet_hours_start AND local_hour<prefs.quiet_hours_end END;
 END IF;
 RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.join_phone_enabled(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.join_phone_enabled(uuid) TO service_role;
CREATE FUNCTION public.join_device_quality(p_user uuid)
RETURNS TABLE(subscription_id uuid, priority int, display_ms bigint, last_attempt timestamptz, outcome text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $fn$
 WITH recent AS MATERIALIZED (
   SELECT a.subscription_id,a.started_at,a.notification_id,a.registration_hash,a.outcome,a.suppressed_reason
   FROM public.club_join_push_attempts a
   WHERE a.recipient_user_id=p_user AND a.started_at>now()-interval '30 days'
   ORDER BY a.started_at DESC LIMIT 64
 ), delivery AS MATERIALIZED (
   -- The first release issued device receipts before the attempts ledger
   -- existed. Scope this fallback by the same recipient and confirmed join
   -- and use mint time to avoid counting time spent in the dispatcher.
   SELECT d.notification_id FROM public.club_join_deliveries d
   WHERE d.recipient_user_id=p_user AND d.state='queued' AND d.created_at>now()-interval '30 days'
   ORDER BY d.created_at DESC LIMIT 64
 ), history AS (
   SELECT * FROM recent
   UNION ALL
   SELECT r.subscription_id,r.minted_at,d.notification_id,NULL::bytea,'accepted',NULL::text
   FROM delivery d JOIN smarter_private.push_device_receipts r ON r.push_outbox_id=d.notification_id
   WHERE r.recipient_user_id=p_user AND r.displayed_at IS NOT NULL
     AND r.event IN ('club_invite_joined','member_joined')
     AND NOT EXISTS(SELECT FROM public.club_join_push_attempts a WHERE a.notification_id=d.notification_id)
 ), latest AS (
   SELECT DISTINCT ON (a.subscription_id) a.subscription_id,a.started_at,a.outcome,a.suppressed_reason,
     greatest(0,floor(extract(epoch FROM r.displayed_at-a.started_at)*1000))::bigint AS elapsed,
     r.displayed_at IS NOT NULL AS displayed
   FROM history a
   JOIN public.push_subscriptions s ON s.id=a.subscription_id AND s.user_id=p_user AND s.is_active
     AND (a.registration_hash=sha256(convert_to(jsonb_build_array(s.endpoint,s.p256dh,s.auth)::text,'UTF8'))
       OR (a.registration_hash IS NULL AND a.started_at>=s.created_at))
   LEFT JOIN smarter_private.push_device_receipts r ON r.push_outbox_id=a.notification_id
     AND r.subscription_id=a.subscription_id AND r.recipient_user_id=p_user
   ORDER BY a.subscription_id,a.started_at DESC,a.notification_id
 )
 SELECT l.subscription_id,
    CASE WHEN l.displayed AND l.elapsed<5000 THEN 0 WHEN l.displayed AND l.elapsed<60000 THEN 1
         WHEN l.displayed OR l.outcome IN ('expired','rejected') THEN 3 ELSE 2 END,
    CASE WHEN l.displayed THEN l.elapsed END,l.started_at,
    CASE WHEN l.displayed THEN 'displayed' WHEN l.suppressed_reason IS NOT NULL THEN 'suppressed' ELSE l.outcome END
 FROM latest l
$fn$;
REVOKE ALL ON FUNCTION public.join_device_quality(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.join_device_quality(uuid) TO service_role;
CREATE FUNCTION public.join_device_status(p_user uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = pg_catalog AS $fn$
 SELECT jsonb_build_object(
   'quality',coalesce((SELECT jsonb_agg(q) FROM public.join_device_quality(p_user) q),'[]'::jsonb),
   'changes',coalesce((SELECT jsonb_agg(e ORDER BY e.changed_at DESC) FROM (
      SELECT CASE WHEN scope='club' THEN 'clubs' ELSE scope END AS scope,setting,changed_at FROM public.club_join_preference_events
      WHERE user_id=p_user ORDER BY changed_at DESC LIMIT 8
   ) e),'[]'::jsonb))
$fn$;
REVOKE ALL ON FUNCTION public.join_device_status(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.join_device_status(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.reserve_join_push(p_id uuid, p_user uuid, p_claim timestamp with time zone, p_route text, p_candidates jsonb, p_backup boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE opts jsonb; primary_ text; single_ boolean; backup_ boolean:=false; current_event text; created_ timestamptz;
    candidate record; permitted uuid[]:='{}'; prior record;
BEGIN
 IF p_claim IS NULL OR p_route IS NULL OR p_route NOT IN ('immediate','scheduled') OR p_backup IS NULL
    OR jsonb_typeof(p_candidates) IS DISTINCT FROM 'array' OR jsonb_array_length(p_candidates)>100
 THEN RAISE EXCEPTION 'invalid join request'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('join-alert:'||p_user::text,0));
 SELECT event,created_at INTO current_event,created_ FROM public.push_outbox
 WHERE id=p_id AND related_entity_id=p_id AND recipient_user_id=p_user AND claimed_at=p_claim
   AND status='processing' AND event IN ('club_invite_joined','member_joined')
 FOR UPDATE;
 IF NOT FOUND THEN RETURN '{"reason":"join_claim_changed"}'; END IF;
 IF created_ IS NULL OR created_<=clock_timestamp()-interval '60 seconds' THEN RETURN '{"reason":"join_expired"}'; END IF;
 IF NOT EXISTS(SELECT FROM public.club_join_alert_eligible(ARRAY[p_id]) WHERE recipient_user_id=p_user AND push_allowed)
   THEN RETURN '{"reason":"join_no_longer_eligible"}'; END IF;
 SELECT preferences->'club_join' INTO opts FROM public.notification_preferences WHERE user_id=p_user
    AND mute_all IS NOT TRUE AND push_enabled IS NOT FALSE;
 IF NOT public.join_phone_enabled(p_user)
   THEN RETURN '{"reason":"join_preferences_disabled"}'; END IF;
 primary_:=opts->>'primaryDevice';
 -- Explicit false, legacy primary-sound-only, and explicit all (JSON
 -- null) are opt-outs. An unset preference must never broadcast.
 single_:=coalesce(opts->'singleDevice'='true'::jsonb,NOT (opts ? 'primaryDevice'),true);
 IF p_backup THEN
   SELECT * INTO prior FROM public.club_join_push_attempts WHERE notification_id=p_id AND NOT is_backup;
   IF NOT FOUND OR NOT prior.single_device OR NOT single_ OR prior.outcome<>'expired' OR prior.route<>p_route
      OR opts->'failover' IS DISTINCT FROM 'true'::jsonb
      OR EXISTS(SELECT FROM public.club_join_push_attempts WHERE notification_id=p_id AND is_backup)
      OR EXISTS(SELECT FROM smarter_private.push_device_receipts WHERE push_outbox_id=p_id AND received_at IS NOT NULL)
      OR NOT EXISTS(SELECT FROM public.push_subscriptions WHERE id=prior.subscription_id AND user_id=p_user
          AND device_id=primary_ AND rotation_revision=prior.rotation_revision)
      THEN RETURN '{"reason":"join_backup_ineligible"}'; END IF;
   backup_:=true;
 ELSE
   IF EXISTS(SELECT FROM public.club_join_push_attempts WHERE notification_id=p_id)
      OR EXISTS(SELECT FROM smarter_private.push_device_receipts WHERE push_outbox_id=p_id)
      THEN RETURN '{"reason":"join_attempt_exists"}'; END IF;
   IF EXISTS(SELECT FROM public.club_join_foreground WHERE notification_id=p_id)
      THEN RETURN '{"reason":"join_foreground"}'; END IF;
   IF EXISTS(SELECT FROM public.club_join_push_attempts WHERE recipient_user_id=p_user
         AND started_at>clock_timestamp()-interval '3 seconds')
      OR EXISTS(SELECT FROM public.club_join_foreground WHERE recipient_user_id=p_user
         AND claimed_at>clock_timestamp()-interval '3 seconds')
      THEN RETURN '{"reason":"join_burst"}'; END IF;
   IF single_ AND primary_ IS NOT NULL AND NOT EXISTS(SELECT FROM public.push_subscriptions WHERE user_id=p_user AND device_id=primary_ AND is_active) THEN
     IF opts->'failover' IS DISTINCT FROM 'true'::jsonb THEN RETURN '{"reason":"join_primary_unavailable"}'; END IF;
     backup_:=true;
   END IF;
 END IF;
 FOR candidate IN
   SELECT s.id,s.transport,s.rotation_revision,c.token_hash,c.open_hash,
     sha256(convert_to(jsonb_build_array(s.endpoint,s.p256dh,s.auth)::text,'UTF8')) AS registration_hash FROM public.push_subscriptions s
   JOIN jsonb_to_recordset(p_candidates) AS c(id uuid,revision bigint,token_hash text,open_hash text)
     ON s.id=c.id AND s.rotation_revision=c.revision
   LEFT JOIN public.join_device_quality(p_user) q ON q.subscription_id=s.id
   WHERE s.user_id=p_user AND s.is_active AND (NOT single_ OR primary_ IS NULL OR
     (CASE WHEN backup_ THEN s.device_id IS NOT NULL AND s.device_id<>primary_ ELSE s.device_id=primary_ END))
   -- A late receipt often has the newest timestamp. Rank recent
   -- confirmed, prompt displays ahead of unproven or slow registrations.
   ORDER BY coalesce(q.priority,2),s.last_receipt_at DESC NULLS LAST,s.created_at DESC,s.id
   LIMIT CASE WHEN single_ THEN 1 ELSE 100 END
 LOOP
   INSERT INTO public.club_join_push_attempts(notification_id,subscription_id,recipient_user_id,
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
     'failover',primary_ IS NOT NULL AND single_ AND NOT backup_ AND opts->'failover' IS NOT DISTINCT FROM 'true'::jsonb);
END $function$
;
CREATE OR REPLACE FUNCTION public.record_join_device(p_outbox_id uuid, p_token_sha256 text, p_stage text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE attempt public.club_join_push_attempts; reason text; opts jsonb; primary_ text;
BEGIN
 SELECT a.* INTO attempt FROM public.club_join_push_attempts a
 JOIN smarter_private.push_device_receipts r ON r.push_outbox_id=a.notification_id
     AND r.subscription_id=a.subscription_id AND r.recipient_user_id=a.recipient_user_id
 WHERE a.notification_id=p_outbox_id AND (CASE WHEN p_stage='opened' THEN a.open_hash ELSE r.token_sha256 END)=p_token_sha256 FOR UPDATE OF a;
 IF NOT FOUND THEN RETURN '{"ok":false,"result":"not_found"}'; END IF;
 IF p_stage='opened' AND EXISTS(SELECT FROM public.push_subscriptions s WHERE s.id=attempt.subscription_id
    AND s.user_id=attempt.recipient_user_id AND s.is_active
    AND sha256(convert_to(jsonb_build_array(s.endpoint,s.p256dh,s.auth)::text,'UTF8'))=attempt.registration_hash)
    AND attempt.display_reserved_at IS NOT NULL AND attempt.suppressed_reason IS NULL THEN
   UPDATE public.club_join_push_attempts SET opened_at=coalesce(opened_at,clock_timestamp())
     WHERE notification_id=p_outbox_id AND subscription_id=attempt.subscription_id;
   RETURN jsonb_build_object('ok',true,'result',CASE WHEN attempt.opened_at IS NULL THEN 'recorded' ELSE 'duplicate' END,'stage','opened');
 END IF;
 IF p_stage IS DISTINCT FROM 'present' THEN RETURN '{"ok":false,"result":"invalid"}'; END IF;
 IF attempt.display_reserved_at IS NOT NULL THEN RETURN '{"ok":true,"result":"duplicate","stage":"suppressed"}'; END IF;
 SELECT preferences->'club_join' INTO opts FROM public.notification_preferences WHERE user_id=attempt.recipient_user_id;
 primary_:=opts->>'primaryDevice';
 IF attempt.outcome IN ('expired','rejected') THEN reason:='not_accepted';
 ELSIF NOT EXISTS(SELECT FROM public.push_subscriptions WHERE id=attempt.subscription_id AND user_id=attempt.recipient_user_id
        AND is_active
        -- rotation_revision also increments for last_used_at and receipts.
        AND sha256(convert_to(jsonb_build_array(endpoint,p256dh,auth)::text,'UTF8'))=attempt.registration_hash)
        THEN reason:='registration_changed';
 ELSIF NOT EXISTS(SELECT FROM public.push_outbox WHERE id=p_outbox_id AND recipient_user_id=attempt.recipient_user_id
      AND related_entity_id=p_outbox_id AND created_at>clock_timestamp()-interval '60 seconds')
      THEN reason:='expired';
 ELSIF EXISTS(SELECT FROM public.club_join_preference_events WHERE user_id=attempt.recipient_user_id
      AND changed_at>=attempt.started_at AND setting IN ('primaryDevice','singleDevice','failover','privatePreview','reset','sound','volume'))
      THEN reason:='preference_changed';
 ELSIF coalesce(opts->'singleDevice'='true'::jsonb,NOT (opts ? 'primaryDevice'),true) AND (
      NOT attempt.single_device
      OR (attempt.is_backup AND opts->'failover' IS DISTINCT FROM 'true'::jsonb)
      OR (NOT attempt.is_backup AND primary_ IS NOT NULL AND NOT EXISTS(
        SELECT FROM public.push_subscriptions WHERE id=attempt.subscription_id AND user_id=attempt.recipient_user_id AND device_id=primary_)))
      THEN reason:='device_changed';
 ELSIF NOT EXISTS(SELECT FROM public.club_join_alert_eligible(ARRAY[p_outbox_id]) WHERE recipient_user_id=attempt.recipient_user_id AND push_allowed)
      THEN reason:='seen_or_ineligible';
 ELSIF NOT public.join_phone_enabled(attempt.recipient_user_id) THEN reason:='muted';
 END IF;
 UPDATE public.club_join_push_attempts SET display_reserved_at=clock_timestamp(),suppressed_reason=reason
   WHERE notification_id=p_outbox_id AND subscription_id=attempt.subscription_id;
 RETURN jsonb_build_object('ok',true,'result','recorded','stage',CASE WHEN reason IS NULL THEN 'present' ELSE 'suppressed' END);
END $function$
;
DO $post$ DECLARE fn regprocedure;
BEGIN
 fn:='public.reserve_join_push(uuid,uuid,timestamptz,text,jsonb,boolean)'::regprocedure;
 IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE')
    OR NOT has_function_privilege('service_role',fn,'EXECUTE')
    OR md5(pg_get_functiondef(fn))='a0e617fa909d10ffb4ef921949f5d3d1' THEN RAISE EXCEPTION 'post-apply failed: reserve_join_push'; END IF;
 fn:='public.record_join_device(uuid,text,text)'::regprocedure;
 IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE')
    OR NOT has_function_privilege('service_role',fn,'EXECUTE')
    OR md5(pg_get_functiondef(fn))='abc4d638c5a439eaabbb63b03a4e56be' THEN RAISE EXCEPTION 'post-apply failed: record_join_device'; END IF;
 FOREACH fn IN ARRAY ARRAY['public.join_phone_enabled(uuid)'::regprocedure,
     'public.join_device_quality(uuid)'::regprocedure,
     'public.join_device_status(uuid)'::regprocedure] LOOP
 IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE')
    OR NOT has_function_privilege('service_role',fn,'EXECUTE') OR to_regclass('public.club_join_preference_events') IS NULL
    THEN RAISE EXCEPTION 'invalid join quality contract'; END IF;
 END LOOP;
END $post$;
COMMIT;
-- ROLLBACK after withdrawing dependent clients, keep consumed receipts.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.reserve_join_push(p_id uuid, p_user uuid, p_claim timestamp with time zone, p_route text, p_candidates jsonb, p_backup boolean)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog'
-- AS $function$
-- DECLARE opts jsonb; primary_ text; single_ boolean; backup_ boolean:=false; current_event text;
--     candidate record; permitted uuid[]:='{}'; prior record;
-- BEGIN
--  IF p_claim IS NULL OR p_route NOT IN ('immediate','scheduled') OR p_backup IS NULL
--     OR jsonb_typeof(p_candidates) IS DISTINCT FROM 'array' OR jsonb_array_length(p_candidates)>100
--  THEN RAISE EXCEPTION 'invalid join request'; END IF;
--  PERFORM pg_advisory_xact_lock(hashtextextended('join-alert:'||p_user::text,0));
--  SELECT event INTO current_event FROM public.push_outbox
--  WHERE id=p_id AND related_entity_id=p_id AND recipient_user_id=p_user AND claimed_at=p_claim
--    AND status='processing' AND event IN ('club_invite_joined','member_joined')
--    AND created_at>clock_timestamp()-interval '5 minutes' FOR UPDATE;
--  IF NOT FOUND THEN RETURN '{"reason":"join_claim_changed"}'; END IF;
--  IF NOT EXISTS(SELECT FROM public.club_join_alert_eligible(ARRAY[p_id]) WHERE recipient_user_id=p_user AND push_allowed)
--    THEN RETURN '{"reason":"join_no_longer_eligible"}'; END IF;
--  SELECT preferences->'club_join' INTO opts FROM public.notification_preferences WHERE user_id=p_user
--     AND mute_all IS NOT TRUE AND push_enabled IS NOT FALSE;
--  IF NOT FOUND AND EXISTS(SELECT FROM public.notification_preferences WHERE user_id=p_user)
--    THEN RETURN '{"reason":"join_preferences_disabled"}'; END IF;
--  primary_:=opts->>'primaryDevice';
--  single_:=opts->'singleDevice' IS NOT DISTINCT FROM 'true'::jsonb;
--  IF p_backup THEN
--    SELECT * INTO prior FROM public.club_join_push_attempts WHERE notification_id=p_id AND NOT is_backup;
--    IF NOT FOUND OR NOT prior.single_device OR NOT single_ OR prior.outcome<>'expired' OR prior.route<>p_route
--       OR opts->'failover' IS DISTINCT FROM 'true'::jsonb
--       OR EXISTS(SELECT FROM public.club_join_push_attempts WHERE notification_id=p_id AND is_backup)
--       OR EXISTS(SELECT FROM smarter_private.push_device_receipts WHERE push_outbox_id=p_id AND received_at IS NOT NULL)
--       OR NOT EXISTS(SELECT FROM public.push_subscriptions WHERE id=prior.subscription_id AND user_id=p_user
--           AND device_id=primary_ AND rotation_revision=prior.rotation_revision)
--       THEN RETURN '{"reason":"join_backup_ineligible"}'; END IF;
--    backup_:=true;
--  ELSE
--    IF EXISTS(SELECT FROM public.club_join_push_attempts WHERE notification_id=p_id)
--       OR EXISTS(SELECT FROM smarter_private.push_device_receipts WHERE push_outbox_id=p_id)
--       THEN RETURN '{"reason":"join_attempt_exists"}'; END IF;
--    IF EXISTS(SELECT FROM public.club_join_foreground WHERE notification_id=p_id)
--       THEN RETURN '{"reason":"join_foreground"}'; END IF;
--    IF EXISTS(SELECT FROM public.club_join_push_attempts WHERE recipient_user_id=p_user
--          AND started_at>clock_timestamp()-interval '3 seconds')
--       OR EXISTS(SELECT FROM public.club_join_foreground WHERE recipient_user_id=p_user
--          AND claimed_at>clock_timestamp()-interval '3 seconds')
--       THEN RETURN '{"reason":"join_burst"}'; END IF;
--    IF single_ AND NOT EXISTS(SELECT FROM public.push_subscriptions WHERE user_id=p_user AND device_id=primary_ AND is_active) THEN
--      IF primary_ IS NULL OR opts->'failover' IS DISTINCT FROM 'true'::jsonb THEN RETURN '{"reason":"join_primary_unavailable"}'; END IF;
--      backup_:=true;
--    END IF;
--  END IF;
--  FOR candidate IN
--    SELECT s.id,s.transport,s.rotation_revision,c.token_hash,c.open_hash,
--      sha256(convert_to(jsonb_build_array(s.endpoint,s.p256dh,s.auth)::text,'UTF8')) AS registration_hash FROM public.push_subscriptions s
--    JOIN jsonb_to_recordset(p_candidates) AS c(id uuid,revision bigint,token_hash text,open_hash text)
--      ON s.id=c.id AND s.rotation_revision=c.revision
--    WHERE s.user_id=p_user AND s.is_active AND (NOT single_ OR
--      (CASE WHEN backup_ THEN s.device_id IS NOT NULL AND s.device_id<>primary_ ELSE s.device_id=primary_ END))
--    ORDER BY s.last_receipt_at DESC NULLS LAST,s.created_at DESC,s.id
--    LIMIT CASE WHEN single_ THEN 1 ELSE 100 END
--  LOOP
--    INSERT INTO public.club_join_push_attempts(notification_id,subscription_id,recipient_user_id,
--        route,transport,rotation_revision,is_backup,single_device,open_hash,registration_hash)
--    VALUES (p_id,candidate.id,p_user,p_route,candidate.transport,candidate.rotation_revision,backup_,single_,candidate.open_hash,candidate.registration_hash);
--    IF candidate.transport='webpush' THEN
--      INSERT INTO smarter_private.push_device_receipts(push_outbox_id,subscription_id,recipient_user_id,event,token_sha256)
--      VALUES(p_id,candidate.id,p_user,current_event,candidate.token_hash);
--    END IF;
--    permitted:=array_append(permitted,candidate.id);
--  END LOOP;
--  IF cardinality(permitted)=0 THEN RETURN '{"reason":"join_device_unavailable"}'; END IF;
--  RETURN jsonb_build_object('ids',permitted,'backup',backup_,'single',single_,
--      'primary',primary_,'privacy',opts->'privatePreview' IS NOT DISTINCT FROM 'true'::jsonb,
--      'failover',single_ AND NOT backup_ AND opts->'failover' IS NOT DISTINCT FROM 'true'::jsonb);
-- END $function$
-- ;
-- CREATE OR REPLACE FUNCTION public.record_join_device(p_outbox_id uuid, p_token_sha256 text, p_stage text)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog'
-- AS $function$
-- DECLARE attempt public.club_join_push_attempts; reason text;
-- BEGIN
--  SELECT a.* INTO attempt FROM public.club_join_push_attempts a
--  JOIN smarter_private.push_device_receipts r ON r.push_outbox_id=a.notification_id
--      AND r.subscription_id=a.subscription_id AND r.recipient_user_id=a.recipient_user_id
--  WHERE a.notification_id=p_outbox_id AND (CASE WHEN p_stage='opened' THEN a.open_hash ELSE r.token_sha256 END)=p_token_sha256 FOR UPDATE OF a;
--  IF NOT FOUND THEN RETURN '{"ok":false,"result":"not_found"}'; END IF;
--  IF p_stage='opened' AND attempt.display_reserved_at IS NOT NULL AND attempt.suppressed_reason IS NULL THEN
--    UPDATE public.club_join_push_attempts SET opened_at=coalesce(opened_at,clock_timestamp())
--      WHERE notification_id=p_outbox_id AND subscription_id=attempt.subscription_id;
--    RETURN jsonb_build_object('ok',true,'result',CASE WHEN attempt.opened_at IS NULL THEN 'recorded' ELSE 'duplicate' END,'stage','opened');
--  END IF;
--  IF p_stage IS DISTINCT FROM 'present' THEN RETURN '{"ok":false,"result":"invalid"}'; END IF;
--  IF attempt.display_reserved_at IS NOT NULL THEN RETURN '{"ok":true,"result":"duplicate","stage":"suppressed"}'; END IF;
--  IF NOT EXISTS(SELECT FROM public.push_subscriptions WHERE id=attempt.subscription_id AND user_id=attempt.recipient_user_id
--         AND is_active
--         -- rotation_revision also increments for last_used_at and receipts.
--         AND sha256(convert_to(jsonb_build_array(endpoint,p256dh,auth)::text,'UTF8'))=attempt.registration_hash)
--         THEN reason:='registration_changed';
--  ELSIF NOT EXISTS(SELECT FROM public.push_outbox WHERE id=p_outbox_id AND created_at>clock_timestamp()-interval '5 minutes')
--       THEN reason:='expired';
--  ELSIF NOT EXISTS(SELECT FROM public.club_join_alert_eligible(ARRAY[p_outbox_id]) WHERE recipient_user_id=attempt.recipient_user_id AND push_allowed)
--       THEN reason:='seen_or_ineligible';
--  ELSIF EXISTS(SELECT FROM public.notification_preferences WHERE user_id=attempt.recipient_user_id
--       AND (mute_all OR push_enabled IS FALSE)) THEN reason:='muted';
--  END IF;
--  UPDATE public.club_join_push_attempts SET display_reserved_at=clock_timestamp(),suppressed_reason=reason
--    WHERE notification_id=p_outbox_id AND subscription_id=attempt.subscription_id;
--  RETURN jsonb_build_object('ok',true,'result','recorded','stage',CASE WHEN reason IS NULL THEN 'present' ELSE 'suppressed' END);
-- END $function$
-- ;
-- DROP FUNCTION public.join_device_status(uuid),public.join_device_quality(uuid),public.join_phone_enabled(uuid);
-- COMMIT;
