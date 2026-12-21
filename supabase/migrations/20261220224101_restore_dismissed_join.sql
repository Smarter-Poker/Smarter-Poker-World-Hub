-- TIER: 2. AUTHOR: World Hub. AFFECTS: personal join dismissal only.
-- IRREVERSIBLE: no. Restore an accidentally dismissed receipt in place.
-- A stale undo cannot reveal a newer dismissal. No inserts, replay or badge.
BEGIN;
DO $pre$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='restore_dismissed_join')
     OR to_regprocedure('public.dismiss_personal_notifications(uuid[])') IS NULL
     OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.notifications'::regclass)
     OR NOT has_column_privilege('authenticated','public.notifications','data','UPDATE')
  THEN RAISE EXCEPTION 'join dismissal contract changed'; END IF;
END $pre$;

CREATE FUNCTION public.restore_dismissed_join(p_id uuid, p_revision text)
RETURNS TABLE (id uuid)
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path = '' AS $restore$
  UPDATE public.notifications AS n
     SET data = (n.data - 'join_dismissed') || jsonb_build_object(
           'join_was_dismissed',true,
           'join_restore_revision',gen_random_uuid(),
           'join_detail_version',clock_timestamp()),
         read=true,is_read=true
   WHERE n.id=p_id AND n.user_id=(SELECT auth.uid())
     AND n.type IN ('club_invite_joined','member_joined')
     AND n.data->>'join_dismissed'='true'
     AND n.data->>'turned_off' IS DISTINCT FROM 'true'
     AND n.data->>'join_fixture' IS DISTINCT FROM 'true'
     AND n.data->>'in_app_disabled' IS DISTINCT FROM 'true'
     AND coalesce(n.data->>'join_restore_revision','')=p_revision
   RETURNING n.id
$restore$;
REVOKE ALL ON FUNCTION public.restore_dismissed_join(uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.restore_dismissed_join(uuid,text) TO authenticated;

DO $post$
BEGIN
  IF has_function_privilege('anon','public.restore_dismissed_join(uuid,text)','EXECUTE')
     OR NOT has_function_privilege('authenticated','public.restore_dismissed_join(uuid,text)','EXECUTE')
     OR (SELECT prosecdef FROM pg_proc WHERE oid='public.restore_dismissed_join(uuid,text)'::regprocedure)
  THEN RAISE EXCEPTION 'join restore access failed'; END IF;
END $post$;
COMMIT;

-- ROLLBACK: withdraw restore functionality only after clients no longer call it.
-- BEGIN;
-- DROP FUNCTION public.restore_dismissed_join(uuid,text);
-- COMMIT;
