-- Tier 2. Read and seen are not evidence of a click. Keep first explicit
-- opens and the latest dismissal separately, without re-queuing any channel.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='record_club_join_interaction')
 OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.club_join_deliveries'::regclass)
 THEN RAISE EXCEPTION 'join receipt contract changed'; END IF;
END $pre$;
ALTER TABLE public.club_join_deliveries ADD COLUMN opened_at timestamptz, ADD COLUMN dismissed_at timestamptz;
CREATE FUNCTION public.record_club_join_interaction(p_viewer uuid,p_ids uuid[],p_action text)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $body$
DECLARE total integer;
BEGIN
 IF cardinality(p_ids) NOT BETWEEN 1 AND 100 OR p_action NOT IN ('opened','dismissed') THEN RETURN 0; END IF;
 UPDATE public.club_join_deliveries d SET
   opened_at=CASE WHEN p_action='opened' THEN clock_timestamp() ELSE d.opened_at END,
   dismissed_at=CASE WHEN p_action='dismissed' THEN clock_timestamp() ELSE d.dismissed_at END
 FROM public.notifications n WHERE d.notification_id=ANY(p_ids) AND n.id=d.notification_id
   AND d.recipient_user_id=p_viewer AND n.user_id=p_viewer AND n.actor_id=d.member_user_id
   AND d.state='queued' AND n.data->>'join_fixture' IS DISTINCT FROM 'true'
   AND ((p_action='opened' AND d.opened_at IS NULL AND n.data->>'join_dismissed' IS DISTINCT FROM 'true')
     OR (p_action='dismissed' AND n.data->>'join_dismissed'='true'));
 GET DIAGNOSTICS total = ROW_COUNT;
 RETURN total;
END $body$;
REVOKE ALL ON FUNCTION public.record_club_join_interaction(uuid,uuid[],text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.record_club_join_interaction(uuid,uuid[],text) TO service_role;
DO $post$
BEGIN
 IF has_function_privilege('authenticated','public.record_club_join_interaction(uuid,uuid[],text)','EXECUTE')
 OR has_function_privilege('anon','public.record_club_join_interaction(uuid,uuid[],text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.record_club_join_interaction(uuid,uuid[],text)','EXECUTE')
 THEN RAISE EXCEPTION 'unexpected interaction privileges'; END IF;
END $post$;
COMMIT;
-- ROLLBACK
-- BEGIN;
-- DROP FUNCTION public.record_club_join_interaction(uuid,uuid[],text);
-- ALTER TABLE public.club_join_deliveries DROP COLUMN opened_at, DROP COLUMN dismissed_at;
-- COMMIT;
