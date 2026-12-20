-- Tier 2. Operator-confirmed retry for failed creation ONLY. Refuse if
-- the caller saw a different attempt, access changed, or any send evidence
-- exists. Never retry uncertain transport outcomes or fan out to new staff.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF to_regprocedure('smarter_private.club_invite_join_deliver(uuid,uuid,uuid,text,uuid)') IS NULL
 OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='retry_failed_club_join')
 THEN RAISE EXCEPTION 'unexpected join recovery contract'; END IF;
END $pre$;
CREATE FUNCTION public.retry_failed_club_join(p_notice uuid,p_attempt integer)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE d public.club_join_deliveries%ROWTYPE; a public.club_join_admissions%ROWTYPE; dest uuid; eligible integer;
BEGIN
 SELECT * INTO d FROM public.club_join_deliveries WHERE notification_id=p_notice AND state='failed'
   AND attempts=p_attempt AND created_at>=now()-interval '7 days';
 IF NOT FOUND THEN RETURN 'stale'; END IF;
 PERFORM FROM public.club_members m WHERE m.club_id=d.club_id AND m.user_id IN (d.member_user_id,d.recipient_user_id)
   AND m.status IN ('active','approved','automatic') AND m.is_active IS NOT FALSE AND m.departed_at IS NULL
   AND coalesce(m.membership_lifecycle_status::text,'active')='active'
   AND (d.recipient_role<>'admin' OR m.user_id=d.member_user_id OR m.role IN ('owner','admin'))
   ORDER BY m.user_id FOR SHARE;
 GET DIAGNOSTICS eligible = ROW_COUNT;
 IF eligible<>2 OR public.fn_ca_is_fixture_account(d.member_user_id)
   OR public.fn_ca_is_fixture_account(d.recipient_user_id) THEN RETURN 'ineligible'; END IF;
 SELECT * INTO a FROM public.club_join_admissions WHERE club_id=d.club_id AND member_user_id=d.member_user_id
   AND admission_id=d.admission_id AND closed_at IS NULL AND reason NOT IN ('certification','attribution_changed') FOR SHARE;
 IF NOT FOUND THEN RETURN 'ineligible'; END IF;
 PERFORM FROM public.club_join_deliveries WHERE notification_id=p_notice AND state='failed'
   AND attempts=d.attempts FOR UPDATE;
 IF NOT FOUND OR EXISTS(SELECT FROM public.notifications WHERE id=p_notice)
   OR EXISTS(SELECT FROM public.push_outbox WHERE id=p_notice)
   OR EXISTS(SELECT FROM public.club_join_email_receipts WHERE notification_id=p_notice)
   THEN RETURN 'stale'; END IF;
 IF d.recipient_role<>'admin' THEN
   dest:=smarter_private.club_invite_join_notification_recipient(d.club_id,d.member_user_id);
   IF dest IS NULL OR dest IS DISTINCT FROM a.inviter_id
     OR (d.recipient_role='inviter' AND d.recipient_user_id<>dest)
     OR (d.recipient_role<>'inviter' AND NOT EXISTS(
       SELECT FROM smarter_private.club_invite_join_upline_recipients(d.club_id,d.member_user_id,dest) u
       WHERE u.recipient_user_id=d.recipient_user_id AND u.upline_role=d.recipient_role))
   THEN RETURN 'ineligible'; END IF;
 END IF;
 IF smarter_private.club_invite_join_deliver(d.club_id,d.member_user_id,d.recipient_user_id,d.recipient_role,dest)=p_notice
 THEN RETURN 'queued'; END IF;
 RETURN 'failed';
END $body$;
REVOKE ALL ON FUNCTION public.retry_failed_club_join(uuid,integer) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.retry_failed_club_join(uuid,integer) TO service_role;
DO $post$
BEGIN
 IF has_function_privilege('authenticated','public.retry_failed_club_join(uuid,integer)','EXECUTE')
 OR has_function_privilege('anon','public.retry_failed_club_join(uuid,integer)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.retry_failed_club_join(uuid,integer)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected join recovery grants'; END IF;
END $post$;
COMMIT;
-- ROLLBACK
-- BEGIN;
-- DROP FUNCTION public.retry_failed_club_join(uuid,integer);
-- COMMIT;
