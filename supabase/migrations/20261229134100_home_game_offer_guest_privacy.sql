-- TIER: 2. AUTHOR: Home Games. AFFECTS: Home Games guest privacy and queue permissions.
-- Verify the installed function bodies, explicitly deny public access and
-- exercise the refusal path inside a subtransaction with synthetic IDs.
-- Recovery: roll forward with checked grants. Do not restore anonymous access.
BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='10s';

-- Restrict the roster to the confirmed guest count. Refuse drift before replacing any code.
-- @live-proof: md5(pg_get_functiondef('public.hg_waitlist_offer(uuid,text,jsonb)'::regprocedure)) = '8f5b6aae9d3bed722455136799f82012'
DO $verify$
BEGIN
 IF md5(pg_get_functiondef('public.hg_waitlist_offer(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '4b2944ede15f61eacfe17c3134fd25a7' THEN
   RAISE EXCEPTION 'pre-flight failed: hg_waitlist_offer changed';
 END IF;
END $verify$;
CREATE OR REPLACE FUNCTION public.hg_waitlist_offer(p_game uuid, p_action text DEFAULT 'read'::text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
  viewer uuid := auth.uid();
  is_host boolean;
  result jsonb := '{"ok":true}';
  offers jsonb;
  confirmed jsonb := '[]';
  waitlist jsonb := '[]';
BEGIN
  IF viewer IS NULL THEN RAISE EXCEPTION 'AUTH_REQUIRED'; END IF;
  IF p_action IS NULL OR p_action NOT IN ('read','offer','claim','decline') THEN
    RAISE EXCEPTION 'UNKNOWN_ACTION';
  END IF;
  IF p_action <> 'read' THEN
    PERFORM 1 FROM public.commander_home_games WHERE id=p_game FOR UPDATE;
  END IF;
  SELECT coalesce(viewer=h.owner_id OR viewer=e.host_id OR EXISTS (
    SELECT 1 FROM public.commander_home_members staff WHERE staff.group_id=e.group_id
      AND staff.user_id=viewer AND staff.status='approved' AND staff.role='admin' AND staff.banned_at IS NULL
  ),false)
    INTO is_host FROM public.commander_home_games e
    JOIN public.commander_home_groups h ON h.id=e.group_id
    WHERE e.id=p_game AND h.is_active AND e.status IN ('scheduled','confirmed','in_progress')
      AND (viewer=h.owner_id OR EXISTS (SELECT 1 FROM public.commander_home_members m
        WHERE m.group_id=e.group_id AND m.user_id=viewer AND m.status='approved'))
      AND NOT EXISTS (SELECT 1 FROM public.commander_home_members m
        WHERE m.group_id=e.group_id AND m.user_id=viewer AND (m.status IN ('banned','declined') OR m.banned_at IS NOT NULL));
  IF NOT FOUND THEN RAISE EXCEPTION 'GAME_UNAVAILABLE'; END IF;

  IF p_action='offer' THEN
    IF NOT is_host THEN RAISE EXCEPTION 'HOST_ONLY'; END IF;
    -- Respect FIFO, capacity, pauses, table eligibility and configured timers.
    PERFORM public.hg_refresh_offers(p_game);
    IF p_data->>'user_id' IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.hg_seat_queue q WHERE q.game_id=p_game
      AND q.user_id=(p_data->>'user_id')::uuid AND q.state='offered'
      AND q.offered_until>clock_timestamp()) THEN
      RETURN jsonb_build_object('ok',false,'error','OFFER_UNAVAILABLE');
    END IF;
  ELSIF p_action IN ('claim','decline') THEN
    result := public.hg_lineup_action(p_game,CASE WHEN p_action='claim' THEN 'accept' ELSE 'decline' END,
      jsonb_build_object('offer',p_data->>'offer_id'));
    IF result->>'expired'='true' THEN
      result := result || jsonb_build_object('ok',false,'error','OFFER_EXPIRED');
    END IF;
  END IF;

  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',CASE WHEN q.state='offered' THEN q.offer_id ELSE q.id END,
      'user_id',q.user_id,
      'name',CASE WHEN is_host THEN public.fn_hg_caller_display_name(q.user_id) END,
      'status',CASE WHEN q.state='waiting' THEN 'waiting' WHEN q.ready_at IS NOT NULL THEN 'ready' ELSE 'pending' END,
      'expires_at',CASE WHEN q.state='offered' THEN q.offered_until END
    ) ORDER BY q.joined_at,q.id),'[]'::jsonb) INTO offers
    FROM public.hg_seat_queue q WHERE q.game_id=p_game AND (is_host OR q.user_id=viewer)
      AND (q.state='waiting' OR (q.state='offered' AND q.offered_until>clock_timestamp()));
  IF is_host THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id',r.id,'user_id',r.user_id,'name',public.fn_hg_caller_display_name(r.user_id),
      'is_confirmed',r.is_confirmed,'bringing_guests',r.bringing_guests,'guest_names',CASE WHEN r.is_confirmed AND r.bringing_guests>0 THEN coalesce(r.guest_names[1:least(r.bringing_guests,10)],ARRAY[]::text[]) ELSE ARRAY[]::text[] END
    ) ORDER BY r.responded_at,r.id),'[]'::jsonb) INTO confirmed
      FROM public.commander_home_rsvps r WHERE r.game_id=p_game AND r.response='yes';
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'user_id',r.user_id,'name',public.fn_hg_caller_display_name(r.user_id)
    ) ORDER BY r.responded_at,r.id),'[]'::jsonb) INTO waitlist
      FROM public.commander_home_rsvps r WHERE r.game_id=p_game AND r.response='waitlist';
  END IF;
  RETURN result || jsonb_build_object('can_manage',is_host,'offers',offers,'confirmed',confirmed,'waitlist',waitlist);
END $function$;
REVOKE ALL ON FUNCTION public.hg_waitlist_offer(uuid,text,jsonb) FROM PUBLIC,anon,service_role,authenticated;
GRANT EXECUTE ON FUNCTION public.hg_waitlist_offer(uuid,text,jsonb) TO authenticated;
-- @probe-for: public.hg_waitlist_offer
DO $probe$
BEGIN
 IF md5(pg_get_functiondef('public.hg_waitlist_offer(uuid,text,jsonb)'::regprocedure)) IS DISTINCT FROM '8f5b6aae9d3bed722455136799f82012' THEN
   RAISE EXCEPTION 'unexpected definition: hg_waitlist_offer';
 END IF;
 IF has_function_privilege('service_role','public.hg_waitlist_offer(uuid,text,jsonb)','EXECUTE')
    OR has_function_privilege('anon','public.hg_waitlist_offer(uuid,text,jsonb)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.hg_waitlist_offer(uuid,text,jsonb)','EXECUTE') THEN
   RAISE EXCEPTION 'incorrect grants: hg_waitlist_offer';
 END IF;
 PERFORM set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
 BEGIN
   PERFORM public.hg_waitlist_offer(gen_random_uuid(),'read','{}'::jsonb);
   RAISE EXCEPTION 'unexpected access: hg_waitlist_offer';
 EXCEPTION WHEN raise_exception THEN
   IF SQLERRM <> 'GAME_UNAVAILABLE' THEN RAISE; END IF;
 END;
 RAISE EXCEPTION 'probe-unwind';
EXCEPTION WHEN raise_exception THEN
 IF SQLERRM <> 'probe-unwind' THEN RAISE; END IF;
END $probe$;
COMMIT;
