-- Tier 3 | Codex | self-only inbox diagnostic, no push or email.
-- An empty QA inbox previously meant no read transition was tested. Pin
-- retries to their first row, retire only the caller's prior diagnostic.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF to_regclass('public.notifications') IS NULL OR EXISTS(
   SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='run_inbox_delivery_check'
 ) THEN RAISE EXCEPTION 'Unexpected inbox check schema'; END IF;
END $pre$;
CREATE TABLE public.inbox_delivery_checks (
 user_id uuid NOT NULL, operation_id uuid NOT NULL, notification_id uuid NOT NULL,
 checked_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(user_id,operation_id)
);
ALTER TABLE public.inbox_delivery_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.inbox_delivery_checks FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.run_inbox_delivery_check(p_user uuid,p_operation uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE prior uuid; target uuid;
BEGIN
 IF p_user IS NULL OR p_operation IS NULL THEN RAISE EXCEPTION 'Missing inbox check input'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('inbox-check:'||p_user::text,0));
 SELECT notification_id INTO target FROM public.inbox_delivery_checks
   WHERE user_id=p_user AND operation_id=p_operation;
 IF FOUND THEN RETURN target; END IF;
 SELECT notification_id INTO prior FROM public.inbox_delivery_checks
   WHERE user_id=p_user ORDER BY checked_at DESC LIMIT 1;
 IF prior IS NOT NULL THEN
   UPDATE public.notifications SET read=true,is_read=true,read_at=coalesce(read_at,now()),
    data=data||'{"in_app_disabled":true}'::jsonb
    WHERE id=prior AND user_id=p_user AND type='system' AND data->>'kind'='inbox_delivery_check';
 END IF;
 INSERT INTO public.notifications(user_id,type,title,message,data,read,is_read,action_url)
   VALUES(p_user,'system','Inbox Check','Your Test Notification Arrived.',
     '{"kind":"inbox_delivery_check","_push":"none"}',false,false,'/hub/notifications')
   RETURNING id INTO target;
 IF target IS NULL THEN RAISE EXCEPTION 'Unconfirmed inbox check'; END IF;
 INSERT INTO public.inbox_delivery_checks(user_id,operation_id,notification_id)
 VALUES(p_user,p_operation,target);
 RETURN target;
END $$;
REVOKE ALL ON FUNCTION public.run_inbox_delivery_check(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.run_inbox_delivery_check(uuid,uuid) TO service_role;
DO $post$
BEGIN
 IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.inbox_delivery_checks'::regclass)
   OR has_function_privilege('authenticated','public.run_inbox_delivery_check(uuid,uuid)','EXECUTE')
   OR has_function_privilege('anon','public.run_inbox_delivery_check(uuid,uuid)','EXECUTE')
   OR NOT has_function_privilege('service_role','public.run_inbox_delivery_check(uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Inbox check access incorrect'; END IF;
END $post$;
COMMIT;
-- ROLLBACK after caller rollback, preserve diagnostic receipts.
-- BEGIN;
-- DROP FUNCTION public.run_inbox_delivery_check(uuid,uuid);
-- COMMIT;
