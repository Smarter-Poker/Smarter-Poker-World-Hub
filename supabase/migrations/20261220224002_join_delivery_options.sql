-- TIER: 2. Confirmed club joins have dedicated event and club overrides.
-- A service-only RPC changes one validated key under lock. Daily email uses
-- the existing dispatcher, verified destination and idempotency receipt.
-- All times are instants except the daily 9am wall-clock boundary.
BEGIN;
SET LOCAL lock_timeout = '2s';
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.claim_club_join_email()'::regprocedure))
    IS DISTINCT FROM '3d9678add32482c7bf2e608f96440c44' THEN RAISE EXCEPTION 'join email claim changed'; END IF;
 IF md5(pg_get_functiondef('smarter_private.enqueue_club_join_email()'::regprocedure))
    IS DISTINCT FROM '1f72e349673c2c447e54d138accce6cb' THEN RAISE EXCEPTION 'join email enqueue changed'; END IF;
 IF EXISTS(SELECT FROM pg_proc WHERE proname IN ('set_join_delivery_option','claim_join_delivery_mail',
      'join_delivery_flags','prepare_join_preferences','join_device_receipts'))
    OR NOT EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public'
      AND table_name='club_join_email_receipts' AND column_name='summary_count') THEN
   RAISE EXCEPTION 'join delivery schema drift';
 END IF;
END $pre$;

CREATE FUNCTION public.set_join_delivery_option(p_user_id uuid,p_scope text,p_id text,p_key text,p_value jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public, extensions AS $$
DECLARE options_ jsonb; target text; active_device text; result_ jsonb;
BEGIN
 IF p_user_id IS NULL OR p_scope IS NULL OR p_key IS NULL OR p_value IS NULL THEN
   RAISE EXCEPTION 'missing join preference';
 END IF;
 INSERT INTO public.notification_preferences(user_id) VALUES(p_user_id) ON CONFLICT(user_id) DO NOTHING;
 SELECT COALESCE(preferences->'club_join','{}') INTO options_ FROM public.notification_preferences
 WHERE user_id=p_user_id FOR UPDATE;
 IF p_scope='global' THEN
   IF p_key='reset' AND p_value='true'::jsonb THEN
     options_:='{}'::jsonb;
   ELSIF p_key='primaryDevice' THEN
     IF p_value<>'"all"'::jsonb THEN
       SELECT device_id INTO active_device FROM public.push_subscriptions
         WHERE user_id=p_user_id AND id=(p_value#>>'{}')::uuid AND is_active IS TRUE
         AND device_id ~ '^[a-zA-Z0-9-]{8,64}$';
       IF active_device IS NULL THEN RAISE EXCEPTION 'unknown enrollment'; END IF;
     END IF;
     options_:=options_ || jsonb_build_object(p_key,active_device);
   ELSIF p_key IN ('favoritesOnly','daily') AND jsonb_typeof(p_value)='boolean' THEN
     options_:=options_ || jsonb_build_object(p_key,p_value);
   ELSIF p_key='volume' AND jsonb_typeof(p_value)='number' AND p_value::int BETWEEN 0 AND 100 THEN
     options_:=options_ || jsonb_build_object(p_key,p_value::int);
   ELSIF p_key='mutedUntil' AND jsonb_typeof(p_value)='number' AND p_value::int IN (0,15,60,240,1440,10080) THEN
     options_:=options_ || jsonb_build_object(p_key,CASE WHEN p_value::int=0 THEN 0 ELSE
       floor(extract(epoch FROM now())*1000)::bigint + 60000::bigint*p_value::int END);
   ELSE RAISE EXCEPTION 'invalid join preference'; END IF;
 ELSE
   IF p_id IS NULL OR p_scope NOT IN ('clubs','events','players') OR jsonb_typeof(p_value)<>'boolean' THEN
     RAISE EXCEPTION 'invalid join override';
   END IF;
   target:=lower(p_id);
   IF p_scope='events' THEN
     IF target NOT IN ('inviter','agent','super_agent','admin') OR p_key NOT IN ('feed','push','email','sound') THEN
       RAISE EXCEPTION 'unknown join event';
     END IF;
   ELSIF p_scope='clubs' THEN
     IF p_key NOT IN ('feed','push','email','sound','favorite') OR ((options_->'clubs' ? target) IS NOT TRUE
        AND NOT EXISTS(SELECT FROM public.club_members WHERE user_id=p_user_id AND club_id=target::uuid
          AND status IN ('active','approved'))) THEN RAISE EXCEPTION 'unknown club'; END IF;
   ELSE
     IF p_key<>'favorite' OR (p_value='true'::jsonb AND NOT EXISTS(
      SELECT FROM public.club_join_deliveries WHERE recipient_user_id=p_user_id AND member_user_id=target::uuid
      AND state='queued')) THEN RAISE EXCEPTION 'unknown player'; END IF;
   END IF;
   options_:=options_ || jsonb_build_object(p_scope,coalesce(options_->p_scope,'{}'));
   IF p_scope='players' THEN
     options_:=CASE WHEN p_value='true'::jsonb THEN jsonb_set(options_,ARRAY[p_scope,target],p_value)
                    ELSE options_ #- ARRAY[p_scope,target] END;
   ELSE
     options_:=jsonb_set(options_,ARRAY[p_scope,target],coalesce(options_#>ARRAY[p_scope,target],'{}')
         || jsonb_build_object(p_key,p_value));
   END IF;
 END IF;
 IF octet_length(options_::text)>32768 THEN RAISE EXCEPTION 'join preference limit reached'; END IF;
 UPDATE public.notification_preferences SET preferences=coalesce(preferences,'{}') || jsonb_build_object('club_join',options_),
  updated_at=now() WHERE user_id=p_user_id RETURNING preferences->'club_join' INTO result_;
 IF result_ IS DISTINCT FROM options_ THEN RAISE EXCEPTION 'preference save unconfirmed'; END IF;
 RETURN result_;
END $$;

-- Untrusted profile metadata never casts a timestamp or a device id.
CREATE FUNCTION smarter_private.join_delivery_flags(o jsonb,d jsonb)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = public, extensions AS $$
 WITH choices AS (SELECT o->'clubs'->(d->>'club_id') AS c,o->'events'->(d->>'recipient_role') AS e,
    coalesce(o#>ARRAY['players',d->>'referee_id']='true'::jsonb,false)
      OR coalesce(o#>ARRAY['clubs',d->>'club_id','favorite']='true'::jsonb,false) AS favorite,
    CASE WHEN jsonb_typeof(o->'mutedUntil')='number'
      THEN (o->>'mutedUntil')::numeric > extract(epoch FROM now())*1000 ELSE false END AS muted),
 flags AS (SELECT *,muted OR (o->>'favoritesOnly' IS NOT DISTINCT FROM 'true' AND NOT favorite) AS quiet FROM choices)
 SELECT jsonb_build_object(
   'join_favorite',favorite,
   'in_app_disabled',d->>'in_app_disabled' IS NOT DISTINCT FROM 'true' OR o->>'feed' IS NOT DISTINCT FROM 'false'
      OR e->>'feed' IS NOT DISTINCT FROM 'false' OR c->>'feed' IS NOT DISTINCT FROM 'false',
   'join_sound_off',quiet OR d->>'join_sound_off' IS NOT DISTINCT FROM 'true' OR o->>'sound' IS NOT DISTINCT FROM 'false'
      OR e->>'sound' IS NOT DISTINCT FROM 'false' OR c->>'sound' IS NOT DISTINCT FROM 'false' OR o->>'volume' IS NOT DISTINCT FROM '0',
   'join_push_off',quiet OR o->>'push' IS NOT DISTINCT FROM 'false' OR e->>'push' IS NOT DISTINCT FROM 'false'
      OR c->>'push' IS NOT DISTINCT FROM 'false',
   'join_email_off',quiet OR o->>'email' IS DISTINCT FROM 'true' OR e->>'email' IS NOT DISTINCT FROM 'false'
      OR c->>'email' IS NOT DISTINCT FROM 'false',
   'join_primary_device',CASE WHEN o->>'primaryDevice' ~ '^[A-Za-z0-9-]{8,64}$' THEN o->>'primaryDevice' END,
   'join_volume',CASE WHEN o->>'volume' ~ '^([0-9]{1,2}|100)$' THEN (o->>'volume')::int ELSE 35 END
 ) FROM flags;
$$;
CREATE FUNCTION smarter_private.prepare_join_preferences()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions AS $$
DECLARE options_ jsonb; tz text; quiet_start int; quiet_end int; local_hour int;
BEGIN
 SELECT preferences->'club_join',quiet_hours_start,quiet_hours_end,quiet_hours_tz
   INTO options_,quiet_start,quiet_end,tz FROM public.notification_preferences WHERE user_id=NEW.user_id;
 NEW.data:=NEW.data || smarter_private.join_delivery_flags(options_,NEW.data);
 IF EXISTS(SELECT FROM public.club_join_deliveries j WHERE j.club_id::text=NEW.data->>'club_id'
     AND j.member_user_id=NEW.actor_id AND j.recipient_user_id=NEW.user_id AND j.state='queued'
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
END $$;
CREATE FUNCTION public.join_device_receipts(p_user_id uuid)
RETURNS TABLE(subscription_id uuid,last_displayed timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, extensions AS $$
 SELECT r.subscription_id,max(r.displayed_at)
 FROM smarter_private.push_device_receipts r JOIN public.push_subscriptions s ON s.id=r.subscription_id
 WHERE r.recipient_user_id=p_user_id AND s.user_id=p_user_id AND r.displayed_at IS NOT NULL
 GROUP BY r.subscription_id;
$$;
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
  INSERT INTO public.club_join_email_receipts(notification_id,recipient_id,slot,next_attempt,summary_count)
  SELECT n.id,n.user_id,coalesce(delivery,date_trunc('minute',n.created_at)),coalesce(delivery,now()),CASE WHEN daily_ THEN 1 END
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
  ON CONFLICT (recipient_id,slot) DO UPDATE SET summary_count=public.club_join_email_receipts.summary_count+1
   WHERE public.club_join_email_receipts.summary_count IS NOT NULL AND public.club_join_email_receipts.status='pending'
    AND public.club_join_email_receipts.attempts=0;
  RETURN NEW;
END $function$;
CREATE OR REPLACE FUNCTION public.claim_club_join_email()
 RETURNS TABLE(notification_id uuid, claim uuid, address text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE q public.club_join_email_receipts%ROWTYPE; destination text;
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
    -- Recheck live choices and the platform's verified, eligible destination
    -- immediately before each send. A user who opts out while queued wins.
    SELECT smarter_private.weekly_rakeback_email_destination(q.recipient_id,NULL,'player')
    INTO destination FROM public.notification_preferences f
    JOIN public.profiles p ON p.id=f.user_id
    JOIN public.notifications n ON n.id=q.notification_id AND n.user_id=f.user_id
    LEFT JOIN public.user_notification_preferences l ON l.user_id=f.user_id
    WHERE f.user_id=q.recipient_id AND f.preferences#>'{club_join,email}'='true'::jsonb
      AND f.mute_all IS NOT TRUE AND f.email_enabled IS NOT FALSE
      AND p.app_settings->>'emailNotifications' IS DISTINCT FROM 'false'
      AND l.club_updates IS NOT FALSE
      AND NOT public.fn_notification_pref_off(f.push_type_prefs->'club_announcement')
      AND (f.preferences#>'{club_join,daily}' IS NOT DISTINCT FROM 'true'::jsonb)=(q.summary_count IS NOT NULL)
      AND (smarter_private.join_delivery_flags(f.preferences->'club_join',n.data)->>'join_email_off')='false'
      AND n.data->>'join_email_off' IS DISTINCT FROM 'true'
      AND n.data->>'join_was_dismissed' IS DISTINCT FROM 'true'
      AND (n.data->>'in_app_disabled'='true' OR (n.read IS NOT TRUE AND n.is_read IS NOT TRUE))
      AND n.data->>'join_dismissed' IS DISTINCT FROM 'true'
      AND n.data->>'turned_off' IS DISTINCT FROM 'true';
    IF destination IS NULL THEN
      UPDATE public.club_join_email_receipts e SET status='skipped',claim=NULL,
        reason='no_eligible_destination_or_consent' WHERE e.notification_id=q.notification_id;
      CONTINUE;
    END IF;
    UPDATE public.club_join_email_receipts e
      SET claim=gen_random_uuid(),attempts=e.attempts+1,status='sending',next_attempt=now()+interval '3 minutes'
      WHERE e.notification_id=q.notification_id RETURNING e.notification_id,e.claim INTO notification_id,claim;
    address:=destination;
    RETURN NEXT;
  END LOOP;
END $function$;

CREATE FUNCTION public.claim_join_delivery_mail()
RETURNS TABLE(notification_id uuid,claim uuid,address text,summary_count integer)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = public, extensions AS $$
 SELECT c.notification_id,c.claim,c.address,r.summary_count
 FROM public.claim_club_join_email() c
 JOIN public.club_join_email_receipts r ON r.notification_id=c.notification_id;
$$;
REVOKE ALL ON FUNCTION public.set_join_delivery_option(uuid,text,text,text,jsonb),
 public.join_device_receipts(uuid), public.claim_join_delivery_mail(), smarter_private.join_delivery_flags(jsonb,jsonb),
 smarter_private.prepare_join_preferences() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.set_join_delivery_option(uuid,text,text,text,jsonb),
 public.join_device_receipts(uuid),public.claim_join_delivery_mail() TO service_role;

DO $post$
DECLARE n text;
BEGIN
 FOREACH n IN ARRAY ARRAY['public.set_join_delivery_option(uuid,text,text,text,jsonb)',
    'public.join_device_receipts(uuid)','public.claim_join_delivery_mail()'] LOOP
  IF has_function_privilege('anon',n,'EXECUTE') OR has_function_privilege('authenticated',n,'EXECUTE')
    OR NOT has_function_privilege('service_role',n,'EXECUTE') THEN
   RAISE EXCEPTION 'join option grants invalid';
  END IF;
 END LOOP;
 IF smarter_private.join_delivery_flags('{"favoritesOnly":true}','{}')->>'join_push_off'<>'true' THEN
   RAISE EXCEPTION 'join option gate failed';
 END IF;
END $post$;
COMMIT;

-- Rollback after removing the preferences trigger and draining daily mail
-- BEGIN;
-- DROP FUNCTION public.set_join_delivery_option(uuid,text,text,text,jsonb), public.join_device_receipts(uuid), public.claim_join_delivery_mail();
-- CREATE OR REPLACE FUNCTION smarter_private.enqueue_club_join_email()
--  RETURNS trigger
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- BEGIN
--   INSERT INTO public.club_join_email_receipts(notification_id,recipient_id,slot)
--   SELECT n.id,n.user_id,date_trunc('minute',n.created_at)
--   FROM public.notifications n JOIN public.notification_preferences f ON f.user_id=n.user_id
--   JOIN public.profiles p ON p.id=n.user_id
--   WHERE n.id=NEW.notification_id AND n.user_id=NEW.recipient_user_id
--     AND n.actor_id=NEW.member_user_id AND n.data->>'club_id'=NEW.club_id::text
--     AND n.type IN ('club_invite_joined','member_joined')
--     AND n.data->'join_delivery'='true'::jsonb AND n.data->>'membership_status'='active'
--     AND n.data->>'recovered' IS DISTINCT FROM 'true'
--     AND n.data->>'turned_off' IS DISTINCT FROM 'true' AND n.created_at>=now()-interval '30 minutes'
--     AND f.preferences#>'{club_join,email}'='true'::jsonb
--     AND f.mute_all IS NOT TRUE AND f.email_enabled IS NOT FALSE
--     AND p.app_settings->>'emailNotifications' IS DISTINCT FROM 'false'
--   ON CONFLICT DO NOTHING;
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
-- DROP FUNCTION smarter_private.prepare_join_preferences(), smarter_private.join_delivery_flags(jsonb,jsonb);
-- COMMIT;
