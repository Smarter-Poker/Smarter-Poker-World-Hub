-- Tier 2. Let the committing request compete for the original outbox claim
-- instead of waiting up to a minute for the next ordinary dispatch.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF to_regprocedure('public.fn_ca_is_fixture_account(uuid)') IS NULL
 OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='claim_recent_club_join_pushes')
 THEN RAISE EXCEPTION 'unexpected join dispatch contract'; END IF;
END $pre$;

CREATE FUNCTION public.claim_recent_club_join_pushes(p_member uuid, p_club uuid)
RETURNS SETOF public.push_outbox LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=pg_catalog AS $claim$
 UPDATE public.push_outbox o SET status='processing',attempts=o.attempts+1,claimed_at=now()
 WHERE o.id IN (
   SELECT q.id FROM public.club_join_deliveries d
   JOIN public.club_join_admissions a USING(club_id,member_user_id,admission_id)
   JOIN public.notifications n ON n.id=d.notification_id AND n.user_id=d.recipient_user_id AND n.actor_id=d.member_user_id
   JOIN public.push_outbox q ON q.id=d.notification_id AND q.related_entity_id=d.notification_id
     AND q.recipient_user_id=d.recipient_user_id AND q.event=n.type
   WHERE d.member_user_id=p_member AND (p_club IS NULL OR d.club_id=p_club)
     AND d.created_at>=now()-interval '90 seconds' AND d.state='queued'
     AND a.closed_at IS NULL AND a.reason<>'certification'
     AND n.type IN ('club_invite_joined','member_joined') AND n.data->>'admission_id'=a.admission_id::text
     AND n.data->>'club_id'=d.club_id::text AND n.data->>'referee_id'=p_member::text
     AND q.status='pending' AND q.attempts=0 AND q.accounting_notification_id IS NULL
     AND (q.next_attempt_at IS NULL OR q.next_attempt_at<=now())
     AND NOT public.fn_ca_is_fixture_account(d.recipient_user_id)
     AND NOT public.fn_ca_is_fixture_account(p_member)
   ORDER BY q.created_at,q.id LIMIT 50 FOR UPDATE OF q SKIP LOCKED
 ) RETURNING o.*;
$claim$;
REVOKE ALL ON FUNCTION public.claim_recent_club_join_pushes(uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_recent_club_join_pushes(uuid,uuid) TO service_role;
DO $post$
BEGIN
 IF has_function_privilege('authenticated','public.claim_recent_club_join_pushes(uuid,uuid)','EXECUTE')
 OR has_function_privilege('anon','public.claim_recent_club_join_pushes(uuid,uuid)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.claim_recent_club_join_pushes(uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected join claim grants'; END IF;
END $post$;
COMMIT;
-- ROLLBACK
-- BEGIN;
-- DROP FUNCTION public.claim_recent_club_join_pushes(uuid,uuid);
-- COMMIT;
