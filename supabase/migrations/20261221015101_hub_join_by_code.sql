-- Tier 2. Hub's former service insert could not pass the explicit-membership
-- guard. Use the caller's own atomic admission. Agent selection is not an
-- invite or an approval. Never change an existing assignment on a retry.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$ BEGIN
 IF to_regprocedure('public.fn_join_club_atomic(text,uuid,text)') IS NULL
 OR to_regprocedure('smarter_private.club_join_admins(uuid,uuid)') IS NULL
 OR EXISTS(SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname='hub_join_by_code')
 THEN RAISE EXCEPTION 'unexpected atomic join contract'; END IF;
END $pre$;
CREATE FUNCTION public.hub_join_by_code(p_code text,p_agent_number text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
SET lock_timeout='3s' AS $body$
DECLARE viewer uuid:=auth.uid(); club uuid; owner_id_ uuid; union_ uuid; p_agent uuid; result jsonb; member public.club_members%ROWTYPE;
BEGIN
 IF viewer IS NULL THEN RAISE EXCEPTION 'sign in required' USING ERRCODE='28000'; END IF;
 IF p_code IS NULL OR p_code !~ '^[0-9]{5,6}$' THEN RETURN '{"status":"invalid"}'; END IF;
 SELECT c.id,c.owner_id,c.union_id INTO club,owner_id_,union_ FROM public.clubs c WHERE c.club_id=p_code::integer;
 IF club IS NULL THEN RETURN '{"status":"invalid"}'; END IF;
 PERFORM public.fn_club_membership_lock(viewer);
 IF EXISTS(SELECT FROM public.blacklists b WHERE b.user_id=viewer
    AND (b.club_id=club OR b.union_id=union_) AND (b.expires_at IS NULL OR b.expires_at>now()))
 THEN RETURN '{"status":"banned"}'; END IF;
 IF p_agent_number ~ '^[0-9]{1,15}$' THEN
   SELECT p.id INTO p_agent FROM public.profiles p WHERE p.player_number=p_agent_number;
 END IF;
 SELECT * INTO member FROM public.club_members WHERE club_id=club AND user_id=viewer;
 IF FOUND AND member.membership_lifecycle_status IS DISTINCT FROM 'departed'
 THEN RETURN '{"status":"existing"}'; END IF;
 result:=public.fn_join_club_atomic(p_code,gen_random_uuid(),NULL);
 IF result->>'success' IS DISTINCT FROM 'true' THEN RETURN '{"status":"refused"}'; END IF;
 IF result#>>'{club,id}' IS DISTINCT FROM club::text THEN RAISE EXCEPTION 'club changed'; END IF;
 SELECT * INTO STRICT member FROM public.club_members WHERE club_id=club AND user_id=viewer FOR UPDATE;
 IF member.status IS NULL OR member.status NOT IN ('active','approved','automatic','pending')
   OR member.departed_at IS NOT NULL OR member.membership_lifecycle_status IS DISTINCT FROM 'active'
   OR (member.status<>'pending' AND member.is_active IS NOT TRUE)
 THEN RAISE EXCEPTION 'unconfirmed membership'; END IF;
 IF p_agent IS NOT NULL AND p_agent<>viewer AND member.created_at>=transaction_timestamp()
   AND member.invited_by IS NULL AND public.fn_club_recorded_upline(club,viewer) IS NULL
   AND (member.agent_id IS NULL OR member.agent_id=owner_id_)
   AND EXISTS(SELECT FROM public.agents a JOIN public.club_members m USING(club_id,user_id)
     WHERE a.user_id=p_agent AND a.club_id=club AND a.status='active' AND m.is_active IS TRUE
      AND m.status IN ('active','approved','automatic') AND m.membership_lifecycle_status='active')
 THEN
   UPDATE public.club_members SET agent_id=p_agent WHERE club_id=club AND user_id=viewer RETURNING * INTO STRICT member;
 END IF;
 IF member.status<>'pending' THEN PERFORM smarter_private.club_join_admins(club,viewer); END IF;
 RETURN jsonb_build_object('status',member.status,'club_id',club,'assigned',COALESCE(member.agent_id=p_agent,false));
END $body$;
REVOKE ALL ON FUNCTION public.hub_join_by_code(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hub_join_by_code(text,text) TO authenticated;
DO $post$ BEGIN
 IF has_function_privilege('anon','public.hub_join_by_code(text,text)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.hub_join_by_code(text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'incorrect membership access'; END IF;
END $post$;
COMMIT;
-- ROLLBACK
-- BEGIN;
-- DROP FUNCTION public.hub_join_by_code(text,text);
-- COMMIT;
