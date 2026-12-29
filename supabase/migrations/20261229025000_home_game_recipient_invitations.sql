-- TIER: 2. AUTHOR: Home Games. AFFECTS: hg_invitations and the planner join path.
-- A copied bearer pass used to admit whichever account got there first.
-- Assign it once under the same lock used by redemption. Never store the raw key.
-- Unassigned passes cannot be spent. The owner can revoke and reissue a pass.
-- Recovery: retain the recipient check and roll forward. Never turn a bound
-- invitation back into an unbound credential.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='10s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.hg_plan_join(uuid)'::regprocedure))
     IS DISTINCT FROM '99811dc30d43b8602e85ab1ddee4a643' THEN
   RAISE EXCEPTION 'pre-flight failed: hg_plan_join changed';
 END IF;
 IF to_regprocedure('public.hg_bind_home_invitation(uuid,uuid)') IS NOT NULL
    OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.hg_invitations'::regclass)
    OR has_table_privilege('authenticated','public.hg_invitations','UPDATE')
    OR has_table_privilege('anon','public.hg_invitations','SELECT') THEN
   RAISE EXCEPTION 'pre-flight failed: invitation authority';
 END IF;
END $pre$;

ALTER TABLE public.hg_invitations ADD COLUMN recipient_id uuid;

CREATE FUNCTION public.hg_bind_home_invitation(p_key uuid,p_recipient uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $bind$
DECLARE viewer uuid:=auth.uid(); item public.hg_invitations;
BEGIN
 IF viewer IS NULL OR p_recipient IS NULL OR p_recipient=viewer THEN RAISE EXCEPTION 'LINK_UNAVAILABLE'; END IF;
 SELECT * INTO item FROM public.hg_invitations WHERE digest=sha256(convert_to(p_key::text,'UTF8'))
   AND creator=viewer FOR UPDATE;
 IF NOT FOUND OR item.revoked OR item.redeemed OR item.expires_at<=clock_timestamp()
    OR (item.recipient_id IS NOT NULL AND item.recipient_id<>p_recipient)
    OR NOT EXISTS (SELECT 1 FROM public.commander_home_groups WHERE id=item.group_id AND is_active AND owner_id=viewer)
    OR EXISTS (SELECT 1 FROM public.commander_home_members WHERE group_id=item.group_id AND user_id=p_recipient
               AND status IN ('banned','declined','approved','pending')) THEN
   RAISE EXCEPTION 'LINK_UNAVAILABLE';
 END IF;
 IF item.recipient_id IS NULL THEN
   UPDATE public.hg_invitations SET recipient_id=p_recipient WHERE id=item.id;
 END IF;
 RETURN jsonb_build_object('bound',true,'recipient',p_recipient,'group',item.group_id);
END $bind$;
REVOKE ALL ON FUNCTION public.hg_bind_home_invitation(uuid,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.hg_bind_home_invitation(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.hg_plan_join(p_key uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE viewer uuid:=auth.uid(); invitation public.hg_invitations; result jsonb; credential text;
BEGIN
 IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
 SELECT * INTO invitation FROM public.hg_invitations WHERE digest=sha256(convert_to(p_key::text,'UTF8')) FOR UPDATE;
 IF NOT FOUND OR invitation.recipient_id IS DISTINCT FROM viewer OR invitation.revoked OR invitation.redeemed OR invitation.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'LINK_UNAVAILABLE'; END IF;
 SELECT invite_code INTO credential FROM public.commander_home_groups WHERE id=invitation.group_id AND is_active AND owner_id=invitation.creator;
 IF NOT FOUND OR EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=invitation.group_id AND user_id=viewer AND status IN('banned','declined')) THEN RAISE EXCEPTION 'LINK_UNAVAILABLE'; END IF;
 IF EXISTS(SELECT 1 FROM public.commander_home_members WHERE group_id=invitation.group_id AND user_id=viewer AND status IN('approved','pending')) THEN RAISE EXCEPTION 'ALREADY_REQUESTED'; END IF;
 result:=public.join_home_group(invitation.group_id,viewer,credential);
 IF (result->>'success') IS DISTINCT FROM 'true' OR coalesce(result->>'status','') NOT IN ('approved','pending') THEN RAISE EXCEPTION 'JOIN_UNAVAILABLE'; END IF;
 UPDATE public.hg_invitations SET redeemed=true WHERE id=invitation.id;
 RETURN jsonb_build_object('status',result->>'status','group',invitation.group_id);
END $function$;

DO $post$
BEGIN
 IF NOT has_function_privilege('authenticated','public.hg_bind_home_invitation(uuid,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.hg_bind_home_invitation(uuid,uuid)','EXECUTE')
    OR has_function_privilege('anon','public.hg_plan_join(uuid)','EXECUTE')
    OR position('invitation.recipient_id IS DISTINCT FROM viewer' IN pg_get_functiondef('public.hg_plan_join(uuid)'::regprocedure))=0 THEN
    RAISE EXCEPTION 'post-apply assertion failed: home invitation';
 END IF;
END $post$;
COMMIT;
