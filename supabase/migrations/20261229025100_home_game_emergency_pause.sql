-- TIER: 2. AUTHOR: Home Games. AFFECTS: owner pause, listings, schedules and invitations.
-- A directory-only pause leaves outstanding passes and registration active.
-- Close those together in one owner action, preserving the roster and seats.
-- Recovery: the owner reviews and restores each setting explicitly. Never
-- resurrect revoked invitations or silently reopen past registrations.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='10s';
DO $pre$
BEGIN
 IF to_regprocedure('public.hg_pause_home_discovery(uuid,text)') IS NOT NULL
    OR to_regprocedure('public.hg_listing(uuid,jsonb)') IS NULL
    OR to_regclass('public.hg_invitations') IS NULL THEN
   RAISE EXCEPTION 'pre-flight failed: home pause dependencies';
 END IF;
END $pre$;
CREATE FUNCTION public.hg_pause_home_discovery(p_group uuid,p_revision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public AS $pause$
DECLARE viewer uuid:=auth.uid(); current_listing jsonb; receipt jsonb; closed_count int; revoked_count int;
BEGIN
 IF viewer IS NULL OR p_group IS NULL OR p_revision IS NULL THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.commander_home_groups WHERE id=p_group AND owner_id=viewer AND is_active)
 THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 -- Same ordering as the nightly calendar and the planner. Refuse when busy.
 IF NOT pg_try_advisory_xact_lock(hashtextextended('public.fn_generate_recurring_home_games',0))
    OR NOT pg_try_advisory_xact_lock(hashtextextended('planner:'||p_group,0))
 THEN RAISE EXCEPTION 'ROOM_BUSY'; END IF;
 PERFORM 1 FROM public.commander_home_groups WHERE id=p_group AND owner_id=viewer AND is_active FOR UPDATE NOWAIT;
 IF NOT FOUND THEN RAISE EXCEPTION 'OWNER_REQUIRED'; END IF;
 current_listing:=public.hg_listing(p_group,NULL);
 IF current_listing->>'revision' IS DISTINCT FROM p_revision THEN RAISE EXCEPTION 'LISTING_CHANGED'; END IF;
 UPDATE public.commander_home_groups SET auto_generate_games=false,updated_at=now()
 WHERE id=p_group AND auto_generate_games IS TRUE;
 UPDATE public.commander_home_games SET rsvps_closed=true,updated_at=now()
 WHERE group_id=p_group AND status IN ('scheduled','confirmed','in_progress') AND rsvps_closed IS NOT TRUE;
 GET DIAGNOSTICS closed_count=ROW_COUNT;
 UPDATE public.hg_invitations SET revoked=true WHERE group_id=p_group AND NOT revoked AND NOT redeemed AND expires_at>clock_timestamp();
 GET DIAGNOSTICS revoked_count=ROW_COUNT;
 receipt:=public.hg_listing(p_group,jsonb_build_object('revision',p_revision,'listed',false,'accepting',false,'amenities',current_listing->'amenities'));
 IF receipt->>'listed' IS DISTINCT FROM 'false' OR receipt->>'accepting' IS DISTINCT FROM 'false' OR
    receipt->>'revision' IS NOT DISTINCT FROM p_revision OR
    EXISTS(SELECT 1 FROM public.commander_home_games WHERE group_id=p_group AND status IN ('scheduled','confirmed','in_progress') AND rsvps_closed IS NOT TRUE)
 THEN RAISE EXCEPTION 'PAUSE_UNCONFIRMED'; END IF;
 INSERT INTO public.commander_home_audit_log(group_id,actor_id,target_type,target_id,action,metadata)
 VALUES(p_group,viewer,'group',p_group,'group.emergency_pause',jsonb_build_object('closed',closed_count,'revoked',revoked_count));
 RETURN receipt||jsonb_build_object('pausedGroup',p_group,'closed',closed_count,'revoked',revoked_count);
END $pause$;
REVOKE ALL ON FUNCTION public.hg_pause_home_discovery(uuid,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.hg_pause_home_discovery(uuid,text) TO authenticated;
DO $post$
BEGIN
 IF NOT has_function_privilege('authenticated','public.hg_pause_home_discovery(uuid,text)','EXECUTE')
    OR has_function_privilege('anon','public.hg_pause_home_discovery(uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'post-apply assertion failed: emergency pause'; END IF;
END $post$;
COMMIT;
