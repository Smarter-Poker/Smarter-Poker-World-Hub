-- Byte-for-byte production preimage, read 2026-12-01 ~22:00Z (PostgreSQL 17.6):
--   fn_is_platform_operational_alert(text,text,jsonb)  md5 0d39501508fe6031984d9edf2dc5cb84
--   fn_platform_push_recipient_guard()                 md5 8171ef1d7e87f03eecc3ba2517ae6404
-- Used only to build a disposable localhost database for the regression test.
CREATE OR REPLACE FUNCTION public.fn_is_platform_alert_recipient(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
  SELECT COALESCE(p_user = '47965354-0e56-43ef-931c-ddaab82af765'::uuid, false);
$function$;
CREATE OR REPLACE FUNCTION public.fn_is_platform_operational_alert(p_type text, p_title text, p_data jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE PARALLEL SAFE
 SET search_path TO 'pg_catalog', 'public'
AS $function$
 SELECT COALESCE(p_type='platform_admin_alert' OR p_data->>'audience'='platform_admin' OR p_type IN ('financial_incident','financial_incident_resolved','financial_attestation',
 'engine_break_failed','engine_break_recovered','guarantee_bank_short','guarantee_bank_recovered','estate_digest')
 OR ((p_type='system' OR p_type IS NULL) AND (p_title IN ('Push Health Alert','Notifications May Not Be Reaching This Device',
 'Push Notifications Are Off','Money Check Failed','Engine Restart Storm','Tables Have Stopped Dealing',
 'Production Alerts Has Stopped Reading','Tournament Schedule Active') OR p_title ~ '^Horse Fleet (Alert|Recovered): '
 OR (p_data->>'component'='club-arena-engine' AND jsonb_typeof(p_data->'alertname')='string'
 AND NULLIF(p_data->>'alertname','') IS NOT NULL))),false);
$function$;
CREATE OR REPLACE FUNCTION public.fn_platform_push_recipient_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
BEGIN
 IF (TG_OP='INSERT' OR NEW.status IN ('pending','processing'))
    AND public.fn_is_platform_operational_alert(NEW.event,NEW.title,'{}'::jsonb) THEN
  IF NOT public.fn_is_platform_alert_recipient(NEW.recipient_user_id) THEN
   NEW.status:='skipped'; NEW.claimed_at:=NULL;
   NEW.failure_reason:='platform_alert_recipient_not_allowed';
  ELSIF COALESCE(NEW.title,'') NOT IN ('Push Health Alert','Notifications May Not Be Reaching This Device','Push Notifications Are Off') THEN
   NEW.status:='skipped'; NEW.claimed_at:=NULL;
   NEW.failure_reason:='routed_to_production_alerts';
  END IF;
 END IF;
 RETURN NEW;
END $function$;
