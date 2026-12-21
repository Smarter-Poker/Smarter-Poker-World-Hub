-- Tier 2. Revalidate identity, role and consent at delivery, including every
-- member of a minute or daily email. The first member is the provider key,
-- never the authorization for another member. No replay or history changes.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.claim_club_join_email()'::regprocedure))
    IS DISTINCT FROM '3972f7c15261b3993254d2d2a6e8bbbf' THEN RAISE EXCEPTION 'join email claim changed'; END IF;
 IF md5(pg_get_functiondef('smarter_private.enqueue_club_join_email()'::regprocedure))
    IS DISTINCT FROM '2eba35da9f39bd94dcf7ca4cd6f4b812' THEN RAISE EXCEPTION 'join email enqueue changed'; END IF;
 IF md5(pg_get_functiondef('public.claim_join_delivery_mail()'::regprocedure))
    IS DISTINCT FROM '02d830478a860e8618ae0c1e54e89e6b' THEN RAISE EXCEPTION 'join mail wrapper changed'; END IF;
 IF EXISTS(SELECT FROM pg_proc WHERE proname='club_join_alert_eligible') THEN
    RAISE EXCEPTION 'unexpected alert contract'; END IF;
END $pre$;



CREATE FUNCTION public.club_join_alert_eligible(p_ids uuid[])
RETURNS TABLE(notification_id uuid,recipient_user_id uuid,email_allowed boolean,push_allowed boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog AS $$
 SELECT d.notification_id,d.recipient_user_id,
   n.data->>'join_email_off' IS DISTINCT FROM 'true' AND flags.value->>'join_email_off'='false',
   n.data->>'join_push_off' IS DISTINCT FROM 'true' AND flags.value->>'join_push_off'='false'
 FROM public.club_join_deliveries d
 JOIN public.club_join_admissions a USING(club_id,member_user_id,admission_id)
 JOIN public.notifications n ON n.id=d.notification_id AND n.user_id=d.recipient_user_id
   AND n.actor_id=d.member_user_id AND n.data->>'club_id'=d.club_id::text
 JOIN public.club_members m ON m.club_id=d.club_id AND m.user_id=d.member_user_id
 JOIN public.club_members v ON v.club_id=d.club_id AND v.user_id=d.recipient_user_id
 LEFT JOIN public.notification_preferences f ON f.user_id=d.recipient_user_id
 CROSS JOIN LATERAL (SELECT smarter_private.join_delivery_flags(f.preferences->'club_join',n.data) AS value) flags
 WHERE d.notification_id=ANY(p_ids) AND d.state='queued' AND a.closed_at IS NULL
   AND a.reason NOT IN ('certification','attribution_changed')
   AND n.data->>'join_delivery'='true' AND n.type IN ('club_invite_joined','member_joined')
   AND n.data->>'membership_status' IN ('active','approved','automatic')
   AND n.data->>'turned_off' IS DISTINCT FROM 'true' AND n.data->>'recovered' IS DISTINCT FROM 'true'
   AND n.data->>'join_closed' IS DISTINCT FROM 'true' AND n.data->>'join_fixture' IS DISTINCT FROM 'true'
   AND n.data->>'join_dismissed' IS DISTINCT FROM 'true' AND n.data->>'join_was_dismissed' IS DISTINCT FROM 'true'
   AND (n.data->>'in_app_disabled'='true' OR (n.read IS NOT TRUE AND n.is_read IS NOT TRUE))
   AND m.status IN ('active','approved','automatic') AND m.is_active IS NOT FALSE AND m.departed_at IS NULL
   AND coalesce(m.membership_lifecycle_status::text,'active')='active'
   AND v.status IN ('active','approved','automatic') AND v.is_active IS NOT FALSE AND v.departed_at IS NULL
   AND coalesce(v.membership_lifecycle_status::text,'active')='active'
   AND CASE d.recipient_role
       WHEN 'admin' THEN v.role IN ('owner','admin')
       WHEN 'inviter' THEN d.recipient_user_id=a.inviter_id AND a.inviter_id=
         smarter_private.club_invite_join_notification_recipient(d.club_id,d.member_user_id)
       ELSE EXISTS(SELECT FROM smarter_private.club_invite_join_upline_recipients(d.club_id,d.member_user_id,a.inviter_id) up
          WHERE up.recipient_user_id=d.recipient_user_id AND up.upline_role=d.recipient_role)
       END;
$$;
REVOKE ALL ON FUNCTION public.club_join_alert_eligible(uuid[]) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.club_join_alert_eligible(uuid[]) TO service_role;

CREATE OR REPLACE FUNCTION smarter_private.enqueue_club_join_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE daily_ boolean; delivery timestamptz; local_ timestamp; tz text;
BEGIN
  IF TG_OP='UPDATE' AND OLD.state='queued' THEN RETURN NEW; END IF;
  SELECT f.preferences#>'{club_join,daily}'='true'::jsonb,coalesce(f.quiet_hours_tz,'UTC')
    INTO daily_,tz FROM public.notification_preferences f
    WHERE f.user_id=NEW.recipient_user_id AND f.preferences#>'{club_join,email}'='true'::jsonb;
  IF NOT FOUND THEN RETURN NEW; END IF;
  IF daily_ THEN
    -- A calendar day in the selected IANA zone, never a fixed 24h offset.
    BEGIN
      local_:=now() AT TIME ZONE tz;
    EXCEPTION WHEN invalid_parameter_value THEN tz:='UTC'; local_:=now() AT TIME ZONE tz;
    END;
    delivery:=((local_::date + CASE WHEN local_::time >= time '09:00' THEN 1 ELSE 0 END)
          + time '09:00:01') AT TIME ZONE tz;
  END IF;
  INSERT INTO public.club_join_email_receipts(notification_id,recipient_id,slot,next_attempt,summary_count,notice_ids)
  SELECT n.id,n.user_id,coalesce(delivery,date_trunc('minute',n.created_at)),coalesce(delivery,now()),CASE WHEN daily_ THEN 1 END, ARRAY[n.id]
  FROM public.notifications n JOIN public.notification_preferences f ON f.user_id=n.user_id
  JOIN public.profiles p ON p.id=n.user_id
  WHERE n.id=NEW.notification_id AND n.user_id=NEW.recipient_user_id
    AND n.actor_id=NEW.member_user_id AND n.data->>'club_id'=NEW.club_id::text
    AND n.type IN ('club_invite_joined','member_joined')
    AND n.data->'join_delivery'='true'::jsonb AND n.data->>'membership_status'='active'
    AND n.data->>'join_email_off' IS DISTINCT FROM 'true'
    AND n.data->>'recovered' IS DISTINCT FROM 'true'
    AND n.data->>'turned_off' IS DISTINCT FROM 'true' AND n.created_at>=now()-interval '30 minutes'
    AND f.preferences#>'{club_join,email}'='true'::jsonb
    AND f.mute_all IS NOT TRUE AND f.email_enabled IS NOT FALSE
    AND p.app_settings->>'emailNotifications' IS DISTINCT FROM 'false'
  ON CONFLICT (recipient_id,slot) DO UPDATE SET
     notice_ids=array_append(coalesce(public.club_join_email_receipts.notice_ids,ARRAY[public.club_join_email_receipts.notification_id]),excluded.notification_id),
     summary_count=public.club_join_email_receipts.summary_count+1
   WHERE public.club_join_email_receipts.status='pending'
    AND NOT (excluded.notification_id=ANY(coalesce(public.club_join_email_receipts.notice_ids,ARRAY[public.club_join_email_receipts.notification_id])))
    AND public.club_join_email_receipts.attempts=0;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.claim_club_join_email()
 RETURNS TABLE(notification_id uuid, claim uuid, address text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE q public.club_join_email_receipts%ROWTYPE; destination text; eligible_count integer;
BEGIN
  FOR q IN SELECT e.* FROM public.club_join_email_receipts e
    WHERE e.status IN ('pending','sending') AND e.next_attempt<=now()
    ORDER BY e.next_attempt,e.notification_id LIMIT 10 FOR UPDATE SKIP LOCKED
  LOOP
    IF q.attempts>=3 OR q.slot<now()-interval '30 minutes' THEN
      UPDATE public.club_join_email_receipts e SET status='failed',claim=NULL,
        reason=coalesce(reason,'join_delivery_window_closed') WHERE e.notification_id=q.notification_id;
      CONTINUE;
    END IF;
    -- Every item must independently qualify. A read, dismissal, changed
    -- role or opt-out for the first notice cannot discard unrelated joins.
    SELECT count(*)::int INTO eligible_count
    FROM public.club_join_alert_eligible(coalesce(q.notice_ids, ARRAY[q.notification_id])) a
    WHERE a.recipient_user_id=q.recipient_id AND a.email_allowed;
    -- Recheck live choices and the platform's verified, eligible destination
    -- immediately before each send. A user who opts out while queued wins.
    SELECT smarter_private.weekly_rakeback_email_destination(q.recipient_id,NULL,'player')
    INTO destination FROM public.notification_preferences f
    JOIN public.profiles p ON p.id=f.user_id
    LEFT JOIN public.user_notification_preferences l ON l.user_id=f.user_id
    WHERE f.user_id=q.recipient_id AND f.preferences#>'{club_join,email}'='true'::jsonb
      AND f.mute_all IS NOT TRUE AND f.email_enabled IS NOT FALSE
      AND p.app_settings->>'emailNotifications' IS DISTINCT FROM 'false'
      AND l.club_updates IS NOT FALSE
      AND NOT public.fn_notification_pref_off(f.push_type_prefs->'club_announcement')
      AND (f.preferences#>'{club_join,daily}' IS NOT DISTINCT FROM 'true'::jsonb)=(q.summary_count IS NOT NULL)
      AND eligible_count>0;
    IF destination IS NULL THEN
      UPDATE public.club_join_email_receipts e SET status='skipped',claim=NULL,
        reason='no_eligible_destination_or_consent' WHERE e.notification_id=q.notification_id;
      CONTINUE;
    END IF;
    UPDATE public.club_join_email_receipts e
      SET summary_count=CASE WHEN e.summary_count IS NOT NULL THEN eligible_count END,
          claim=gen_random_uuid(),attempts=e.attempts+1,status='sending',next_attempt=now()+interval '3 minutes'
      WHERE e.notification_id=q.notification_id RETURNING e.notification_id,e.claim INTO notification_id,claim;
    address:=destination;
    RETURN NEXT;
  END LOOP;
END $function$;

CREATE OR REPLACE FUNCTION public.claim_join_delivery_mail()
 RETURNS TABLE(notification_id uuid, claim uuid, address text, summary_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE c record;
BEGIN
 FOR c IN SELECT * FROM public.claim_club_join_email() LOOP
   notification_id:=c.notification_id; claim:=c.claim; address:=c.address;
   SELECT r.summary_count INTO summary_count FROM public.club_join_email_receipts r
     WHERE r.notification_id=c.notification_id;
   RETURN NEXT;
 END LOOP;
END
$function$;

DO $post$ BEGIN
 IF has_function_privilege('authenticated','public.club_join_alert_eligible(uuid[])','EXECUTE')
   OR has_function_privilege('anon','public.club_join_alert_eligible(uuid[])','EXECUTE')
   OR NOT has_function_privilege('service_role','public.club_join_alert_eligible(uuid[])','EXECUTE')
   OR NOT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public'
      AND table_name='club_join_email_receipts' AND column_name='notice_ids')
   THEN RAISE EXCEPTION 'join alert contract not installed'; END IF;
END $post$;
COMMIT;

-- Rollback once callers have reverted.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION smarter_private.enqueue_club_join_email()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE daily_ boolean; delivery timestamptz; local_ timestamp; tz text;
-- BEGIN
--   IF TG_OP='UPDATE' AND OLD.state='queued' THEN RETURN NEW; END IF;
--   SELECT f.preferences#>'{club_join,daily}'='true'::jsonb,coalesce(f.quiet_hours_tz,'UTC')
--     INTO daily_,tz FROM public.notification_preferences f
--     WHERE f.user_id=NEW.recipient_user_id AND f.preferences#>'{club_join,email}'='true'::jsonb;
--   IF NOT FOUND THEN RETURN NEW; END IF;
--   IF daily_ THEN
--     -- A calendar day in the selected IANA zone, never a fixed 24h offset.
--     BEGIN
--       local_:=now() AT TIME ZONE tz;
--     EXCEPTION WHEN invalid_parameter_value THEN tz:='UTC'; local_:=now() AT TIME ZONE tz;
--     END;
--     delivery:=((local_::date + CASE WHEN local_::time >= time '09:00' THEN 1 ELSE 0 END)
--           + time '09:00:01') AT TIME ZONE tz;
--   END IF;
--   INSERT INTO public.club_join_email_receipts(notification_id,recipient_id,slot,next_attempt,summary_count)
--   SELECT n.id,n.user_id,coalesce(delivery,date_trunc('minute',n.created_at)),coalesce(delivery,now()),CASE WHEN daily_ THEN 1 END
--   FROM public.notifications n JOIN public.notification_preferences f ON f.user_id=n.user_id
--   JOIN public.profiles p ON p.id=n.user_id
--   WHERE n.id=NEW.notification_id AND n.user_id=NEW.recipient_user_id
--     AND n.actor_id=NEW.member_user_id AND n.data->>'club_id'=NEW.club_id::text
--     AND n.type IN ('club_invite_joined','member_joined')
--     AND n.data->'join_delivery'='true'::jsonb AND n.data->>'membership_status'='active'
--     AND n.data->>'join_email_off' IS DISTINCT FROM 'true'
--     AND n.data->>'recovered' IS DISTINCT FROM 'true'
--     AND n.data->>'turned_off' IS DISTINCT FROM 'true' AND n.created_at>=now()-interval '30 minutes'
--     AND f.preferences#>'{club_join,email}'='true'::jsonb
--     AND f.mute_all IS NOT TRUE AND f.email_enabled IS NOT FALSE
--     AND p.app_settings->>'emailNotifications' IS DISTINCT FROM 'false'
--   ON CONFLICT (recipient_id,slot) DO UPDATE SET summary_count=public.club_join_email_receipts.summary_count+1
--    WHERE public.club_join_email_receipts.summary_count IS NOT NULL AND public.club_join_email_receipts.status='pending'
--     AND public.club_join_email_receipts.attempts=0;
--   RETURN NEW;
-- END $function$;
-- CREATE OR REPLACE FUNCTION public.claim_club_join_email()
--  RETURNS TABLE(notification_id uuid, claim uuid, address text)
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE q public.club_join_email_receipts%ROWTYPE; destination text;
-- BEGIN
--   FOR q IN SELECT e.* FROM public.club_join_email_receipts e
--     WHERE e.status IN ('pending','sending') AND e.next_attempt<=now()
--     ORDER BY e.next_attempt,e.notification_id LIMIT 10 FOR UPDATE SKIP LOCKED
--   LOOP
--     IF q.attempts>=3 OR q.slot<now()-interval '30 minutes' THEN
--       UPDATE public.club_join_email_receipts e SET status='failed',claim=NULL,
--         reason=coalesce(reason,'join_delivery_window_closed') WHERE e.notification_id=q.notification_id;
--       CONTINUE;
--     END IF;
--     -- Recheck live choices and the platform's verified, eligible destination
--     -- immediately before each send. A user who opts out while queued wins.
--     SELECT smarter_private.weekly_rakeback_email_destination(q.recipient_id,NULL,'player')
--     INTO destination FROM public.notification_preferences f
--     JOIN public.profiles p ON p.id=f.user_id
--     JOIN public.notifications n ON n.id=q.notification_id AND n.user_id=f.user_id
--     LEFT JOIN public.user_notification_preferences l ON l.user_id=f.user_id
--     WHERE f.user_id=q.recipient_id AND f.preferences#>'{club_join,email}'='true'::jsonb
--       AND f.mute_all IS NOT TRUE AND f.email_enabled IS NOT FALSE
--       AND p.app_settings->>'emailNotifications' IS DISTINCT FROM 'false'
--       AND l.club_updates IS NOT FALSE
--       AND NOT public.fn_notification_pref_off(f.push_type_prefs->'club_announcement')
--       AND (f.preferences#>'{club_join,daily}' IS NOT DISTINCT FROM 'true'::jsonb)=(q.summary_count IS NOT NULL)
--       AND (smarter_private.join_delivery_flags(f.preferences->'club_join',n.data)->>'join_email_off')='false'
--       AND n.data->>'join_email_off' IS DISTINCT FROM 'true'
--       AND n.data->>'join_was_dismissed' IS DISTINCT FROM 'true'
--       AND (n.data->>'in_app_disabled'='true' OR (n.read IS NOT TRUE AND n.is_read IS NOT TRUE))
--       AND n.data->>'join_dismissed' IS DISTINCT FROM 'true'
--       AND n.data->>'turned_off' IS DISTINCT FROM 'true';
--     IF destination IS NULL THEN
--       UPDATE public.club_join_email_receipts e SET status='skipped',claim=NULL,
--         reason='no_eligible_destination_or_consent' WHERE e.notification_id=q.notification_id;
--       CONTINUE;
--     END IF;
--     UPDATE public.club_join_email_receipts e
--       SET claim=gen_random_uuid(),attempts=e.attempts+1,status='sending',next_attempt=now()+interval '3 minutes'
--       WHERE e.notification_id=q.notification_id RETURNING e.notification_id,e.claim INTO notification_id,claim;
--     address:=destination;
--     RETURN NEXT;
--   END LOOP;
-- END $function$;
-- CREATE OR REPLACE FUNCTION public.claim_join_delivery_mail()
--  RETURNS TABLE(notification_id uuid, claim uuid, address text, summary_count integer)
--  LANGUAGE sql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
--  SELECT c.notification_id,c.claim,c.address,r.summary_count
--  FROM public.claim_club_join_email() c
--  JOIN public.club_join_email_receipts r ON r.notification_id=c.notification_id;
-- $function$;
-- DROP FUNCTION public.club_join_alert_eligible(uuid[]);

-- COMMIT;
