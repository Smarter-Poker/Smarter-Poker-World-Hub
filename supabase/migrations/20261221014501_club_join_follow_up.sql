-- TIER: 2. The existing service-only card is the authorization boundary for
-- both staff reads and writes. No private notes in notifications, even when
-- the staff member is also the inviter. An update only invalidates card data.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF to_regprocedure('public.club_join_card_context(uuid,uuid[])') IS NULL
   OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='smarter_private.club_join_follow_up_events'::regclass)
   OR EXISTS (SELECT FROM pg_proc WHERE pronamespace='public'::regnamespace
      AND proname IN ('club_join_follow_up_context','save_club_join_follow_up'))
 THEN RAISE EXCEPTION 'pre-flight failed: check receipts, grants or existing RPC'; END IF;
END $pre$;

-- Feed requests are batched. Only explicitly opening one staff editor
-- fetches private notes and the list of current eligible recipients.
CREATE FUNCTION public.club_join_follow_up_context(p_viewer uuid,p_notices uuid[],p_details boolean)
RETURNS SETOF jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog
AS $body$
  SELECT to_jsonb(c) || jsonb_build_object(
    'recipient_role', d.recipient_role,
    'confirmed_at', a.confirmed_at,
    'welcomed_at', w.welcome_sent_at,
    'avatar_url', CASE WHEN p.use_avatar_as_profile_pic THEN coalesce(nullif(p.arena_avatar_url,''),c.avatar_url) ELSE c.avatar_url END
  ) || CASE WHEN c.can_manage THEN jsonb_build_object(
    'welcomed_by',coalesce(nullif(btrim(sender.alias),''),sender.username),
    'phone_verified',p.phone_verified,
    'onboarding_complete',p.onboarding_complete,
    'history', (
      SELECT jsonb_agg(to_jsonb(h) ORDER BY h.confirmed_at DESC) FROM (
        SELECT prev.confirmed_at,prev.closed_at,coalesce(nullif(btrim(r.alias),''),r.username) AS referrer
        FROM public.club_join_admissions prev LEFT JOIN public.profiles r ON r.id=prev.inviter_id
        WHERE prev.club_id=d.club_id AND prev.member_user_id=d.member_user_id
          AND prev.closed_at IS NOT NULL AND prev.reason<>'certification'
        ORDER BY prev.confirmed_at DESC LIMIT 5
      ) h
    ),
    'follow_up',jsonb_build_object(
      'revision',coalesce(latest.revision,0),'status',coalesce(latest.status,'open'),
      'assigneeId',latest.assignee_id,'assigneeName',coalesce(nullif(btrim(staff.alias),''),staff.username)
    )
  ) || CASE WHEN p_details AND cardinality(p_notices)=1 THEN jsonb_build_object(
    'staff',(
      SELECT jsonb_agg(jsonb_build_object('id',u.id,'name',coalesce(nullif(btrim(u.alias),''),u.username),
        'playerNumber',u.player_number) ORDER BY u.username,u.id)
      FROM public.club_join_deliveries s JOIN public.profiles u ON u.id=s.recipient_user_id
      WHERE (s.club_id,s.member_user_id,s.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
        AND EXISTS(SELECT FROM public.club_join_card_context(s.recipient_user_id,ARRAY[s.notification_id]) candidate
          WHERE candidate.can_manage)
    ),
    'events',(
      SELECT jsonb_agg(to_jsonb(ev) ORDER BY ev.revision DESC) FROM (
        SELECT e.revision,e.status,e.note,e.recorded_at,coalesce(nullif(btrim(o.alias),''),o.username) AS operator,
          coalesce(nullif(btrim(s.alias),''),s.username) AS assignee
        FROM smarter_private.club_join_follow_up_events e
        LEFT JOIN public.profiles o ON o.id=e.operator_id LEFT JOIN public.profiles s ON s.id=e.assignee_id
        WHERE (e.club_id,e.member_user_id,e.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
        ORDER BY e.revision DESC LIMIT 20
      ) ev
    )
  ) ELSE '{}'::jsonb END ELSE '{}'::jsonb END
  FROM public.club_join_card_context(p_viewer,p_notices) c
  JOIN public.club_join_deliveries d ON d.notification_id=c.notification_id
  JOIN public.profiles p ON p.id=d.member_user_id
  LEFT JOIN public.club_join_admissions a ON (a.club_id,a.member_user_id,a.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
  LEFT JOIN public.club_join_deliveries w ON (w.club_id,w.member_user_id,w.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
    AND w.welcome_sent_at IS NOT NULL
  LEFT JOIN public.profiles sender ON sender.id=w.recipient_user_id AND c.can_manage
  LEFT JOIN LATERAL (
    SELECT e.revision,e.status,e.assignee_id FROM smarter_private.club_join_follow_up_events e
    WHERE (e.club_id,e.member_user_id,e.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
    ORDER BY e.revision DESC LIMIT 1
  ) latest ON c.can_manage
  LEFT JOIN public.profiles staff ON staff.id=latest.assignee_id
  WHERE NOT p_details OR (c.can_manage AND cardinality(p_notices)=1)
$body$;

CREATE FUNCTION public.save_club_join_follow_up(p_viewer uuid,p_notice uuid,p_revision integer,p_operation uuid,
    p_status text,p_assignee uuid,p_note text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog
AS $body$
DECLARE
  d public.club_join_deliveries%ROWTYPE;
  previous smarter_private.club_join_follow_up_events%ROWTYPE;
BEGIN
  IF p_operation IS NULL OR p_revision IS NULL OR p_revision NOT BETWEEN 0 AND 2147483646
     OR p_status IS NULL OR p_status NOT IN ('open','handling','closed')
     OR p_note IS NULL OR char_length(p_note)>500
     OR (p_status='handling' AND p_assignee IS NULL) OR (p_status='open' AND p_assignee IS NOT NULL)
  THEN RETURN 'invalid'; END IF;
  SELECT * INTO d FROM public.club_join_deliveries
    WHERE notification_id=p_notice AND recipient_user_id=p_viewer;
  IF NOT FOUND THEN RETURN 'forbidden'; END IF;
  -- Hold membership and staff roles through commit. Lock the same first
  -- delivery for every sibling (including legacy admissions without a row).
  PERFORM 1 FROM public.club_members m WHERE m.club_id=d.club_id
    AND m.user_id IN (d.member_user_id,p_viewer,p_assignee) ORDER BY m.user_id FOR SHARE;
  PERFORM 1 FROM public.club_join_deliveries s
    WHERE (s.club_id,s.member_user_id,s.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
    ORDER BY s.recipient_user_id LIMIT 1 FOR UPDATE;
  IF NOT EXISTS (SELECT FROM public.club_join_card_context(p_viewer,ARRAY[p_notice]) c WHERE c.can_manage)
  THEN RETURN 'forbidden'; END IF;
  SELECT * INTO previous FROM smarter_private.club_join_follow_up_events
    WHERE operator_id=p_viewer AND operation_id=p_operation;
  IF FOUND THEN
    IF (previous.club_id,previous.member_user_id,previous.admission_id,previous.revision,
        previous.status,previous.assignee_id,previous.note) IS NOT DISTINCT FROM
       (d.club_id,d.member_user_id,d.admission_id,p_revision+1,p_status,p_assignee,p_note)
    THEN RETURN 'saved'; END IF;
    RETURN 'stale';
  END IF;
  IF p_assignee IS NOT NULL AND NOT EXISTS (
    SELECT FROM public.club_join_deliveries s
    WHERE (s.club_id,s.member_user_id,s.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
      AND s.recipient_user_id=p_assignee AND EXISTS (
        SELECT FROM public.club_join_card_context(p_assignee,ARRAY[s.notification_id]) c WHERE c.can_manage)
  ) THEN RETURN 'stale'; END IF;
  SELECT * INTO previous FROM smarter_private.club_join_follow_up_events e
    WHERE (e.club_id,e.member_user_id,e.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
    ORDER BY e.revision DESC LIMIT 1;
  IF coalesce(previous.revision,0)<>p_revision THEN RETURN 'stale'; END IF;
  IF btrim(p_note)='' AND p_status=coalesce(previous.status,'open')
    AND previous.assignee_id IS NOT DISTINCT FROM p_assignee THEN RETURN 'invalid'; END IF;
  INSERT INTO smarter_private.club_join_follow_up_events
    (club_id,member_user_id,admission_id,revision,operator_id,operation_id,status,assignee_id,note)
    VALUES(d.club_id,d.member_user_id,d.admission_id,p_revision+1,p_viewer,p_operation,p_status,p_assignee,p_note)
    ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN 'stale'; END IF;
  UPDATE public.notifications n SET data=n.data||jsonb_build_object('join_detail_version',clock_timestamp())
    FROM public.club_join_deliveries s
    WHERE (s.club_id,s.member_user_id,s.admission_id)=(d.club_id,d.member_user_id,d.admission_id)
      AND n.id=s.notification_id AND n.user_id=s.recipient_user_id AND n.actor_id=d.member_user_id
      AND EXISTS (SELECT FROM public.club_members m WHERE m.club_id=d.club_id
        AND m.user_id=s.recipient_user_id AND m.role IN ('owner','co_owner','admin'));
  RETURN 'saved';
END $body$;

REVOKE ALL ON FUNCTION public.club_join_follow_up_context(uuid,uuid[],boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.club_join_follow_up_context(uuid,uuid[],boolean) TO service_role;
REVOKE ALL ON FUNCTION public.save_club_join_follow_up(uuid,uuid,integer,uuid,text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.save_club_join_follow_up(uuid,uuid,integer,uuid,text,uuid,text) TO service_role;
DO $post$
BEGIN
 IF (SELECT count(*) FROM pg_proc WHERE pronamespace='public'::regnamespace
   AND proname IN ('club_join_follow_up_context','save_club_join_follow_up')
   AND NOT has_function_privilege('anon',oid,'EXECUTE') AND NOT has_function_privilege('authenticated',oid,'EXECUTE')
   AND has_function_privilege('service_role',oid,'EXECUTE'))<>2 THEN RAISE EXCEPTION 'follow-up grants'; END IF;
END $post$;
COMMIT;
-- ROLLBACK (retain private audit history)
-- BEGIN;
-- DROP FUNCTION public.save_club_join_follow_up(uuid,uuid,integer,uuid,text,uuid,text);
-- DROP FUNCTION public.club_join_follow_up_context(uuid,uuid[],boolean);
-- COMMIT;
