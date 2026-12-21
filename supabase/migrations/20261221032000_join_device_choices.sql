-- Tier 3. World Hub notifications, Codex. Reversible RPC changes.
-- Existing devices were indistinguishable and the all-device preference
-- was indistinguishable in the UI from no preference. Persist explicit
-- choices, account-bound labels and an append-only change history. Only
-- a category, setting name and time enter history, never values or targets.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF md5(pg_get_functiondef('public.set_join_delivery_option(uuid,text,text,text,jsonb)'::regprocedure))
    IS DISTINCT FROM 'ae664e12044f34d2ecae5c052fd76023' THEN RAISE EXCEPTION 'pre-flight failed: set_join_delivery_option changed'; END IF;
END $pre$;
CREATE TABLE public.club_join_preference_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
 scope text NOT NULL CHECK(scope IN ('global','device','players','clubs','events')),
 setting text NOT NULL CHECK(length(setting) BETWEEN 1 AND 32),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX club_join_preferences_recent ON public.club_join_preference_events(user_id,changed_at DESC);
ALTER TABLE public.club_join_preference_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.club_join_preference_events FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON TABLE public.club_join_preference_events TO service_role;
CREATE POLICY join_setting_writer ON public.club_join_preference_events FOR INSERT TO service_role WITH CHECK(true);
CREATE POLICY join_setting_reader ON public.club_join_preference_events FOR SELECT TO service_role USING(true);
CREATE OR REPLACE FUNCTION public.set_join_delivery_option(p_user_id uuid, p_scope text, p_id text, p_key text, p_value jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE before_ jsonb; options_ jsonb; target text; active_device text; result_ jsonb;
BEGIN
 IF p_user_id IS NULL OR p_scope IS NULL OR p_key IS NULL OR p_value IS NULL THEN
   RAISE EXCEPTION 'missing join preference';
 END IF;
 INSERT INTO public.notification_preferences(user_id) VALUES(p_user_id) ON CONFLICT(user_id) DO NOTHING;
 SELECT COALESCE(preferences->'club_join','{}') INTO options_ FROM public.notification_preferences
 WHERE user_id=p_user_id FOR UPDATE;
 before_:=options_;
 IF p_scope='device' THEN
   IF p_key<>'name' OR jsonb_typeof(p_value)<>'string' OR length(p_value#>>'{}')>40
      OR (p_value#>>'{}') ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'invalid device name'; END IF;
   SELECT id::text INTO target FROM public.push_subscriptions
     WHERE user_id=p_user_id AND id=p_id::uuid AND is_active;
   IF NOT FOUND THEN RAISE EXCEPTION 'unknown enrollment'; END IF;
   IF btrim(p_value#>>'{}')='' THEN
     options_:=options_ #- ARRAY['deviceNames',target];
   ELSE
     options_:=options_ || jsonb_build_object('deviceNames',coalesce(options_->'deviceNames','{}')
        || jsonb_build_object(target,btrim(p_value#>>'{}')));
   END IF;
 ELSIF p_scope='global' THEN
   IF p_key='reset' AND p_value='true'::jsonb THEN
     options_:='{}'::jsonb;
   ELSIF p_key='primaryDevice' AND p_value='"auto"'::jsonb THEN
     -- The old client represented explicit all as a JSON null. Absence
     -- is the automatic mode. Never infer mode from the number of devices.
     options_:=options_ - 'primaryDevice' - 'singleDevice' - 'failover';
   ELSIF p_key='primaryDevice' THEN
     IF p_value<>'"all"'::jsonb THEN
       SELECT device_id INTO active_device FROM public.push_subscriptions
         WHERE user_id=p_user_id AND id=(p_value#>>'{}')::uuid AND is_active IS TRUE
         AND device_id ~ '^[a-zA-Z0-9-]{8,64}$';
       IF active_device IS NULL THEN RAISE EXCEPTION 'unknown enrollment'; END IF;
     END IF;
     options_:=options_ || jsonb_build_object(p_key,active_device);
     IF active_device IS NULL THEN
       options_:=options_ - 'singleDevice' - 'failover';
     ELSE
       options_:=options_ || jsonb_build_object('singleDevice',true);
     END IF;
   ELSIF p_key IN ('favoritesOnly','daily','singleDevice','failover','privatePreview') AND jsonb_typeof(p_value)='boolean' THEN
     IF p_key IN ('singleDevice','failover') AND p_value='true'::jsonb THEN
       IF NOT EXISTS (SELECT FROM public.push_subscriptions WHERE user_id=p_user_id AND is_active
           AND device_id=options_->>'primaryDevice') THEN RAISE EXCEPTION 'choose an active primary device'; END IF;
       IF p_key='failover' AND (options_->'singleDevice') IS DISTINCT FROM 'true'::jsonb
          THEN RAISE EXCEPTION 'choose single device first'; END IF;
     END IF;
     IF p_key='singleDevice' AND p_value='false'::jsonb THEN options_:=options_ - 'failover'; END IF;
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
 IF before_ IS DISTINCT FROM result_ THEN
   INSERT INTO public.club_join_preference_events(user_id,scope,setting)
     VALUES(p_user_id,p_scope,p_key);
 END IF;
 RETURN result_;
END $function$
;
DO $post$ DECLARE fn regprocedure;
BEGIN
 fn:='public.set_join_delivery_option(uuid,text,text,text,jsonb)'::regprocedure;
 IF has_function_privilege('anon',fn,'EXECUTE') OR has_function_privilege('authenticated',fn,'EXECUTE')
    OR NOT has_function_privilege('service_role',fn,'EXECUTE')
    OR md5(pg_get_functiondef(fn))='ae664e12044f34d2ecae5c052fd76023' THEN RAISE EXCEPTION 'post-apply failed: set_join_delivery_option'; END IF;
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.club_join_preference_events'::regclass)
   OR has_table_privilege('anon','public.club_join_preference_events','SELECT,INSERT')
   OR has_table_privilege('authenticated','public.club_join_preference_events','SELECT,INSERT')
   OR has_table_privilege('service_role','public.club_join_preference_events','UPDATE,DELETE')
   THEN RAISE EXCEPTION 'unsafe preference history permissions'; END IF;
END $post$;
COMMIT;
-- ROLLBACK after withdrawing dependent clients, keep consumed receipts.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.set_join_delivery_option(p_user_id uuid, p_scope text, p_id text, p_key text, p_value jsonb)
--  RETURNS jsonb
--  LANGUAGE plpgsql
--  SET search_path TO 'public', 'extensions'
-- AS $function$
-- DECLARE options_ jsonb; target text; active_device text; result_ jsonb;
-- BEGIN
--  IF p_user_id IS NULL OR p_scope IS NULL OR p_key IS NULL OR p_value IS NULL THEN
--    RAISE EXCEPTION 'missing join preference';
--  END IF;
--  INSERT INTO public.notification_preferences(user_id) VALUES(p_user_id) ON CONFLICT(user_id) DO NOTHING;
--  SELECT COALESCE(preferences->'club_join','{}') INTO options_ FROM public.notification_preferences
--  WHERE user_id=p_user_id FOR UPDATE;
--  IF p_scope='global' THEN
--    IF p_key='reset' AND p_value='true'::jsonb THEN
--      options_:='{}'::jsonb;
--    ELSIF p_key='primaryDevice' THEN
--      IF p_value<>'"all"'::jsonb THEN
--        SELECT device_id INTO active_device FROM public.push_subscriptions
--          WHERE user_id=p_user_id AND id=(p_value#>>'{}')::uuid AND is_active IS TRUE
--          AND device_id ~ '^[a-zA-Z0-9-]{8,64}$';
--        IF active_device IS NULL THEN RAISE EXCEPTION 'unknown enrollment'; END IF;
--      END IF;
--      options_:=options_ || jsonb_build_object(p_key,active_device);
--      IF active_device IS NULL THEN options_:=options_ - 'singleDevice' - 'failover'; END IF;
--    ELSIF p_key IN ('favoritesOnly','daily','singleDevice','failover','privatePreview') AND jsonb_typeof(p_value)='boolean' THEN
--      IF p_key IN ('singleDevice','failover') AND p_value='true'::jsonb THEN
--        IF NOT EXISTS (SELECT FROM public.push_subscriptions WHERE user_id=p_user_id AND is_active
--            AND device_id=options_->>'primaryDevice') THEN RAISE EXCEPTION 'choose an active primary device'; END IF;
--        IF p_key='failover' AND (options_->'singleDevice') IS DISTINCT FROM 'true'::jsonb
--           THEN RAISE EXCEPTION 'choose single device first'; END IF;
--      END IF;
--      IF p_key='singleDevice' AND p_value='false'::jsonb THEN options_:=options_ - 'failover'; END IF;
--      options_:=options_ || jsonb_build_object(p_key,p_value);
--    ELSIF p_key='volume' AND jsonb_typeof(p_value)='number' AND p_value::int BETWEEN 0 AND 100 THEN
--      options_:=options_ || jsonb_build_object(p_key,p_value::int);
--    ELSIF p_key='mutedUntil' AND jsonb_typeof(p_value)='number' AND p_value::int IN (0,15,60,240,1440,10080) THEN
--      options_:=options_ || jsonb_build_object(p_key,CASE WHEN p_value::int=0 THEN 0 ELSE
--        floor(extract(epoch FROM now())*1000)::bigint + 60000::bigint*p_value::int END);
--    ELSE RAISE EXCEPTION 'invalid join preference'; END IF;
--  ELSE
--    IF p_id IS NULL OR p_scope NOT IN ('clubs','events','players') OR jsonb_typeof(p_value)<>'boolean' THEN
--      RAISE EXCEPTION 'invalid join override';
--    END IF;
--    target:=lower(p_id);
--    IF p_scope='events' THEN
--      IF target NOT IN ('inviter','agent','super_agent','admin') OR p_key NOT IN ('feed','push','email','sound') THEN
--        RAISE EXCEPTION 'unknown join event';
--      END IF;
--    ELSIF p_scope='clubs' THEN
--      IF p_key NOT IN ('feed','push','email','sound','favorite') OR ((options_->'clubs' ? target) IS NOT TRUE
--         AND NOT EXISTS(SELECT FROM public.club_members WHERE user_id=p_user_id AND club_id=target::uuid
--           AND status IN ('active','approved'))) THEN RAISE EXCEPTION 'unknown club'; END IF;
--    ELSE
--      IF p_key<>'favorite' OR (p_value='true'::jsonb AND NOT EXISTS(
--       SELECT FROM public.club_join_deliveries WHERE recipient_user_id=p_user_id AND member_user_id=target::uuid
--       AND state='queued')) THEN RAISE EXCEPTION 'unknown player'; END IF;
--    END IF;
--    options_:=options_ || jsonb_build_object(p_scope,coalesce(options_->p_scope,'{}'));
--    IF p_scope='players' THEN
--      options_:=CASE WHEN p_value='true'::jsonb THEN jsonb_set(options_,ARRAY[p_scope,target],p_value)
--                     ELSE options_ #- ARRAY[p_scope,target] END;
--    ELSE
--      options_:=jsonb_set(options_,ARRAY[p_scope,target],coalesce(options_#>ARRAY[p_scope,target],'{}')
--          || jsonb_build_object(p_key,p_value));
--    END IF;
--  END IF;
--  IF octet_length(options_::text)>32768 THEN RAISE EXCEPTION 'join preference limit reached'; END IF;
--  UPDATE public.notification_preferences SET preferences=coalesce(preferences,'{}') || jsonb_build_object('club_join',options_),
--   updated_at=now() WHERE user_id=p_user_id RETURNING preferences->'club_join' INTO result_;
--  IF result_ IS DISTINCT FROM options_ THEN RAISE EXCEPTION 'preference save unconfirmed'; END IF;
--  RETURN result_;
-- END $function$
-- ;
-- ALTER TABLE public.club_join_preference_events RENAME TO retired_club_join_preference_events;
-- COMMIT;
