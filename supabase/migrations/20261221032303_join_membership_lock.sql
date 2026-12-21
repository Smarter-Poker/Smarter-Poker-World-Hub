-- Tier 3 | Codex | confirmed admission concurrency | reversible
-- Eight concurrent batches exhausted shared advisory lock memory (53200).
-- Serialize with the membership row itself. Keep receipt and role checks.
BEGIN;
SET LOCAL lock_timeout='2s';
DO $pre$
BEGIN
 IF md5(pg_get_functiondef('public.fn_club_invite_emit_joined(uuid,uuid)'::regprocedure))
 IS DISTINCT FROM '6ae1396efc781e8bf9bc293b5edd8778' THEN RAISE EXCEPTION 'Admission writer changed'; END IF;
END $pre$;
CREATE OR REPLACE FUNCTION public.fn_club_invite_emit_joined(p_club_id uuid, p_user_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  a public.club_join_admissions%ROWTYPE;
  member public.club_members%ROWTYPE;
  r record;
  target uuid;
  result uuid;
  first_event boolean;
BEGIN
  IF p_club_id IS NULL OR p_user_id IS NULL THEN RETURN NULL; END IF;
  -- Lock the actual membership before reading its admission, including
  -- callbacks for legacy rows. No per-member advisory entries accumulate.
  SELECT * INTO member FROM public.club_members WHERE club_id=p_club_id AND user_id=p_user_id FOR NO KEY UPDATE;
  IF NOT FOUND OR member.status IS NULL OR member.status NOT IN ('active','approved','automatic')
    OR member.is_active IS NOT TRUE OR member.departed_at IS NOT NULL OR COALESCE(member.membership_lifecycle_status::text,'active') <> 'active'
    OR member.role='owner' THEN RETURN NULL; END IF;
  SELECT * INTO a FROM public.club_join_admissions
    WHERE club_id=p_club_id AND member_user_id=p_user_id AND closed_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN
    -- Only legacy events with durable evidence can be adopted.
    IF NOT EXISTS (SELECT FROM public.club_join_deliveries
      WHERE club_id=p_club_id AND member_user_id=p_user_id)
    AND NOT EXISTS (SELECT FROM smarter_private.club_invite_join_notifications
      WHERE club_id=p_club_id AND member_user_id=p_user_id) THEN RETURN NULL; END IF;
    -- An old callback cannot open a new event after departure.
    IF EXISTS (SELECT 1 FROM public.club_join_admissions
               WHERE club_id=p_club_id AND member_user_id=p_user_id) THEN RETURN NULL; END IF;
    a.admission_id := '00000000-0000-0000-0000-000000000000';
  END IF;
  target := smarter_private.club_invite_join_notification_recipient(p_club_id,p_user_id);
  -- An old referral cannot claim an unrelated second admission.
  IF target IS NOT NULL AND member.invited_by IS DISTINCT FROM target
    AND EXISTS (SELECT 1 FROM public.club_join_deliveries j
      WHERE j.club_id=p_club_id AND j.member_user_id=p_user_id AND j.admission_id<>a.admission_id)
    AND NOT EXISTS (SELECT 1 FROM public.club_invite_attributions t
      WHERE t.club_id=p_club_id AND t.user_id=p_user_id AND t.inviter_id=target
      AND greatest(t.claimed_at,t.joined_at)>=member.created_at AND t.status='joined') THEN
    target := NULL;
  END IF;
  SELECT recipient_user_id INTO r FROM public.club_join_deliveries
    WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id AND recipient_role='inviter';
  first_event := NOT FOUND;
  IF NOT first_event AND target IS DISTINCT FROM r.recipient_user_id THEN
    UPDATE public.club_join_admissions SET reason='attribution_changed'
      WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id;
    RETURN NULL;
  END IF;
  IF target IS NOT NULL THEN
    UPDATE public.club_join_admissions SET inviter_id=target,reason='attributed'
      WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
        AND inviter_id IS NULL;
    -- A delayed claim may identify a recipient already notified as an admin.
    -- Promote that same card in place, never reset its read state or queue another alert.
    IF first_event THEN
      UPDATE public.club_join_deliveries SET recipient_role='inviter'
        WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
          AND recipient_user_id=target AND recipient_role='admin' RETURNING notification_id INTO result;
      IF FOUND THEN
        UPDATE public.notifications SET data=data||jsonb_build_object('recipient_role','inviter','inviter_id',target,
             'join_detail_version',clock_timestamp()), type='club_invite_joined',
             title='Your Invite Joined The Club', message=regexp_replace(message,'[.]$',' From Your Invite.')
          WHERE id=result AND user_id=target;
      END IF;
    END IF;
    result := smarter_private.club_invite_join_deliver(p_club_id,p_user_id,target,'inviter',target);
    IF first_event THEN
      FOR r IN SELECT * FROM smarter_private.club_invite_join_upline_recipients(p_club_id,p_user_id,target)
      LOOP
        PERFORM smarter_private.club_invite_join_deliver(p_club_id,p_user_id,r.recipient_user_id,r.upline_role,target);
      END LOOP;
    END IF;
  ELSIF EXISTS (SELECT 1 FROM public.club_invite_attributions t
        WHERE t.club_id=p_club_id AND t.user_id=p_user_id AND t.status='blocked') THEN
    UPDATE public.club_join_admissions SET reason='blocked'
      WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id;
  END IF;
  -- Replay only the original failed recipients, never fan out to newly assigned staff.
  FOR r IN SELECT * FROM public.club_join_deliveries
    WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
      AND state<>'queued' AND recipient_user_id IS DISTINCT FROM target
      AND (recipient_role='admin' OR (target IS NOT NULL AND NOT first_event))
  LOOP
    PERFORM smarter_private.club_invite_join_deliver(p_club_id,p_user_id,r.recipient_user_id,r.recipient_role,target);
  END LOOP;
  RETURN result;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'club join notice failed SQLSTATE=%',SQLSTATE;
  RETURN NULL;
END $function$;
DO $post$
BEGIN
 IF position('FOR NO KEY UPDATE' in pg_get_functiondef('public.fn_club_invite_emit_joined(uuid,uuid)'::regprocedure))=0
 THEN RAISE EXCEPTION 'Missing membership lock'; END IF;
END $post$;
COMMIT;
-- ROLLBACK as a new migration.
-- BEGIN;
-- CREATE OR REPLACE FUNCTION public.fn_club_invite_emit_joined(p_club_id uuid, p_user_id uuid)
--  RETURNS uuid
--  LANGUAGE plpgsql
--  SECURITY DEFINER
--  SET search_path TO 'pg_catalog'
-- AS $function$
-- DECLARE
--   a public.club_join_admissions%ROWTYPE;
--   member public.club_members%ROWTYPE;
--   r record;
--   target uuid;
--   result uuid;
--   first_event boolean;
-- BEGIN
--   IF p_club_id IS NULL OR p_user_id IS NULL THEN RETURN NULL; END IF;
--   PERFORM pg_advisory_xact_lock(hashtextextended('club-invite-joined:'||p_club_id::text||':'||p_user_id::text,20261210));
--   SELECT * INTO member FROM public.club_members WHERE club_id=p_club_id AND user_id=p_user_id;
--   IF NOT FOUND OR member.status IS NULL OR member.status NOT IN ('active','approved','automatic')
--     OR member.is_active IS NOT TRUE OR member.departed_at IS NOT NULL OR COALESCE(member.membership_lifecycle_status::text,'active') <> 'active'
--     OR member.role='owner' THEN RETURN NULL; END IF;
--   SELECT * INTO a FROM public.club_join_admissions
--     WHERE club_id=p_club_id AND member_user_id=p_user_id AND closed_at IS NULL FOR UPDATE;
--   IF NOT FOUND THEN
--     -- Only legacy events with durable evidence can be adopted.
--     IF NOT EXISTS (SELECT FROM public.club_join_deliveries
--       WHERE club_id=p_club_id AND member_user_id=p_user_id)
--     AND NOT EXISTS (SELECT FROM smarter_private.club_invite_join_notifications
--       WHERE club_id=p_club_id AND member_user_id=p_user_id) THEN RETURN NULL; END IF;
--     -- An old callback cannot open a new event after departure.
--     IF EXISTS (SELECT 1 FROM public.club_join_admissions
--                WHERE club_id=p_club_id AND member_user_id=p_user_id) THEN RETURN NULL; END IF;
--     a.admission_id := '00000000-0000-0000-0000-000000000000';
--   END IF;
--   target := smarter_private.club_invite_join_notification_recipient(p_club_id,p_user_id);
--   -- An old referral cannot claim an unrelated second admission.
--   IF target IS NOT NULL AND member.invited_by IS DISTINCT FROM target
--     AND EXISTS (SELECT 1 FROM public.club_join_deliveries j
--       WHERE j.club_id=p_club_id AND j.member_user_id=p_user_id AND j.admission_id<>a.admission_id)
--     AND NOT EXISTS (SELECT 1 FROM public.club_invite_attributions t
--       WHERE t.club_id=p_club_id AND t.user_id=p_user_id AND t.inviter_id=target
--       AND greatest(t.claimed_at,t.joined_at)>=member.created_at AND t.status='joined') THEN
--     target := NULL;
--   END IF;
--   SELECT recipient_user_id INTO r FROM public.club_join_deliveries
--     WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id AND recipient_role='inviter';
--   first_event := NOT FOUND;
--   IF NOT first_event AND target IS DISTINCT FROM r.recipient_user_id THEN
--     UPDATE public.club_join_admissions SET reason='attribution_changed'
--       WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id;
--     RETURN NULL;
--   END IF;
--   IF target IS NOT NULL THEN
--     UPDATE public.club_join_admissions SET inviter_id=target,reason='attributed'
--       WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
--         AND inviter_id IS NULL;
--     -- A delayed claim may identify a recipient already notified as an admin.
--     -- Promote that same card in place, never reset its read state or queue another alert.
--     IF first_event THEN
--       UPDATE public.club_join_deliveries SET recipient_role='inviter'
--         WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
--           AND recipient_user_id=target AND recipient_role='admin' RETURNING notification_id INTO result;
--       IF FOUND THEN
--         UPDATE public.notifications SET data=data||jsonb_build_object('recipient_role','inviter','inviter_id',target,
--              'join_detail_version',clock_timestamp()), type='club_invite_joined',
--              title='Your Invite Joined The Club', message=regexp_replace(message,'[.]$',' From Your Invite.')
--           WHERE id=result AND user_id=target;
--       END IF;
--     END IF;
--     result := smarter_private.club_invite_join_deliver(p_club_id,p_user_id,target,'inviter',target);
--     IF first_event THEN
--       FOR r IN SELECT * FROM smarter_private.club_invite_join_upline_recipients(p_club_id,p_user_id,target)
--       LOOP
--         PERFORM smarter_private.club_invite_join_deliver(p_club_id,p_user_id,r.recipient_user_id,r.upline_role,target);
--       END LOOP;
--     END IF;
--   ELSIF EXISTS (SELECT 1 FROM public.club_invite_attributions t
--         WHERE t.club_id=p_club_id AND t.user_id=p_user_id AND t.status='blocked') THEN
--     UPDATE public.club_join_admissions SET reason='blocked'
--       WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id;
--   END IF;
--   -- Replay only the original failed recipients, never fan out to newly assigned staff.
--   FOR r IN SELECT * FROM public.club_join_deliveries
--     WHERE club_id=p_club_id AND member_user_id=p_user_id AND admission_id=a.admission_id
--       AND state<>'queued' AND recipient_user_id IS DISTINCT FROM target
--       AND (recipient_role='admin' OR (target IS NOT NULL AND NOT first_event))
--   LOOP
--     PERFORM smarter_private.club_invite_join_deliver(p_club_id,p_user_id,r.recipient_user_id,r.recipient_role,target);
--   END LOOP;
--   RETURN result;
-- EXCEPTION WHEN OTHERS THEN
--   RAISE WARNING 'club join notice failed SQLSTATE=%',SQLSTATE;
--   RETURN NULL;
-- END $function$;
-- COMMIT;
